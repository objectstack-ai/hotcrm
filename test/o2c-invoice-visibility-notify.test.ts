// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Invoicing 9 (hotcrm#3060, part of #3050; the parent's 「子单 9」), on the
 * booted app.
 *
 * - **Notices.** An invoice request approved to To Invoice tells everyone in
 *   Accounts Receivable; a rejection tells the requester; the requester's own
 *   recall tells nobody (`invoice_request_approval`). An invoice registered
 *   against a request tells the requester (`invoice_registered_notice`).
 * - **The account's quota.** The account shows Requested and Available to
 *   Request beside Invoiced, Uninvoiced and Unpaid, as the order and the
 *   contract do.
 * - **Invoices are registered through a request.** Sales cannot enter an
 *   invoice directly; Accounts Receivable and the Finance Controller can (the
 *   permissions table on #3050).
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let finance: Person;
let finance2: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  finance = await signUpPerson(verify, 'ar1@o2c-invoice-notify.test', {
    name: 'AR One', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  finance2 = await signUpPerson(verify, 'ar2@o2c-invoice-notify.test', {
    name: 'AR Two', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const num = (v: unknown): number => Number(v ?? 0);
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
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

const person = (name: string, extra: { positions?: string[]; permissionSets?: string[] } = {}): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@o2c-invoice-notify.test`, {
    name, positions: extra.positions ?? ['crm_sales_rep'], permissionSets: extra.permissionSets ?? ['sales_rep'],
  });

/** An order of `total` on a new account of `rep`'s, with its Default Billing Info. */
const deal = async (rep: Person, total: number): Promise<{ account: Rec; order: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Notify Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Notify Buyer ${k} Ltd.`, tax_id: `91310000NT${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Notify Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: total,
  }]);
  return { account: account!, order: order! };
};

/** A submitted request of `rep`'s on `order`, one line of `amount` at 13 %. */
const submitted = async (rep: Person, orderId: string, amount: number): Promise<string> => {
  const res = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: orderId });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Item ${++k}`, quantity: 1, unit_price: amount, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  const sub = await send(rep, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' });
  expect(sub.status, JSON.stringify(sub.body)).toBe(200);
  return id;
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id })).find((r) => r.status === 'pending');
const decide = async (who: Person, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await settle(async () => {
    const p = await pending(id);
    expect(p, `an open approval step on ${id}`).toBeTruthy();
    return p!;
  });
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};
const statusOf = async (id: string): Promise<string> => String((await row('crm_invoice_request', id)).status);

/** The inbox notices of `topic` that point at `url`, per recipient. */
const inbox = async (topic: string, url: string): Promise<Rec[]> =>
  (await verify.rows('sys_inbox_message', { topic })).filter((r) => r.action_url === url);
const recipients = (rows: Rec[]): string[] => [...new Set(rows.map((r) => String(r.user_id)))].sort();

describe('who is told — invoice_request_approval, invoice_registered_notice (#3060)', () => {
  it('approved to To Invoice: everyone in Accounts Receivable is told, the requester is not', async () => {
    const rep = await person('Approved Rep');
    const { order } = await deal(rep, 5_000);
    const id = await submitted(rep, order.id, 1_130);
    const number = String((await row('crm_invoice_request', id)).request_number);
    // No manager: Accounts Receivable decides alone.
    await decide(finance, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('to_invoice'));
    const told = await settle(async () => {
      const rows = await inbox('invoice_request_to_invoice', `/crm_invoice_request/${id}`);
      expect(recipients(rows)).toEqual([finance.id, finance2.id].sort());
      return rows;
    });
    expect(told).toHaveLength(2);
    expect(String(told[0]!.title ?? told[0]!.subject ?? ''), 'the request is named').toContain(number);
    expect(recipients(told)).not.toContain(rep.id);
  });

  it('rejected: the requester is told; nobody in Accounts Receivable is', async () => {
    const manager = await person('Rejecting Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Rejected Rep');
    await systemUpdate(verify, 'sys_user', { id: rep.id, manager_id: manager.id });
    const { order } = await deal(rep, 5_000);
    const id = await submitted(rep, order.id, 1_130);
    await decide(manager, id, 'reject');
    await settle(async () => expect(await statusOf(id)).toBe('rejected'));
    await settle(async () => expect(recipients(await inbox('invoice_request_rejected', `/crm_invoice_request/${id}`))).toEqual([rep.id]));
    expect(await inbox('invoice_request_to_invoice', `/crm_invoice_request/${id}`)).toEqual([]);
  });

  it('recalled by the requester: nobody is told', async () => {
    const rep = await person('Recalling Rep');
    const { order } = await deal(rep, 5_000);
    const id = await submitted(rep, order.id, 1_130);
    await decide(rep, id, 'recall');
    await settle(async () => expect(await statusOf(id)).toBe('withdrawn'));
    // The recall's run has ended once the status is written; give a stray
    // notice the same window the others are given, then read none.
    await new Promise((r) => setTimeout(r, 1_000));
    expect(await inbox('invoice_request_rejected', `/crm_invoice_request/${id}`)).toEqual([]);
    expect(await inbox('invoice_request_to_invoice', `/crm_invoice_request/${id}`)).toEqual([]);
  });

  it('an invoice registered against the request tells the requester, once per invoice', async () => {
    const rep = await person('Registered Rep');
    const { order } = await deal(rep, 10_000);
    const id = await submitted(rep, order.id, 2_260);
    await decide(finance, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('to_invoice'));
    const res = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
      recordId: id, params: { invoice_number: `NT-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: id });
    expect(invoice, 'the registered invoice').toBeTruthy();
    const told = await settle(async () => {
      const rows = await inbox('invoice_registered', `/crm_invoice/${invoice!.id}`);
      expect(recipients(rows)).toEqual([rep.id]);
      return rows;
    });
    expect(told).toHaveLength(1);
    expect(String(told[0]!.title ?? told[0]!.subject ?? ''), 'the invoice is named').toContain(String(invoice!.invoice_number));
  });

  it('an invoice entered with no request tells nobody', async () => {
    const rep = await person('Direct Rep');
    const { account, order } = await deal(rep, 10_000);
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'confirmed' });
    const res = await send(finance, 'POST', 'data/crm_invoice', {
      crm_account: account.id, crm_sales_order: order.id, invoice_number: `DIRECT-${++k}`, issue_date: '2026-12-20',
      amount: 500, status: 'issued', invoice_type: 'vat_ordinary', invoice_medium: 'paper',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const invoiceId = String(res.body.record?.id ?? res.body.id);
    await new Promise((r) => setTimeout(r, 1_000));
    expect(await inbox('invoice_registered', `/crm_invoice/${invoiceId}`)).toEqual([]);
  });
});

describe('the account shows Requested and Available to Request (#3060)', () => {
  it('Requested sums the account\'s requests in flight; Available to Request is Uninvoiced less it', async () => {
    const rep = await person('Account Quota Rep');
    const { account, order } = await deal(rep, 10_000);
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'confirmed' });
    await settle(async () => expect(num((await row('crm_account', account.id)).uninvoiced_amount)).toBe(10_000));
    await submitted(rep, order.id, 3_000);
    await settle(async () => {
      const a = await row('crm_account', account.id);
      expect([num(a.requested_amount), num(a.uninvoiced_amount)]).toEqual([3_000, 10_000]);
    });
    // As the rep, through the API the page reads: the formula is computed on read.
    const served = await send(rep, 'GET', `data/crm_account/${account.id}`);
    expect(served.status).toBe(200);
    expect([num(served.body.record.requested_amount), num(served.body.record.available_to_request)]).toEqual([3_000, 7_000]);
  });
});

describe('invoices are registered through a request (#3060, the permissions table on #3050)', () => {
  const direct = async (who: Person, accountId: string): Promise<number> =>
    (await send(who, 'POST', 'data/crm_invoice', {
      crm_account: accountId, invoice_number: `PERM-${++k}`, issue_date: '2026-12-20',
      amount: 100, status: 'issued', invoice_type: 'vat_ordinary', invoice_medium: 'paper',
    })).status;

  it('a rep and a sales manager cannot enter an invoice; Accounts Receivable and the Finance Controller can', async () => {
    const rep = await person('Permission Rep');
    const manager = await person('Permission Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const controller = await person('Permission Controller', { positions: ['crm_finance_controller'], permissionSets: ['finance_controller'] });
    const { account } = await deal(rep, 1_000);
    expect(await direct(rep, account.id), 'rep').toBe(403);
    expect(await direct(manager, account.id), 'sales manager').toBe(403);
    expect(await direct(finance, account.id), 'accounts receivable').toBe(201);
    expect(await direct(controller, account.id), 'finance controller').toBe(201);
  });

  it('the Finance Controller corrects an invoice and adds billing info, and deletes neither', async () => {
    const rep = await person('Controller Rep');
    const controller = await person('Correcting Controller', { positions: ['crm_finance_controller'], permissionSets: ['finance_controller'] });
    const { account } = await deal(rep, 1_000);
    const created = await send(controller, 'POST', 'data/crm_invoice', {
      crm_account: account.id, invoice_number: `CTL-${++k}`, issue_date: '2026-12-20',
      amount: 100, status: 'issued', invoice_type: 'vat_ordinary', invoice_medium: 'paper',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const invoiceId = String(created.body.record?.id ?? created.body.id);
    const edited = await send(controller, 'PATCH', `data/crm_invoice/${invoiceId}`, { erp_ref: `ERP-CTL-${k}` });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    const removed = await verify.raw(`/api/v1/data/crm_invoice/${invoiceId}`, { method: 'DELETE', headers: { authorization: `Bearer ${controller.token}` } });
    expect(removed.status).toBe(403);
    const info = await send(controller, 'POST', 'data/crm_billing_info', {
      crm_account: account.id, invoice_title: `Controller Buyer ${k} Ltd.`, tax_id: `91310000CT${k}X`,
      default_invoice_type: 'vat_ordinary', default_invoice_medium: 'paper',
    });
    expect(info.status, JSON.stringify(info.body)).toBe(201);
  });
});
