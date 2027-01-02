// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  approveAccount, conditionHolds, hotcrmStack, recordEngineWrites, runScheduledFlow, signUpPerson, systemUpdate, type Person,
} from './helpers/verify-stack';
import { OWNER_FILL_LIMIT } from '../src/o2c/flows/billing-owner-fill.flow';
import { BILLING, billed, billingDocuments, type BillingObject, type BillingSet } from './helpers/billing-documents';
import type { Rec } from './helpers/sales-documents';

/**
 * A plan step, an invoice request, an invoice and a payment nobody owns get the
 * owner of their order, else of their contract, else of their customer, every
 * hour (hotcrm#3069, record 8294497575; `src/o2c/flows/billing-owner-fill.flow.ts`).
 * The rows are put in the table as an earlier version stored them; the run is
 * the one the schedule starts, and who may open what is asked over REST.
 */

const FLOW = 'billing_owner_fill';
let verify: VerifyStack;
let ann: Person;
let bob: Person;
let cleo: Person;
let manager: Person;
let receivable: Person;
const { one, row, send, account, document, force, letters, billedOrder, billingReach } = billingDocuments(() => verify);
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const fill = (): Promise<Rec> => runScheduledFlow(verify, FLOW);

beforeAll(async () => {
  verify = await hotcrmStack();
  const person = (name: string, position: string) => signUpPerson(verify, `${name}@billing-fill.test`, { name, positions: [position] });
  ann = await person('ann', 'crm_sales_rep');
  bob = await person('bob', 'crm_sales_rep');
  cleo = await person('cleo', 'crm_sales_rep');
  manager = await person('manager', 'crm_sales_manager');
  receivable = await person('receivable', 'crm_ar_accountant');
}, 240_000);

const unowned = async (set: BillingSet): Promise<BillingSet> => {
  for (const object of BILLING) await force(object, set[object], { owner_id: null });
  return set;
};
const ownersOf = async (set: BillingSet): Promise<unknown[]> => {
  const got = [];
  for (const object of BILLING) got.push((await row(object, set[object]))?.owner_id ?? null);
  return got;
};
const four = (who: Person | null): unknown[] => BILLING.map(() => who?.id ?? null);
/** A customer of `a`, a contract of `b` and an order of `c`, with one of each on all three. */
const onAll = async (a?: Person, b?: Person, c?: Person): Promise<{ customer: string; contract: string; order: string; set: BillingSet }> => {
  const customer = await account(a);
  const contract = await document('crm_contract', customer, b);
  const { order, set } = await billedOrder(customer, c, { crm_contract: contract });
  for (const object of BILLING) await force(object, set[object], { crm_contract: contract });
  return { customer, contract, order, set: await unowned(set) };
};
/** What a write changed on a row, apart from the stamp of the write. */
const changed = (before: Rec, after: Rec): string[] =>
  Object.keys(after).filter((key) => !['updated_at', 'updated_by'].includes(key) && JSON.stringify(after[key]) !== JSON.stringify(before[key])).sort();

