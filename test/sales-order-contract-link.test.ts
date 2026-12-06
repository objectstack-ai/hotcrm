// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { SalesOrder } from '../src/sales/objects/sales_order.object';
import salesOrderHooks from '../src/sales/objects/sales_order.hook';
import { DraftContractAction } from '../src/sales/actions/sales_order.actions';
import { packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, systemInsert, systemUpdate, committedFile, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Which contract an order may link (hotcrm#2917, the maintainer's rules of
 * 2026-12-02), against a booted stack, through the REST data door the console
 * saves through:
 *
 *  1. A person links an order only to an Activated multi-order (`framework`)
 *     contract of the order's account; any other is refused with the reason.
 *  2. Only a CHANGE of Contract is judged: clearing is free, and an order
 *     whose contract expired later still saves.
 *  3. A write with no person on it is not judged; Draft Contract still links
 *     the order to the Draft order contract it drafts.
 *  4. An Order Date outside the contract's term warns and saves.
 */

let verify: VerifyStack;
let rep: Person;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@order-contract-link.test', {
    name: 'Link Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

let k = 0;
const parties = async (): Promise<{ account: string; contact: string }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Link Co ${++k}`, type: 'prospect', owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Lin', last_name: `Link ${k}`, email: `lin${k}@order-contract-link.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  return { account: String(account!.id), contact: String(contact!.id) };
};

/** A contract stored as it stands in an upgraded database: seeded, no person on the write. */
const contractOf = async (
  at: { account: string; contact: string },
  form: 'framework' | 'order' | 'other',
  status: 'draft' | 'in_approval' | 'activated' | 'expired' | 'terminated',
): Promise<string> => {
  const [c] = await verify.seed('crm_contract', [{
    name: `Link ${form} ${status} ${++k}`, crm_account: at.account, crm_contact: at.contact, contract_form: form,
    status, contract_value: 100_000, start_date: '2026-01-01', end_date: '2026-12-31', contract_term_months: 12, owner_id: rep.id,
    // Activated, Expired and Terminated carry the signed copy (#2317).
    ...(['draft', 'in_approval'].includes(status) ? {} : { signed_copy: await committedFile(verify, rep.id) }),
  }]);
  return String(c!.id);
};

