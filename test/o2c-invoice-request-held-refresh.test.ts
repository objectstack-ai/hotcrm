// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * A request held between an approval decision and its judgement does not stop
 * the refresh of the other requests (hotcrm#3227).
 *
 * Declaring `closedStates` on the invoice request (the one badge) also turns
 * on the platform's passage hold: after an approver decides a step, and until
 * the approval has judged what follows, an app automation write on that
 * request (a `runAs: 'system'` hook, a flow) is refused 409 RECORD_LOCKED. In
 * a live run that window is milliseconds; if the run dies after the decision
 * it lasts until the platform's reconciler judges it. Three hooks write the
 * requests In Approval of a deal or a Billing Info one by one —
 * `billing_info_request_check`, `invoice_quota_refresh` and
 * `invoice_request_quota_refresh` — and each now skips a held request and
 * goes on, as `sales_order_status_request_check` does (`guarded`), so one
 * held request neither fails the save that set the refresh off nor leaves
 * the others unrefreshed.
 *
 * The hold is made here as a dead run leaves it: the request's open approval
 * step written decided, with the decision not judged (`unjudged_since`).
 *
 * A Quota Check a refresh skipped is decided again when the approval hands the
 * request on to the next step (`handOff` on `invoice_request_approval`): the
 * last case ends the hold, has the manager approve for real and reads the
 * check on the request now at Accounts Receivable.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-request-held-refresh.test', { name: 'Held Rep', permissionSets: ['sales_rep'] });
}, 180_000);

const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (token: string, method: 'POST' | 'PATCH', path: string, doc: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(doc),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

/** A Confirmed order of the rep's, with its default Billing Info. */
const deal = async (who: Person = rep): Promise<{ order: Rec; billing: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Held Account ${++k}`, type: 'customer', industry: 'technology', owner_id: who.id,
  }]);
  const [billing] = await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Held Buyer ${k} Ltd.`, tax_id: `91310000HR${k}X`,
    billing_address: `${k} Buyer Road`, billing_phone: `021-${k}`, bank_name: 'Bank of Somewhere', bank_account: `6222${k}`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', receiving_email: `ap${k}@buyer.test`, is_default: true,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Held Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: who.id, subtotal: 10_000,
  }]);
  return { order: order!, billing: billing! };
};

/** A request of the rep's on the order with one line of `amount`, submitted. */
const submitted = async (order: Rec, amount: number, who: Person = rep): Promise<string> => {
  const made = await send(who.token, 'POST', 'crm_invoice_request', { crm_sales_order: order.id });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const id = String(made.body.record?.id ?? made.body.id);
  const line = await send(who.token, 'POST', 'crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Held item ${++k}`, quantity: 1, unit_price: amount, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(who.token, 'PATCH', `crm_invoice_request/${id}`, { status: 'in_approval' })).status).toBe(200);
  await settle(async () => expect((await row('crm_invoice_request', id)).status).toBe('in_approval'));
  return id;
};
const openStep = (id: string): Promise<Rec> => vi.waitFor(async () => {
  const [r] = await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id, status: 'pending' });
  expect(r, `an open approval step on ${id}`).toBeTruthy();
  return r!;
}, { timeout: 15_000, interval: 100 });

/**
 * The first of the order's requests In Approval in the order the hooks read
 * them, so the held one comes before the others and a loop that stopped at it
 * would leave them unrefreshed.
 */
const firstOf = async (order: Rec, ids: string[]): Promise<string> => {
  const rows = await verify.rows('crm_invoice_request', { crm_sales_order: order.id, status: 'in_approval' });
  const first = rows.map((r) => String(r.id)).find((id) => ids.includes(id));
  expect(first, 'fixture: the requests are In Approval').toBeTruthy();
  return first!;
};

/** The request's open step decided, its decision not judged: the state a run that died after the decision leaves. */
const held = async (id: string): Promise<void> => {
  const step = await openStep(id);
  await systemUpdate(verify, 'sys_approval_request', { id: step.id, status: 'approved', unjudged_since: new Date().toISOString() });
  // The hold is real: an app automation write on the request is refused.
  const res = await verify.hooks.run('crm_invoice_request', 'update', { id, quota_check: null }, { as: admin }).then(
    () => 'written', (err: { code?: string }) => String(err?.code));
  expect(res, 'fixture: the request is held between the decision and its judgement').toBe('RECORD_LOCKED');
};