describe('which owner', () => {
  it.each([
    ['the order\'s', () => onAll(ann, bob, cleo), () => cleo],
    ['the contract\'s, when nobody owns the order', () => onAll(ann, bob), () => bob],
    ['the customer\'s, when nobody owns the order or the contract', () => onAll(ann), () => ann],
  ] as const)('%s, on each of the four, and nothing but the owner is written', async (_name, made, expected) => {
    const { set } = await made();
    const before = await Promise.all(BILLING.map((object) => row(object, set[object])));
    await fill();
    expect(await ownersOf(set)).toEqual(four(expected()));
    const after = await Promise.all(BILLING.map((object) => row(object, set[object])));
    expect(BILLING.map((_, i) => changed(before[i]!, after[i]!))).toEqual(BILLING.map(() => ['owner_id']));
  }, 60_000);

  // The fill saves the invoice, and `invoice_figures` fills an empty due date on any save.
  it('an invoice without a due date gets the one its order\'s payment terms give too; one that is there stays', async () => {
    const customer = await account(ann);
    const got: unknown[] = [];
    for (const due_date of [null, '2026-12-20']) {
      const { set } = await billedOrder(customer, bob, { payment_terms: 'net_30' });
      await force('crm_invoice', set.crm_invoice, { owner_id: null, due_date });
      const before = (await row('crm_invoice', set.crm_invoice))!;
      expect([before.issue_date, before.due_date ?? null], 'the premise').toEqual(['2026-12-01', due_date]);
      await fill();
      const after = (await row('crm_invoice', set.crm_invoice))!;
      got.push([changed(before, after), after.owner_id, after.due_date]);
    }
    expect(got).toEqual([[['due_date', 'owner_id'], bob.id, '2026-12-31'], [['owner_id'], bob.id, '2026-12-20']]);
  }, 60_000);

  // No flow starts on an update of an invoice, and no other schedule reads one.
  it('a filled due date that has passed sends nobody a notice, in the fill or in any other schedule that is on', async () => {
    const customer = await account(ann);
    const { set, order } = await billedOrder(customer, bob, { payment_terms: 'net_30' });
    await force('crm_invoice_request', set.crm_invoice_request, { status: 'to_invoice', total_amount: 100 });
    // Entered by a person: the system's own write in this stack starts no flow.
    const made = await send(receivable, 'POST', '/data/crm_invoice', {
      ...billed('crm_invoice'), crm_account: customer, crm_sales_order: order, crm_invoice_request: set.crm_invoice_request, issue_date: '2025-01-01',
    });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const invoice = String(made.body.id ?? made.body.record?.id);
    const about = async (): Promise<unknown[]> => (await verify.rows('sys_inbox_message', {})).filter((m) => String(m.action_url).includes(invoice)).map((m) => [m.topic, m.user_id]);
    // The same probe sees the notice of its registration.
    await settle(async () => expect(await about()).toEqual([['invoice_registered', bob.id]]));
    await force('crm_invoice', invoice, { owner_id: null, due_date: null });
    const all = async (): Promise<number> => (await verify.rows('sys_inbox_message', {})).length;
    const before = await all();
    await fill();
    await new Promise((r) => setTimeout(r, 2_000));
    const stored = (await row('crm_invoice', invoice))!;
    expect([stored.owner_id, stored.due_date]).toEqual([bob.id, '2025-01-31']);
    expect(await all(), 'no message to anybody, about anything').toBe(before);
    const schedules = verify.metadata.items<Rec>('flow').filter((f) => f.type === 'schedule' && f.defaultActive !== false && f.name !== FLOW).map((f) => String(f.name));
    expect(schedules).toContain('task_due_reminder');
    for (const name of schedules) await runScheduledFlow(verify, name);
    await new Promise((r) => setTimeout(r, 2_000));
    expect(await about()).toEqual([['invoice_registered', bob.id]]);
  }, 120_000);

  it('a row that names the contract alone, and one that names the customer alone', async () => {
    const customer = await account(ann);
    const contract = await document('crm_contract', customer, bob);
    const named: [BillingObject, string, string][] = [];
    for (const object of BILLING) named.push([object, await one(object, { ...billed(object), crm_account: customer, crm_contract: contract }), bob.id]);
    for (const object of ['crm_invoice', 'crm_payment'] as const) named.push([object, await one(object, { ...billed(object), crm_account: customer }), ann.id]);
    for (const [object, id] of named) await force(object, id, { owner_id: null });
    await fill();
    for (const [object, id, owner] of named) expect((await row(object, id))?.owner_id, object).toBe(owner);
  }, 60_000);

  it('a row somebody owns keeps them, the finance person who entered it included, and a second run writes nothing', async () => {
    const { set } = await onAll(ann, bob, cleo);
    await force('crm_invoice', set.crm_invoice, { owner_id: receivable.id });
    await fill();
    expect(await ownersOf(set)).toEqual([receivable.id, cleo.id, cleo.id, cleo.id]);
    const recorder = recordEngineWrites(verify);
    try {
      await fill();
      expect(BILLING.flatMap((object) => recorder.of(object, 'update'))).toEqual([]);
    } finally {
      recorder.restore();
    }
  }, 60_000);

  it('a hand-over between the read and the write is not undone', async () => {
    const { set } = await onAll(ann, bob, cleo);
    // The moment before the payment's write: somebody gives it an owner.
    const ql = verify.kernel.getService<Rec>('objectql');
    const real = ql.update.bind(ql);
    const spy = vi.spyOn(ql, 'update').mockImplementation((async (object: string, doc: Rec, options: Rec) => {
      if (object === 'crm_payment' && doc.owner_id === cleo.id) await force('crm_payment', set.crm_payment, { owner_id: ann.id });
      return real(object, doc, options);
    }) as never);
    try {
      await fill();
    } finally {
      spy.mockRestore();
    }
    expect(await ownersOf(set)).toEqual([cleo.id, ann.id, cleo.id, cleo.id]);
  }, 60_000);

  it('an owner of another organization is not given, and the other rows get theirs', async () => {
    const theirs = await onAll(ann, bob, cleo);
    for (const [object, id] of [['crm_sales_order', theirs.order], ['crm_contract', theirs.contract], ['crm_account', theirs.customer]] as const) {
      await force(object, id, { organization_id: 'org_elsewhere' });
    }
    const ours = await onAll(ann, bob, cleo);
    // And a whole set of another organization gets its own order's owner.
    const elsewhere = await onAll(ann, bob, bob);
    for (const object of BILLING) await force(object, elsewhere.set[object], { organization_id: 'org_elsewhere' });
    await force('crm_sales_order', elsewhere.order, { organization_id: 'org_elsewhere' });
    await fill();
    expect([await ownersOf(theirs.set), await ownersOf(ours.set), await ownersOf(elsewhere.set)]).toEqual([four(null), four(cleo), four(bob)]);
  }, 60_000);
});