const save = async (method: 'POST' | 'PATCH', path: string, body: Rec, locale = 'en'): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1${path}`, {
    method,
    headers: { authorization: `Bearer ${rep.token}`, 'content-type': 'application/json', 'accept-language': locale },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (() => { try { return JSON.parse(text) as Rec; } catch { return { text } as Rec; } })() };
};
const newOrder = (at: { account: string; contact: string }, fields: Rec = {}) =>
  save('POST', '/data/crm_sales_order', { name: `Link order ${++k}`, crm_account: at.account, crm_contact: at.contact, order_date: '2026-06-01', ...fields });
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_sales_order', { id }))[0]!;
const idOf = (answer: { body: Rec }): string => String(answer.body.id ?? answer.body.record?.id);
const refusal = (answer: { body: Rec }): string => String(answer.body.error ?? answer.body.message ?? '');

const linkHook = (salesOrderHooks as Rec[]).find((h) => h.name === 'sales_order_contract_link')!;
const englishRefusal = (contract: string) => String(linkHook.refusals.VALIDATION_FAILED.message).replace('{{contract}}', contract);

describe('a person links an order only to an Activated multi-order contract of its account', () => {
  it('links one, on create and on update', async () => {
    const at = await parties();
    const ok = await contractOf(at, 'framework', 'activated');
    const created = await newOrder(at, { crm_contract: ok });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    expect((await stored(idOf(created))).crm_contract).toBe(ok);

    const plain = await newOrder(at);
    expect(plain.status).toBe(201);
    const linked = await save('PATCH', `/data/crm_sales_order/${idOf(plain)}`, { crm_contract: ok });
    expect(linked.status, JSON.stringify(linked.body)).toBe(200);
  });

  it.each([
    ['an Expired multi-order contract', 'framework', 'expired'],
    ['a Terminated multi-order contract', 'framework', 'terminated'],
    ['a Draft multi-order contract', 'framework', 'draft'],
    ['a multi-order contract in Internal Review', 'framework', 'in_approval'],
    ['an order contract, Activated', 'order', 'activated'],
    ['an order contract, Draft', 'order', 'draft'],
    ['an Other contract, Activated', 'other', 'activated'],
  ] as const)('refuses %s, on create and on update, with the reason', async (_what, form, status) => {
    const at = await parties();
    const bad = await contractOf(at, form, status);
    const [row] = await verify.rows('crm_contract', { id: bad });

    const created = await newOrder(at, { crm_contract: bad });
    expect(created.status, JSON.stringify(created.body)).toBe(400);
    expect(created.body.code).toBe('VALIDATION_FAILED');
    expect(refusal(created)).toContain(englishRefusal(String(row!.contract_number)));

    const plain = await newOrder(at);
    const linked = await save('PATCH', `/data/crm_sales_order/${idOf(plain)}`, { crm_contract: bad });
    expect(linked.status, JSON.stringify(linked.body)).toBe(400);
    expect(linked.body.code).toBe('VALIDATION_FAILED');
    expect((await stored(idOf(plain))).crm_contract ?? null).toBeNull();
  });

  it("refuses another account's Activated multi-order contract", async () => {
    const at = await parties();
    const other = await parties();
    const theirs = await contractOf(other, 'framework', 'activated');
    const created = await newOrder(at, { crm_contract: theirs });
    expect(created.status, JSON.stringify(created.body)).toBe(400);
    expect(created.body.code).toBe('VALIDATION_FAILED');
  });

  it('offers the same contracts in the picker, and no Create new there', () => {
    // The form scopes the candidates by `dependsOn` (the account) AND these
    // entries; measured in the console on 19.0.0-next.3 (hotcrm#2917): one
    // query `["and",["contract_form","=","framework"],["status","=","activated"],["crm_account","=",…]]`.
    const field = (SalesOrder.fields as Rec).crm_contract;
    expect(field.dependsOn).toEqual(['crm_account']);
    expect(field.lookupFilters).toEqual([
      { field: 'contract_form', operator: 'eq', value: 'framework' },
      { field: 'status', operator: 'eq', value: 'activated' },
    ]);
    expect(field.allowCreate).toBe(false);
  });

  it('says why in every language the app ships', async () => {
    const at = await parties();
    const bad = await contractOf(at, 'framework', 'expired');
    const [row] = await verify.rows('crm_contract', { id: bad });
    for (const locale of ['zh-CN', 'ja-JP', 'es-ES']) {
      const localized = await save('POST', '/data/crm_sales_order', {
        name: `Link order ${++k}`, crm_account: at.account, crm_contact: at.contact, crm_contract: bad,
      }, locale);
      expect(localized.status, locale).toBe(400);
      const expected = String((packFor(locale) as Rec).hooks.sales_order_contract_link.refusals.VALIDATION_FAILED.message)
        .replace('{{contract}}', String(row!.contract_number));
      expect(refusal(localized), locale).toContain(expected);
    }
  });
});

describe('only a change of Contract by a person is judged', () => {
  it('lets a person clear Contract', async () => {
    const at = await parties();
    const ok = await contractOf(at, 'framework', 'activated');
    const order = idOf(await newOrder(at, { crm_contract: ok }));
    const cleared = await save('PATCH', `/data/crm_sales_order/${order}`, { crm_contract: null });
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    expect((await stored(order)).crm_contract ?? null).toBeNull();
  });

  it('keeps an order editable after its contract expires, Contract unchanged or sent back as it was', async () => {
    const at = await parties();
    const ok = await contractOf(at, 'framework', 'activated');
    const order = idOf(await newOrder(at, { crm_contract: ok }));
    await systemUpdate(verify, 'crm_contract', { id: ok, status: 'expired' });

    const edited = await save('PATCH', `/data/crm_sales_order/${order}`, { customer_po_number: 'PO-2917' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    // A form sends every field back, Contract included, unchanged.
    const resent = await save('PATCH', `/data/crm_sales_order/${order}`, { crm_contract: ok, customer_po_number: 'PO-2917-B' });
    expect(resent.status, JSON.stringify(resent.body)).toBe(200);
    expect((await stored(order)).crm_contract).toBe(ok);
  });

  it('does not judge a write with no person on it (an import, a seed, a system flow)', async () => {
    const at = await parties();
    const expired = await contractOf(at, 'framework', 'expired');
    const row = await systemInsert(verify, 'crm_sales_order', {
      name: `System order ${++k}`, crm_account: at.account, crm_contact: at.contact, crm_contract: expired, owner_id: rep.id,
    });
    expect((await stored(String(row.id))).crm_contract).toBe(expired);
  });

  it('still lets Draft Contract link the order to the Draft order contract it drafts', async () => {
    const at = await parties();
    const order = idOf(await newOrder(at, { subtotal: 500 }));
    const run = await verify.flows.run(
      DraftContractAction.target as string, { recordId: order, objectName: 'crm_sales_order' }, { as: rep.token },
    ) as Rec;
    expect(run.status, JSON.stringify(run.error ?? run.status)).toBe('paused');
    const linked = (await stored(order)).crm_contract;
    expect(linked, 'Draft Contract named no contract on the order').toBeTruthy();
    const [contract] = await verify.rows('crm_contract', { id: linked });
    expect([contract!.contract_form, contract!.status]).toEqual(['order', 'draft']);
  });
});

describe("an Order Date outside the contract's term warns and saves", () => {
  const termWarnings = (answer: { body: Rec }) =>
    ((answer.body.warnings ?? []) as Rec[]).filter((w) => w.rule === 'contract_term_order_date');

  it('warns on an order dated before the contract starts, and saves it', async () => {
    const at = await parties();
    const ok = await contractOf(at, 'framework', 'activated');
    const early = await newOrder(at, { crm_contract: ok, order_date: '2025-12-20' });
    expect(early.status, JSON.stringify(early.body)).toBe(201);
    expect(termWarnings(early), JSON.stringify(early.body.warnings)).toHaveLength(1);
    expect((await stored(idOf(early))).crm_contract).toBe(ok);

    const late = await newOrder(at, { crm_contract: ok, order_date: '2027-01-05' });
    expect(late.status).toBe(201);
    expect(termWarnings(late)).toHaveLength(1);
  });

  it('is silent inside the term, and on a later edit that leaves the date and the contract as they were', async () => {
    const at = await parties();
    const ok = await contractOf(at, 'framework', 'activated');
    const inside = await newOrder(at, { crm_contract: ok, order_date: '2026-06-01' });
    expect(termWarnings(inside)).toEqual([]);
    const early = await newOrder(at, { crm_contract: ok, order_date: '2025-12-20' });
    const edited = await save('PATCH', `/data/crm_sales_order/${idOf(early)}`, { customer_po_number: 'PO-early' });
    expect(edited.status).toBe(200);
    expect(termWarnings(edited)).toEqual([]);
  });

  it('is a warning, not an error', () => {
    const rule = (SalesOrder.validations as Rec[]).find((v) => v.name === 'contract_term_order_date')!;
    expect([rule.severity, rule.then.severity]).toEqual(['warning', 'warning']);
  });
});
