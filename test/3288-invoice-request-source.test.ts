// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { approveAccount, hotcrmStack, predicateUpdate, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * Who changes the order, the contract and the account of a stored invoice
 * request (hotcrm#3288, `invoice_request_source_guard`): the person who
 * requested it, its owner and an administrator. A colleague with the customer
 * keeps every other edit. One case for each door a request is written through.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let ann: Person;
let colleague: Person;
let manager: Person;
let receivables: Person;
let n = 0;

const one = async (object: string, doc: Rec): Promise<string> => String((await verify.seed(object, [doc]))[0]!.id);
const row = async (id: string): Promise<Rec> => (await verify.rows('crm_invoice_request', { id }))[0] as Rec;
const send = async (who: Person | string, method: string, path: string, body?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(typeof who === 'string' ? who : who.token, method, path, body);
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as Rec) : {} };
};
const force = async (object: string, id: string, values: Rec): Promise<void> => {
  await (verify.kernel.getService<Rec>('objectql').getDriverForObject(object) as Rec).update(object, id, values);
};
const SENTENCE = 'Only the person who requested this invoice, or its owner, can change its order, contract or account.';
const KEPT = ['owner_id', 'requested_by', 'crm_sales_order', 'crm_contract', 'crm_account', 'status'] as const;
const kept = async (id: string): Promise<unknown[]> => {
  const r = await row(id);
  return KEPT.map((key) => r[key] ?? null);
};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  const person = (name: string, position = 'crm_sales_rep') =>
    signUpPerson(verify, `${name}@request-source.test`, { name, positions: [position] });
  ann = await person('ann');
  colleague = await person('colleague');
  manager = await person('manager', 'crm_sales_manager');
  receivables = await person('receivables', 'crm_ar_accountant');
}, 240_000);

const contractOf = async (account: string, owner: Person): Promise<string> => one('crm_contract', {
  name: `Contract ${++n}`, crm_account: account,
  crm_contact: await one('crm_contact', { first_name: 'Con', last_name: `Tact ${++n}`, email: `con-${n}@request-source.test`, crm_account: account }),
  contract_type: 'subscription', contract_value: 12_000,
  start_date: '2026-01-01', end_date: '2029-12-31', contract_term_months: 48, owner_id: owner.id,
});
const orderOf = (account: string, owner: Person, extra: Rec = {}): Promise<string> =>
  one('crm_sales_order', { name: `Order ${++n}`, crm_account: account, order_date: '2026-12-01', subtotal: 1_000, owner_id: owner.id, ...extra });

interface Fixture { account: string; request: string; order: string; contract: string; others: { order: string; contract: string; account: string } }
/**
 * Ann's request on her customer, which the colleague reads, and the
 * colleague's own order, contract and customer. `on: 'order'` is under a
 * contract of the colleague's; `on: 'contract'` names a contract of Ann's alone.
 */
const fixture = async (on: 'order' | 'contract' = 'order'): Promise<Fixture> => {
  const account = await one('crm_account', { name: `Customer ${++n}`, type: 'prospect', owner_id: ann.id });
  const elsewhere = await one('crm_account', { name: `Customer ${++n}`, type: 'prospect', owner_id: colleague.id });
  for (const id of [account, elsewhere]) await approveAccount(verify, id);
  await one('crm_billing_info', { crm_account: account, invoice_title: `Buyer ${n}`, tax_id: `91310000SOURCE${n}`, is_default: true, default_invoice_type: 'vat_ordinary', default_invoice_medium: 'e_invoice' });
  expect((await send(admin, 'POST', `/data/crm_account/${account}/shares`, { recipientType: 'user', recipientId: colleague.id, accessLevel: 'read' })).status).toBe(201);
  await vi.waitFor(async () => expect((await send(colleague, 'GET', `/data/crm_account/${account}`)).status).toBe(200), { timeout: 15_000, interval: 100 });
  const others = { order: await orderOf(account, colleague), contract: await contractOf(account, colleague), account: elsewhere };
  const contract = on === 'order' ? others.contract : await contractOf(account, ann);
  const order = on === 'order' ? await orderOf(account, ann, { crm_contract: contract, status: 'confirmed' }) : '';
  const made = await send(ann, 'POST', '/data/crm_invoice_request', on === 'order' ? { crm_sales_order: order } : { crm_contract: contract });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const request = String(made.body.id ?? made.body.record?.id);
  expect(await kept(request)).toEqual([ann.id, ann.id, order || null, contract, account, 'draft']);
  return { account, request, order, contract, others };
};
const patch = (who: Person | string, id: string, doc: Rec) => send(who, 'PATCH', `/data/crm_invoice_request/${id}`, doc);