describe('the rows a run reads', () => {
  it('leaves out those whose documents nobody owns, and a later run fills them', async () => {
    const { order, set } = await onAll();
    const reads = vi.spyOn(verify.kernel.getService<Rec>('objectql'), 'find');
    let read: unknown[];
    try {
      await fill();
      const found = await Promise.all(reads.mock.calls.map(async ([object], i) =>
        (BILLING as readonly unknown[]).includes(object) ? ((await reads.mock.results[i]!.value) as Rec[]).map((r) => r.id) : []));
      read = found.flat();
      expect(reads.mock.calls.filter(([object]) => (BILLING as readonly unknown[]).includes(object)).length, 'the premise: the reads are seen').toBe(4);
    } finally {
      reads.mockRestore();
    }
    expect(read.filter((id) => Object.values(set).includes(id as string))).toEqual([]);
    expect(await ownersOf(set)).toEqual(four(null));
    await force('crm_sales_order', order, { owner_id: bob.id });
    await fill();
    expect(await ownersOf(set)).toEqual(four(bob));
  }, 60_000);

  it('reads OWNER_FILL_LIMIT of each, and ends refused when it reached that on any', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === FLOW)!;
    const finds = flow.nodes.filter((n: Rec) => n.type === 'get_record');
    expect(finds.map((n: Rec) => [n.config.objectName, n.config.limit]).sort()).toEqual([...BILLING].sort().map((object) => [object, OWNER_FILL_LIMIT]));
    expect(flow.nodes.find((n: Rec) => n.id === 'end_truncated').config.outcome).toBe('refused');
    const edge = flow.edges.find((e: Rec) => e.target === 'end_truncated');
    const list = (n: number) => new Array(n).fill({});
    for (const full of finds.map((n: Rec) => n.config.outputVariable)) {
      const read = (n: number) => Object.fromEntries(finds.map((f: Rec) => [f.config.outputVariable, list(f.config.outputVariable === full ? n : 0)]));
      expect([conditionHolds(verify, edge.condition, read(OWNER_FILL_LIMIT)), conditionHolds(verify, edge.condition, read(OWNER_FILL_LIMIT - 1))], full).toEqual([true, false]);
    }
  });

  it('runs every hour, as the system, for every installation', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === FLOW)!;
    expect([flow.type, flow.status, flow.defaultActive ?? true, flow.runAs]).toEqual(['schedule', 'active', true, 'system']);
    expect(flow.nodes.find((n: Rec) => n.type === 'start').config.schedule).toMatchObject({ expression: '0 * * * *', timezone: 'UTC' });
  });

  it('a row that breaks a rule of today stays without an owner and holds back no other', async () => {
    const first = await onAll(ann, bob, cleo);
    const broken = await onAll(ann, bob, cleo);
    const last = await onAll(ann, bob, cleo);
    // Due before it was issued: any update of it is refused.
    await force('crm_invoice', broken.set.crm_invoice, { due_date: '2020-01-01' });
    await fill();
    expect([await ownersOf(first.set), await ownersOf(broken.set), await ownersOf(last.set)]).toEqual([four(cleo), [null, cleo.id, cleo.id, cleo.id], four(cleo)]);
    // The run is a completed one, and its history names the row and the reason.
    const logged = (await verify.rows('sys_automation_run', { flow_name: FLOW })).sort((a, b) => String(a.finished_at).localeCompare(String(b.finished_at))).at(-1)!;
    expect([logged.status, logged.node_id]).toEqual(['completed', 'all_read']);
    const refused = (JSON.parse(String(logged.steps_json)) as Rec[]).filter((s) => s.status === 'failure');
    expect(refused.map((s) => [s.nodeId, String(s.error.message).includes(broken.set.crm_invoice)])).toEqual([['set_invoices', true]]);
    await force('crm_invoice', broken.set.crm_invoice, { due_date: null });
  }, 60_000);
});

