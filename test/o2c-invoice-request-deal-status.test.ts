// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { committedFile, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * An invoice request is submitted only on a deal that stands (hotcrm#3146,
 * part of #3050; the rule settled on 2026-12-22), on the booted app:
 *
 * - **An order**: Confirmed or Completed submits; Draft (and In Approval) is
 *   refused, asking to confirm the order first; Cancelled is refused. Only the
 *   order's status counts, not its contract's.
 * - **Only a contract**: Activated, Expired or Terminated submits; every status
 *   before Activated is refused.
 * - For everyone, administrators included; a draft is still created and edited.
 *   A request made from a payment plan step is judged the same way.
 * - **After the submit** nothing is rejected automatically: an order that goes
 *   back to Draft, or is cancelled, marks the request's **Order Check**, and
 *   it stays In Approval; confirmed again, the mark clears.
 *
 * Every write a person makes is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-request-deal-status.test', {
    name: 'Deal Status Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (token: string, method: 'POST' | 'PATCH', path: string, doc: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(locale ? { 'accept-language': locale } : {}) },
    body: JSON.stringify(doc),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

/** The rep's account with its Default Billing Info, and a contact on it. */
const accountOf = async (): Promise<{ account: Rec; contact: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Deal Status Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Deal Status Buyer ${k} Ltd.`, tax_id: `91310000DS${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Deal', last_name: `Status ${k}`, email: `deal${k}@o2c-invoice-request-deal-status.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  return { account: account!, contact: contact! };
};
const orderOf = async (status: string, extra: Rec = {}): Promise<Rec> => {
  const { account } = await accountOf();
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Deal Status Order ${k}`, crm_account: account.id, status, owner_id: rep.id, subtotal: 10_000, ...extra,
  }]);
  return order!;
};
const contractOf = async (status: string): Promise<Rec> => {
  const { account, contact } = await accountOf();
  const [c] = await verify.seed('crm_contract', [{
    name: `Deal Status Contract ${k}`, crm_account: account.id, crm_contact: contact.id, contract_form: 'framework', contract_value: 50_000,
    start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, payment_terms: 'net_30',
    status, ...(status === 'activated' ? { signed_copy: await committedFile(verify, rep.id) } : {}), owner_id: rep.id,
  }]);
  return c!;
};

/** A draft request of the rep's with one line of 1,000 (rate 13 %): created and edited as usual. */
const request = async (deal: Rec): Promise<string> => {
  const res = await send(rep.token, 'POST', 'data/crm_invoice_request', deal);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  const line = await send(rep.token, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Deal status item ${++k}`, quantity: 1, unit_price: 1_000, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  const edited = await send(rep.token, 'PATCH', `data/crm_invoice_request/${id}`, { notes: 'Edited while the deal is not ready.' });
  expect(edited.status, JSON.stringify(edited.body)).toBe(200);
  return id;
};
const submit = (id: string, token: string = rep.token, locale?: string) =>
  send(token, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' }, locale);

const NOT_CONFIRMED = 'The order is not confirmed yet, so the invoice request cannot be submitted. Confirm the order first.';
const CANCELLED = 'The order is cancelled, so the invoice request cannot be submitted.';
const NOT_ACTIVE = 'The contract is not active yet, so the invoice request cannot be submitted.';
/** The ADR-0112 envelope, the refusal's reason and its own sentence; the request is still a Draft. */
const refused = async (res: { status: number; body: Rec }, id: string, message: string): Promise<void> => {
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.code).toBe('VALIDATION_FAILED');
  expect(String(res.body.userMessage ?? res.body.error)).toBe(message);
  expect((await row('crm_invoice_request', id)).status).toBe('draft');
};
const submitted = async (res: { status: number; body: Rec }, id: string): Promise<void> => {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect((await row('crm_invoice_request', id)).status).toBe('in_approval');
};

describe('the order\'s status on submit — invoice_request_quota (#3146)', () => {
  it('a Draft order is refused, asking to confirm it; once confirmed the same request submits', async () => {
    const order = await orderOf('draft');
    const id = await request({ crm_sales_order: order.id });
    await refused(await submit(id), id, NOT_CONFIRMED);
    // From the module's own packs.
    const zh = await submit(id, rep.token, 'zh-CN');
    expect(zh.status).toBe(400);
    expect(JSON.stringify(zh.body)).toContain('订单尚未确认，不能提交开票申请。请先确认订单。');
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'confirmed' });
    await submitted(await submit(id), id);
  });

  it('an order In Approval is not confirmed either; a Completed one submits', async () => {
    const pending = await orderOf('in_approval');
    const a = await request({ crm_sales_order: pending.id });
    await refused(await submit(a), a, NOT_CONFIRMED);
    const done = await orderOf('completed');
    const b = await request({ crm_sales_order: done.id });
    await submitted(await submit(b), b);
  });

  it('a Cancelled order is refused', async () => {
    const order = await orderOf('confirmed');
    const id = await request({ crm_sales_order: order.id });
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'cancelled' });
    await refused(await submit(id), id, CANCELLED);
    const zh = await submit(id, rep.token, 'zh-CN');
    expect(JSON.stringify(zh.body)).toContain('订单已取消，不能提交开票申请。');
  });

  it('administrators included', async () => {
    const order = await orderOf('draft');
    const id = await request({ crm_sales_order: order.id });
    await refused(await submit(id, admin), id, NOT_CONFIRMED);
  });

  it('with an order, only the order counts: a confirmed order under a Draft contract submits', async () => {
    const c = await contractOf('draft');
    const [order] = await verify.seed('crm_sales_order', [{
      name: `Deal Status Contract Order ${k}`, crm_account: c.crm_account, crm_contract: c.id, status: 'confirmed', owner_id: rep.id, subtotal: 10_000,
    }]);
    const id = await request({ crm_sales_order: order!.id });
    expect((await row('crm_invoice_request', id)).crm_contract).toBe(c.id);
    await submitted(await submit(id), id);
  });

  it('a request made from a payment plan step is judged the same way', async () => {
    const order = await orderOf('draft');
    const [step] = await verify.seed('crm_billing_milestone', [{
      name: 'Advance 30%', crm_account: order.crm_account, crm_sales_order: order.id, planned_amount: 3_000, planned_date: '2027-01-15',
    }]);
    const run = await send(rep.token, 'POST', 'actions/crm_billing_milestone/request_invoice', { recordId: step!.id, params: { taxRate: 13 } });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const [made] = await verify.rows('crm_invoice_request', { crm_sales_order: order.id });
    expect(made, 'no request was created').toBeTruthy();
    await refused(await submit(String(made!.id)), String(made!.id), NOT_CONFIRMED);
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'confirmed' });
    await submitted(await submit(String(made!.id)), String(made!.id));
  });
});