/** Each door, and what the colleague sends through it. */
const DOORS: Array<[string, 'order' | 'contract', (f: Fixture) => Promise<unknown>]> = [
  ['a save that names another order', 'order', (f) => patch(colleague, f.request, { crm_sales_order: f.others.order, crm_contract: null })],
  ['a save that empties the order', 'order', (f) => patch(colleague, f.request, { crm_sales_order: null })],
  ['a save that names another contract', 'contract', (f) => patch(colleague, f.request, { crm_contract: f.others.contract })],
  ['a save that adds an order to a contract\'s request', 'contract', (f) => patch(colleague, f.request, { crm_sales_order: f.others.order })],
  ['a save that names another account', 'contract', (f) => patch(colleague, f.request, { crm_account: f.others.account, crm_contract: null, crm_sales_order: null })],
  ['a form that sends the three back unchanged, after the order got a contract', 'order', async (f) => {
    // An order nobody owns, and a request that has no contract yet.
    await force('crm_sales_order', f.order, { owner_id: null });
    await force('crm_invoice_request', f.request, { crm_contract: null });
    return patch(colleague, f.request, { crm_sales_order: f.order, crm_contract: null, crm_account: f.account, notes: 'Edited' });
  }],
  ['updateMany', 'contract', (f) => send(colleague, 'POST', '/data/crm_invoice_request/updateMany', { records: [{ id: f.request, data: { crm_contract: f.others.contract } }] })],
  ['a batch on the object', 'contract', (f) => send(colleague, 'POST', '/data/crm_invoice_request/batch', { operation: 'update', records: [{ id: f.request, data: { crm_contract: f.others.contract } }] })],
  ['an upsert batch on the object', 'contract', (f) => send(colleague, 'POST', '/data/crm_invoice_request/batch', { operation: 'upsert', records: [{ id: f.request, data: { crm_contract: f.others.contract } }] })],
  ['a batch across objects', 'contract', (f) => send(colleague, 'POST', '/batch', { atomic: true, operations: [{ object: 'crm_invoice_request', action: 'update', id: f.request, data: { crm_contract: f.others.contract } }] })],
  ['an import that updates', 'contract', (f) => send(colleague, 'POST', '/data/crm_invoice_request/import', { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id: f.request, crm_contract: f.others.contract }] })],
  ['an import that upserts', 'contract', (f) => send(colleague, 'POST', '/data/crm_invoice_request/import', { format: 'json', writeMode: 'upsert', matchFields: ['id'], rows: [{ id: f.request, crm_contract: f.others.contract }] })],
  ['a write by filter', 'contract', async (f) => {
    try { return await predicateUpdate(verify, 'crm_invoice_request', { crm_contract: f.others.contract }, { id: f.request }, colleague.token); } catch (error) { return String(error); }
  }],
  ['a write that names a plan step', 'contract', async (f) => {
    const step = await one('crm_billing_milestone', { name: 'Step', crm_sales_order: f.others.order, planned_amount: 10, planned_date: '2027-01-31' });
    return patch(colleague, f.request, { crm_billing_milestone: step, crm_account: f.account });
  }],
  ['a write of the owner and of Requested By', 'order', async (f) => [await patch(colleague, f.request, { owner_id: colleague.id }), await patch(colleague, f.request, { requested_by: colleague.id })]],
  ['an import of the owner and of Requested By', 'order', (f) => send(colleague, 'POST', '/data/crm_invoice_request/import', { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id: f.request, owner_id: colleague.id, requested_by: colleague.id }] })],
  ['Change Owner, one and a list', 'order', async (f) => [
    await send(colleague, 'POST', `/data/crm_invoice_request/${f.request}/change-owner`, { ownerId: colleague.id }),
    await send(manager, 'POST', '/data/crm_invoice_request/change-owner', { ids: [f.request], ownerId: manager.id }),
  ]],
  ['Copy from Order Lines', 'order', (f) => send(colleague, 'POST', `/actions/crm_invoice_request/copy_order_lines/${f.request}`, { params: { tax_rate: 6 } })],
  ['a second create under the same id', 'order', (f) => send(colleague, 'POST', '/data/crm_invoice_request', { id: f.request, crm_sales_order: f.others.order })],
];