describe('what the filled owner opens', () => {
  it('a step 7.2 wrote for a confirmed order: the rep has it and Request Invoice again, the manager changes it', async () => {
    const order = await document('crm_sales_order', await account(ann), bob, { subtotal: 1_000 });
    await systemUpdate(verify, 'crm_sales_order', { id: order, status: 'confirmed' });
    const step = await settle(async () => {
      const [made] = await verify.rows('crm_billing_milestone', { crm_sales_order: order });
      expect(made?.origin).toBe('order_confirmation');
      return String(made!.id);
    });
    await force('crm_billing_milestone', step, { owner_id: null });
    const may = (who: Person) => letters(who, 'crm_billing_milestone', step, 'RE', { description: 'Edited' });
    const request = () => send(bob, 'POST', '/actions/crm_billing_milestone/request_invoice', { recordId: step, params: { taxRate: 13 } });
    expect([await may(bob), await may(manager), (await request()).status < 300]).toEqual(['--', 'R-', false]);
    await fill();
    expect([await may(bob), await may(manager)]).toEqual(['RE', 'RE']);
    const run = await request();
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect((await verify.rows('crm_invoice_request', { crm_sales_order: order })).map((r) => r.owner_id)).toEqual([bob.id]);
  }, 60_000);

  it('the other three too: as if they had been saved today', async () => {
    const customer = await account(ann);
    const saved = (await billedOrder(customer, bob)).set;
    const filled = await unowned((await billedOrder(customer, bob)).set);
    expect(await billingReach(receivable, filled, 'RE')).toEqual(['R-', 'R-', 'R-', 'R-']);
    await fill();
    for (const [who, name] of [[bob, 'bob'], [manager, 'manager'], [receivable, 'receivable'], [ann, 'ann']] as const) expect(await billingReach(who, filled, 'RE'), name).toEqual(await billingReach(who, saved, 'RE'));
    expect(await billingReach(bob, filled, 'RE')).toEqual(['R-', 'R-', 'RE', 'RE']);
  }, 60_000);

  it('a request In Approval gets the owner, and its approval, its status and Requested By stay', async () => {
    const customer = await account(ann);
    await approveAccount(verify, customer);
    await one('crm_billing_info', { crm_account: customer, invoice_title: 'Fill Buyer', tax_id: '91310000FILLBUYR1X', is_default: true, default_invoice_type: 'vat_ordinary', default_invoice_medium: 'e_invoice' });
    const order = await document('crm_sales_order', customer, ann, { subtotal: 1_000 });
    await force('crm_sales_order', order, { status: 'confirmed' });
    await systemUpdate(verify, 'sys_user', { id: ann.id, manager_id: manager.id });
    const made = await send(ann, 'POST', '/data/crm_invoice_request', { crm_sales_order: order });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = String(made.body.id ?? made.body.record?.id);
    expect((await send(ann, 'POST', '/data/crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Work', quantity: 1, unit_price: 100, tax_rate: 6 })).status).toBe(201);
    expect((await send(ann, 'PATCH', `/data/crm_invoice_request/${id}`, { status: 'in_approval' })).status).toBe(200);
    const pending = async () => (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id })).filter((r) => r.status === 'pending');
    const step = await settle(async () => { const [open] = await pending(); expect(open).toBeTruthy(); return open!; });
    await force('crm_invoice_request', id, { owner_id: null });
    await force('crm_sales_order', order, { owner_id: bob.id });
    const before = (await row('crm_invoice_request', id))!;
    await fill();
    const after = (await row('crm_invoice_request', id))!;
    expect([changed(before, after), after.owner_id, after.status, after.requested_by]).toEqual([['owner_id'], bob.id, 'in_approval', ann.id]);
    expect((await pending()).map((r) => r.id)).toEqual([step.id]);
  }, 60_000);
});
