// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { INVOICE_KIND } from './helpers/invoice-kind';
import { hotcrmStack, signUpPerson, committedFile, flowRuns, notificationsTo, type Person } from './helpers/verify-stack';

/**
 * Contracts 7 (hotcrm#3094, part of #3084), on the booted app: a framework
 * agreement's change order shows the quota, and the payment plan follows the
 * change.
 *
 *  1. A framework agreement's change order shows the Ordered Amount and the
 *     Remaining Quota After Change; a value after the change of 0 is no
 *     ceiling (hotcrm#3089), so the remaining quota is empty.
 *  2. A new value below what is ordered WARNS (`contract_change_below_ordered`)
 *     and the change order is saved; below invoiced + requested, or below
 *     received, is still refused (the maintainer's rule of
 *     2026-12-24T10:05Z, `contract_change_effect`), naming the amounts.
 *  3. When the change applies, the contract's own payment plan follows the
 *     new value if it is one step with nothing received
 *     (`contract_value_plan_step`); otherwise the contract's owner is told to
 *     adjust it by hand. An order's steps are never moved.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let manager: Person;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  manager = await signUpPerson(verify, 'manager@contract-change-quota.test', {
    name: 'Quota Change Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  rep = await signUpPerson(verify, 'rep@contract-change-quota.test', {
    name: 'Quota Change Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person, method: 'GET' | 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const num = (v: unknown): number => Number(v ?? 0);
const contractRow = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
const changeRow = async (id: string): Promise<Rec> => (await verify.rows('crm_contract_change', { id }))[0]!;
/** The change order as the rep's console reads it: formulas computed. */
const changeAsRead = async (id: string): Promise<Rec> => {
  const res = await send(rep, 'GET', `data/crm_contract_change/${id}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body.record ?? res.body.data ?? res.body) as Rec;
};

/** An Activated contract of `form` at `value`, owned by the rep, written as the system. */
const activated = async (value: number, extra: Rec = {}): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Quota Change Co ${++k}`, type: 'customer', owner_id: rep.id, approval_status: 'approved',
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Quill', last_name: `Signer ${k}`, email: `quill${k}@contract-change-quota.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Quota Change Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, status: 'activated',
    contract_form: 'framework', contract_type: 'service', contract_value: value, billing_frequency: 'monthly',
    payment_terms: 'net_30', start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12,
    owner_id: rep.id, signed_copy: await committedFile(verify, rep.id), ...extra,
  }]);
  return contract!;
};
/** What the orders under the contract add up to, as the roll-up stores it (confirmed and completed orders). */
const ordered = async (contractId: string, amount: number): Promise<void> => {
  const ql = verify.kernel.getService<Rec>('objectql');
  await ql.getDriverForObject('crm_contract').update('crm_contract', contractId, { order_amount: amount });
};

const make = (contractId: string, doc: Rec) =>
  send(rep, 'POST', 'data/crm_contract_change', { crm_contract: contractId, reason: `Re-scoped ${++k}`, ...doc });
const belowOrdered = (res: { body: Rec }): Rec[] =>
  ((res.body.warnings ?? []) as Rec[]).filter((w) => String(w.rule ?? w.name ?? '').startsWith('contract_change_below_ordered'));
const idOf = (res: { body: Rec }): string => String(res.body.id ?? res.body.data?.id ?? res.body.record?.id);

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_contract_change', record_id: id })).find((r) => r.status === 'pending');
/** The manager approves level 1, and the rep uploads the agreement: the change applies. */
const apply = async (changeId: string): Promise<void> => {
  const open = await settle(async () => {
    const p = await pending(changeId);
    expect(p, `an open approval step on ${changeId}`).toBeTruthy();
    return p!;
  });
  const decided = await send(manager, 'POST', `approvals/requests/${open.id}/approve`, { comment: 'Approved in test.' });
  expect(decided.status, JSON.stringify(decided.body)).toBe(200);
  await settle(async () => expect((await changeRow(changeId)).status).toBe('approved'));
  const res = await send(rep, 'PATCH', `data/crm_contract_change/${changeId}`, { amendment: await committedFile(verify, rep.id) });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect((await changeRow(changeId)).status).toBe('applied');
};