describe('the contract\'s status on submit, with no order — invoice_request_quota (#3146)', () => {
  it('every status before Activated is refused; Activated submits', async () => {
    for (const status of ['draft', 'in_approval', 'pending_signature']) {
      const c = await contractOf(status);
      const id = await request({ crm_contract: c.id });
      await refused(await submit(id), id, NOT_ACTIVE);
    }
    const c = await contractOf('activated');
    const id = await request({ crm_contract: c.id });
    await submitted(await submit(id), id);
    const zhC = await contractOf('draft');
    const zhId = await request({ crm_contract: zhC.id });
    expect(JSON.stringify((await submit(zhId, rep.token, 'zh-CN')).body)).toContain('合同尚未生效，不能提交开票申请。');
  });

  it('an Expired or Terminated contract still submits: what was delivered may still need invoicing', async () => {
    for (const status of ['expired', 'terminated']) {
      const c = await contractOf('activated');
      // At the driver: only an approved termination ends an Activated contract (hotcrm#3279).
      await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_contract').update('crm_contract', c.id, { status });
      const id = await request({ crm_contract: c.id });
      await submitted(await submit(id), id);
    }
  });
});

describe('after the submit: the Order Check, no automatic rejection — sales_order_status_request_check (#3146)', () => {
  it('back to Draft marks Order Not Confirmed; confirmed again clears it; cancelled marks Order Cancelled', async () => {
    const order = await orderOf('confirmed');
    const id = await request({ crm_sales_order: order.id });
    await submitted(await submit(id), id);
    expect((await row('crm_invoice_request', id)).order_check ?? null).toBeNull();

    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'draft' });
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({ status: 'in_approval', order_check: 'not_confirmed' }));

    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'confirmed' });
    await settle(async () => expect((await row('crm_invoice_request', id)).order_check ?? null).toBeNull());

    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'cancelled' });
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({ status: 'in_approval', order_check: 'cancelled' }));
  });
});