describe('a held request does not stop the refresh of the others (hotcrm#3227)', () => {
  it('invoice_quota_refresh: an invoice registered directly still refreshes the request not held', async () => {
    const { order } = await deal();
    const ids = [await submitted(order, 4_000), await submitted(order, 4_000)];
    const a = await firstOf(order, ids);
    const b = ids.find((id) => id !== a)!;
    await held(a);
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-HELD-${++k}`, crm_sales_order: order.id, issue_date: '2026-12-01', amount: 5_000,
    }, { as: admin });
    await settle(async () => expect(await row('crm_invoice_request', b)).toMatchObject({ status: 'in_approval', quota_check: 'over' }));
  }, 90_000);

  it('invoice_request_quota_refresh: a request released still saves, and refreshes the request not held', async () => {
    const { order } = await deal();
    const ids = [await submitted(order, 2_000), await submitted(order, 2_000)];
    const b = await submitted(order, 4_000);
    const a = await firstOf(order, ids);
    const c = ids.find((id) => id !== a)!;
    await settle(async () => expect(await row('crm_invoice_request', c)).toMatchObject({ quota_check: 'within', available_to_request: 4_000 }));
    await held(a);
    const step = await openStep(b);
    const res = await verify.apiAs(rep.token, 'POST', `/approvals/requests/${step.id}/recall`, { comment: 'recall in test.' });
    expect(res.status, await res.clone().text()).toBe(200);
    await settle(async () => expect((await row('crm_invoice_request', b)).status).toBe('withdrawn'));
    await settle(async () => expect(await row('crm_invoice_request', c)).toMatchObject({ quota_check: 'within', available_to_request: 8_000 }));
  }, 90_000);

  it('billing_info_request_check: a Billing Info edit still saves, and reminds the request not held', async () => {
    const { order, billing } = await deal();
    const ids = [await submitted(order, 1_000), await submitted(order, 1_000)];
    const a = await firstOf(order, ids);
    const b = ids.find((id) => id !== a)!;
    expect((await row('crm_invoice_request', b)).crm_billing_info, 'fixture: the request names the Billing Info').toBe(billing.id);
    await held(a);
    const res = await verify.apiAs(admin, 'PATCH', `/data/crm_billing_info/${billing.id}`, { invoice_title: `Held Buyer renamed ${++k} Ltd.` });
    expect(res.status, await res.clone().text()).toBe(200);
    await settle(async () => expect(String((await row('crm_invoice_request', b)).billing_reminder)).toContain('changed_after_submit'));
  }, 90_000);

  it('the hand-off to Accounts Receivable decides again the Quota Check a refresh skipped while the request was held', async () => {
    const manager = await signUpPerson(verify, 'manager@o2c-invoice-request-held-refresh.test', {
      name: 'Held Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
    });
    const managed = await signUpPerson(verify, 'managed@o2c-invoice-request-held-refresh.test', { name: 'Managed Rep', permissionSets: ['sales_rep'] });
    await systemUpdate(verify, 'sys_user', { id: managed.id, manager_id: manager.id });
    const { order } = await deal(managed);
    const ids = [await submitted(order, 4_000, managed), await submitted(order, 4_000, managed)];
    const a = await firstOf(order, ids);
    const b = ids.find((id) => id !== a)!;
    const step = await openStep(a);
    await held(a);
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-HELD-${++k}`, crm_sales_order: order.id, issue_date: '2026-12-01', amount: 5_000,
    }, { as: admin });
    await settle(async () => expect(await row('crm_invoice_request', b)).toMatchObject({ quota_check: 'over' }));
    // Skipped while held: the Quota Check still reads as before the invoice.
    expect(await row('crm_invoice_request', a), 'fixture: the refresh skipped the held request').toMatchObject({ quota_check: 'within' });
    // The hold ends and the manager decides the step for real.
    await systemUpdate(verify, 'sys_approval_request', { id: step.id, status: 'pending', unjudged_since: null });
    const res = await verify.apiAs(manager.token, 'POST', `/approvals/requests/${step.id}/approve`, { comment: 'Fine.' });
    expect(res.status, await res.clone().text()).toBe(200);
    await settle(async () => {
      const [next] = await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: a, status: 'pending' });
      expect(next?.id, 'the Accounts Receivable step is open').toBeTruthy();
      expect(next?.id).not.toBe(step.id);
    });
    await settle(async () => expect(await row('crm_invoice_request', a)).toMatchObject({ status: 'in_approval', quota_check: 'over' }));
  }, 90_000);
});