describe('a colleague leaves whose the request is as it was', () => {
  it.each(DOORS)('%s', async (_door, on, write) => {
    const f = await fixture(on);
    const answer = await write(f);
    const r = await row(f.request);
    expect(r.crm_contract === null || r.crm_contract === f.contract).toBe(true);
    expect([r.owner_id, r.requested_by, r.crm_sales_order ?? '', r.crm_account, r.status], JSON.stringify(answer)).toEqual([ann.id, ann.id, f.order, f.account, 'draft']);
  }, 60_000);
});

describe('the rule — invoice_request_source_guard', () => {
  it('refuses a colleague, a sales manager and finance with the sentence', async () => {
    const f = await fixture();
    for (const who of [colleague, manager, receivables]) {
      for (const doc of [{ crm_sales_order: f.others.order }, { crm_contract: null }, { crm_account: f.others.account }]) {
        const { status, body } = await patch(who, f.request, doc);
        expect([status, body.code, body.userMessage], JSON.stringify(doc)).toEqual([403, 'FORBIDDEN', SENTENCE]);
      }
    }
  }, 60_000);

  it('lets the requester, the owner and an administrator', async () => {
    const f = await fixture('contract');
    const mine = await contractOf(f.account, ann);
    expect((await patch(ann, f.request, { crm_contract: mine })).status).toBe(200);
    expect((await patch(admin, f.request, { crm_contract: f.contract })).status).toBe(200);
    await force('crm_invoice_request', f.request, { owner_id: colleague.id });
    expect((await patch(colleague, f.request, { crm_contract: mine })).status, 'the owner').toBe(200);
    expect((await row(f.request)).crm_contract).toBe(mine);
  }, 60_000);

  it('keeps a colleague\'s other edits, also a form that sends the three back unchanged', async () => {
    const f = await fixture();
    const same = { crm_sales_order: f.order, crm_contract: f.contract, crm_account: f.account };
    for (const who of [colleague, manager, receivables]) {
      const saved = await patch(who, f.request, { ...same, notes: `Note ${++n}`, recipient_name: 'Desk' });
      expect(saved.status, JSON.stringify(saved.body)).toBe(200);
      expect((await row(f.request)).notes).toBe(`Note ${n}`);
    }
    expect((await send(colleague, 'POST', '/data/crm_invoice_request_line', { crm_invoice_request: f.request, item_name: 'Work', quantity: 1, unit_price: 10, tax_rate: 6 })).status).toBe(201);
  }, 60_000);

  it('leaves finance its steps after the approval', async () => {
    for (const [status, doc] of [['to_invoice', { status: 'cancelled', cancel_reason: 'Wrong buyer' }], ['to_invoice', { status: 'invoiced' }]] as const) {
      const f = await fixture();
      await force('crm_invoice_request', f.request, { status });
      const done = await patch(receivables, f.request, { ...doc, crm_sales_order: f.order, crm_account: f.account });
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      expect((await row(f.request)).status).toBe(doc.status);
    }
  }, 60_000);

  it('holds after the approval too', async () => {
    const f = await fixture('contract');
    await force('crm_invoice_request', f.request, { status: 'to_invoice' });
    await patch(colleague, f.request, { crm_contract: f.others.contract });
    expect(await kept(f.request)).toEqual([ann.id, ann.id, null, f.contract, f.account, 'to_invoice']);
  }, 60_000);
});