describe("a framework agreement's change order shows the quota, and below what is ordered warns", () => {
  it('300,000 ordered, changed to 200,000: a warning, the change order is saved, Remaining Quota After Change reads -100,000', async () => {
    const c = await activated(400_000);
    await ordered(c.id, 300_000);
    const res = await make(c.id, { new_value: 200_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(belowOrdered(res).length, JSON.stringify(res.body.warnings)).toBeGreaterThan(0);
    const ch = await changeAsRead(idOf(res));
    expect(ch.status).toBe('in_approval');
    expect([num(ch.ordered_amount), num(ch.remaining_quota_after)]).toEqual([300_000, -100_000]);
    // The contract keeps its value until the change applies.
    expect(num((await contractRow(c.id)).contract_value)).toBe(400_000);
  });

  it('at or above what is ordered: no warning, and the quota left is the new value less what is ordered', async () => {
    const c = await activated(400_000);
    await ordered(c.id, 300_000);
    const res = await make(c.id, { new_value: 300_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(belowOrdered(res)).toEqual([]);
    const ch = await changeAsRead(idOf(res));
    expect([num(ch.ordered_amount), num(ch.remaining_quota_after)]).toEqual([300_000, 0]);
  });

  it('a new value of 0 is no ceiling (hotcrm#3089): no warning, Remaining Quota After Change is empty', async () => {
    const c = await activated(400_000);
    await ordered(c.id, 300_000);
    const res = await make(c.id, { new_value: 0 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(belowOrdered(res)).toEqual([]);
    const ch = await changeAsRead(idOf(res));
    expect(num(ch.ordered_amount)).toBe(300_000);
    expect(ch.remaining_quota_after ?? null).toBeNull();
  });

  it('an Other contract carries no quota: neither figure, and no warning', async () => {
    const c = await activated(400_000, { contract_form: 'other' });
    await ordered(c.id, 300_000);
    const res = await make(c.id, { new_value: 200_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect(belowOrdered(res)).toEqual([]);
    const ch = await changeAsRead(idOf(res));
    expect([ch.ordered_amount ?? null, ch.remaining_quota_after ?? null]).toEqual([null, null]);
  });

  it('below invoiced + requested is still refused, naming both amounts', async () => {
    const c = await activated(400_000);
    await ordered(c.id, 300_000);
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-QCH-${++k}`, crm_contract: c.id, issue_date: '2026-10-01', amount: 250_000,
    }, { as: admin });
    await settle(async () => expect(num((await contractRow(c.id)).invoiced_amount)).toBe(250_000));
    const res = await make(c.id, { new_value: 200_000 });
    expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([400, 'VALIDATION_FAILED']);
    const message = String(res.body.message ?? res.body.error?.message ?? res.body.userMessage ?? '');
    expect(message, JSON.stringify(res.body)).toContain('invoiced under it (250,000.00)');
    expect(message).toContain('in flight hold (0.00)');
  });
});

describe('the payment plan follows the applied change (contract_value_plan_step)', () => {
  const step = async (c: Rec, planned: number, extra: Rec = {}): Promise<Rec> => {
    const [row] = await verify.seed('crm_billing_milestone', [{
      name: `Step ${++k}`, crm_account: c.crm_account, crm_contract: c.id, planned_amount: planned, planned_date: '2027-06-01', ...extra,
    }]);
    return row!;
  };
  const planned = async (id: string): Promise<number> => num((await verify.rows('crm_billing_milestone', { id }))[0]!.planned_amount);
  const adjustNotices = (): Promise<Rec[]> => notificationsTo(verify, rep.id, 'contract_plan_adjust');

  it("one step with nothing received takes the new value, and nobody is asked to adjust it", async () => {
    const c = await activated(100_000);
    const lone = await step(c, 100_000);
    const before = (await adjustNotices()).length;
    const res = await make(c.id, { new_value: 150_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    await apply(idOf(res));
    await settle(async () => expect(await planned(lone.id)).toBe(150_000));
    await settle(async () => expect((await flowRuns(verify, 'contract_value_plan_step', idOf(res))).at(-1)?.status).toBe('completed'));
    expect((await adjustNotices()).length).toBe(before);
  });

  it('several steps are left as they are, and the owner is told to adjust the plan by hand', async () => {
    const c = await activated(100_000);
    const a = await step(c, 40_000);
    const b = await step(c, 60_000);
    const before = (await adjustNotices()).length;
    const res = await make(c.id, { new_value: 150_000 });
    await apply(idOf(res));
    await settle(async () => expect((await adjustNotices()).length).toBe(before + 1));
    expect([await planned(a.id), await planned(b.id)]).toEqual([40_000, 60_000]);
  });

  it('one step with money received is left as it is, and the owner is told', async () => {
    const c = await activated(100_000);
    const lone = await step(c, 100_000);
    await verify.hooks.run('crm_payment', 'insert', {
      crm_contract: c.id, crm_billing_milestone: lone.id, payment_date: '2026-10-02', amount: 10_000,
    }, { as: admin });
    await settle(async () => expect(num((await verify.rows('crm_billing_milestone', { id: lone.id }))[0]!.received_amount)).toBe(10_000));
    const before = (await adjustNotices()).length;
    const res = await make(c.id, { new_value: 150_000 });
    await apply(idOf(res));
    await settle(async () => expect((await adjustNotices()).length).toBe(before + 1));
    expect(await planned(lone.id)).toBe(100_000);
  });

  it('a change order that keeps the value leaves the plan alone', async () => {
    const c = await activated(100_000);
    const a = await step(c, 40_000);
    await step(c, 60_000);
    const before = (await adjustNotices()).length;
    const res = await make(c.id, { new_end_date: '2028-06-01' });
    await apply(idOf(res));
    expect((await flowRuns(verify, 'contract_value_plan_step', idOf(res))).length).toBe(0);
    expect(await planned(a.id)).toBe(40_000);
    expect((await adjustNotices()).length).toBe(before);
  });

  it("an order's step under the contract is the order's: not moved, and nobody is told", async () => {
    const c = await activated(100_000);
    const [order] = await verify.seed('crm_sales_order', [{
      name: `Quota Change Order ${++k}`, crm_account: c.crm_account, crm_contract: c.id, status: 'draft', owner_id: rep.id,
    }]);
    const orderStep = await step(c, 30_000, { crm_sales_order: order!.id });
    const before = (await adjustNotices()).length;
    const res = await make(c.id, { new_value: 150_000 });
    await apply(idOf(res));
    await settle(async () => expect((await flowRuns(verify, 'contract_value_plan_step', idOf(res))).at(-1)?.status).toBe('completed'));
    expect(await planned(orderStep.id)).toBe(30_000);
    expect((await adjustNotices()).length).toBe(before);
  });
});
