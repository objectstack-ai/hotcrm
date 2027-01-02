// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Invoicing 4 (hotcrm#3054, part of #3050), on the booted app: the Invoice
 * Request and its lines.
 *
 * - **Lines**: amount = quantity × tax-inclusive unit price; tax = amount ÷
 *   (1 + rate) × rate, rounded to the cent on each line; several rates on one
 *   request; the header's Amount and Tax are the lines' sums; Copy from Order
 *   Lines fills item, quantity and price at the rate entered.
 * - **An order or a contract** is required; the order gives the account.
 * - **Account approval**: no new request for an account Pending or Rejected.
 * - **Billing Info**: the account's Default is filled and copied (the
 *   snapshot); another enabled one of the same account may be chosen; a
 *   disabled one or another account's is refused. The Billing Details
 *   Reminder (hotcrm#3144) tells Accounts Receivable, who confirms the details
 *   by approving, when they are used for the first time, differ from the last
 *   approved request, or changed on the account after the submit; what a
 *   submit needs follows the invoice type.
 * - **Statuses** and whose step each is: the requester submits (with a line),
 *   withdraws and cancels; the approval (#3057) decides; finance cancels a
 *   request To Invoice with a reason and completes its invoicing; the lines
 *   and the snapshot are held from In Approval on.
 * - **Permissions**: a rep reads only the requests of accounts they read;
 *   finance reads every request and creates none.
 *
 * Every write is a REST call or an action run as the person the rule is about.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let rep: Person;
let otherRep: Person;
let finance: Person;
let controller: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-request.test', { name: 'Request Rep', permissionSets: ['sales_rep'] });
  otherRep = await signUpPerson(verify, 'rep2@o2c-invoice-request.test', { name: 'Other Rep', permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, 'fin@o2c-invoice-request.test', {
    name: 'Request Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  controller = await signUpPerson(verify, 'ctl@o2c-invoice-request.test', {
    name: 'Request Controller', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
}, 180_000);

const send = async (who: Person, method: 'POST' | 'PATCH' | 'DELETE', path: string, doc?: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${who.token}`,
      ...(locale ? { 'accept-language': locale } : {}),
    },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const ref = (v: unknown): string => (v && typeof v === 'object' ? String((v as Rec).id ?? '') : String(v ?? ''));

/** The rep's account with an order, and the account's billing info. */
const fixture = async (opts: { owner?: Person; billing?: Rec | null } = {}) => {
  const owner = opts.owner ?? rep;
  const [account] = await verify.seed('crm_account', [{
    name: `Request Account ${++k}`, type: 'customer', industry: 'technology', owner_id: owner.id,
  }]);
  // A total well above every request below, so the quota (hotcrm#3055,
  // `test/o2c-invoice-quota.test.ts`) never decides a case here.
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Request Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: owner.id, subtotal: 1_000_000,
  }]);
  let billing: Rec | undefined;
  if (opts.billing !== null) {
    [billing] = await verify.seed('crm_billing_info', [{
      crm_account: account!.id, invoice_title: `Buyer ${k} Ltd.`, tax_id: `91310000MA${k}X`,
      billing_address: `${k} Buyer Road`, billing_phone: `021-${k}`,
      bank_name: 'Bank of Somewhere', bank_account: `6222${k}`, default_invoice_type: 'vat_special',
      default_invoice_medium: 'e_invoice', receiving_email: `ap${k}@buyer.test`, is_default: true, ...(opts.billing ?? {}),
    }]);
  }
  return { account: account!, order: order!, billing };
};

const newRequest = async (who: Person, doc: Rec): Promise<string> => {
  const res = await send(who, 'POST', 'crm_invoice_request', doc);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return idOf(res.body);
};
const addLine = async (who: Person, request: string, doc: Rec): Promise<{ status: number; body: Rec }> =>
  send(who, 'POST', 'crm_invoice_request_line', { crm_invoice_request: request, item_name: `Item ${++k}`, quantity: 1, unit_price: 100, tax_rate: 13, ...doc });
const setStatus = (who: Person, id: string, status: string, extra: Rec = {}) =>
  send(who, 'PATCH', `crm_invoice_request/${id}`, { status, ...extra });

/** A request of the rep's with one line, submitted, then decided as the approval would (#3057). */
/**
 * Decide the request's open approval step as `who` (hotcrm#3057). The rep has
 * no manager, so the one step is Accounts Receivable's.
 */
const decide = async (who: Person, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await vi.waitFor(async () => {
    const [r] = await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id, status: 'pending' });
    expect(r, `an open approval step on ${id}`).toBeTruthy();
    return r!;
  }, { timeout: 15_000, interval: 100 });
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, await res.clone().text()).toBe(200);
};
const settledStatus = (id: string, status: string): Promise<void> =>
  vi.waitFor(async () => expect((await row('crm_invoice_request', id)).status).toBe(status), { timeout: 15_000, interval: 100 });

const approvedRequest = async (): Promise<string> => {
  const f = await fixture();
  const id = await newRequest(rep, { crm_sales_order: f.order.id });
  expect((await addLine(rep, id, { quantity: 2, unit_price: 565 })).status).toBe(201);
  expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
  await decide(finance, id, 'approve');
  await settledStatus(id, 'to_invoice');
  return id;
};

describe('lines: amount, tax per line, header sums — invoice_request_line_number (#3054)', () => {
  it('amount = qty × price; tax = amount ÷ (1+rate) × rate rounded per line; several rates; header = line sums', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const a = await addLine(rep, id, { quantity: 10, unit_price: 113, tax_rate: 13 });
    const b = await addLine(rep, id, { quantity: 3, unit_price: 33.33, tax_rate: 6 });
    const c = await addLine(rep, id, { quantity: 1, unit_price: 100, tax_rate: 13 });
    for (const r of [a, b, c]) expect(r.status, JSON.stringify(r.body)).toBe(201);
    const la = await row('crm_invoice_request_line', idOf(a.body));
    const lb = await row('crm_invoice_request_line', idOf(b.body));
    const lc = await row('crm_invoice_request_line', idOf(c.body));
    expect([la.amount, la.tax]).toEqual([1130, 130]);
    // 99.99 ÷ 1.06 × 0.06 = 5.6598… → 5.66
    expect([lb.amount, lb.tax]).toEqual([99.99, 5.66]);
    // 100 ÷ 1.13 × 0.13 = 11.504… → 11.50
    expect([lc.amount, lc.tax]).toEqual([100, 11.5]);
    expect([la.line_number, lb.line_number, lc.line_number]).toEqual([1, 2, 3]);
    const header = await row('crm_invoice_request', id);
    expect(header.total_amount).toBeCloseTo(1329.99, 2);
    expect(header.total_tax).toBeCloseTo(147.16, 2);
  });

  it('Copy from Order Lines adds a line per order line, with its item, quantity and price, at the rate entered', async () => {
    const f = await fixture();
    await verify.seed('crm_sales_order_line', [
      { crm_sales_order: f.order.id, product_title: 'Server', quantity: 2, unit_price: 1000, discount: 0 },
      { crm_sales_order: f.order.id, product_title: 'Support', quantity: 4, unit_price: 250, discount: 10 },
    ]);
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const res = await verify.raw('/api/v1/actions/crm_invoice_request/copy_order_lines', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}` },
      body: JSON.stringify({ recordId: id, params: { tax_rate: 13 } }),
    });
    expect(res.status, await res.clone().text()).toBe(200);
    const lines = (await verify.rows('crm_invoice_request_line', { crm_invoice_request: id }))
      .sort((x, y) => x.line_number - y.line_number);
    expect(lines.map((l) => [l.item_name, l.quantity, l.unit_price, l.tax_rate, l.amount])).toEqual([
      ['Server', 2, 1000, 13, 2000],
      // 4 × 250 less 10 % = 900, so 225 a unit.
      ['Support', 4, 225, 13, 900],
    ]);
  });

  it('Copy from Order Lines is refused to someone who did not request it', async () => {
    const f = await fixture();
    await verify.seed('crm_sales_order_line', [{ crm_sales_order: f.order.id, product_title: 'Server', quantity: 1, unit_price: 10 }]);
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const res = await verify.raw('/api/v1/actions/crm_invoice_request/copy_order_lines', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${finance.token}` },
      body: JSON.stringify({ recordId: id, params: { tax_rate: 13 } }),
    });
    expect(res.status).toBe(403);
    expect(await verify.rows('crm_invoice_request_line', { crm_invoice_request: id })).toHaveLength(0);
  });
});

describe('order or contract, and the account — invoice_request_row_stamp (#3054)', () => {
  it('a request naming neither an order nor a contract is refused', async () => {
    const f = await fixture();
    const res = await send(rep, 'POST', 'crm_invoice_request', { crm_account: f.account.id });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(JSON.stringify(res.body)).toContain('Choose the order or the contract this invoice is requested for.');
  });

  it('the order gives the account; another account\'s order is refused', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    expect(ref((await row('crm_invoice_request', id)).crm_account)).toBe(f.account.id);
    expect(ref((await row('crm_invoice_request', id)).requested_by)).toBe(rep.id);
    const g = await fixture();
    const res = await send(rep, 'POST', 'crm_invoice_request', { crm_account: g.account.id, crm_sales_order: f.order.id });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });
});

describe('account approval gate — invoice_request_account_approval (#3054, as #2981)', () => {
  it.each(['pending', 'rejected'])('an account %s in approval gets no new request; approved and empty pass', async (verdict) => {
    const f = await fixture();
    await systemUpdate(verify, 'crm_account', { id: f.account.id, approval_status: verdict });
    const res = await send(rep, 'POST', 'crm_invoice_request', { crm_sales_order: f.order.id }, 'zh-CN');
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(res.body)).toContain(verdict === 'pending'
      ? '该客户尚未通过客户审批，暂不能申请开票。'
      : '该客户的审批已被驳回，请修改客户信息后重新提交审批。');
    await systemUpdate(verify, 'crm_account', { id: f.account.id, approval_status: 'approved' });
    await newRequest(rep, { crm_sales_order: f.order.id });
  });
});

/** The request's reminder, its differences and what it is missing, as lists. */
const listOf = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== 'string' || v.trim() === '') return [];
  try {
    const parsed: unknown = JSON.parse(v);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch { /* a comma list */ }
  return v.split(',').map((x) => x.trim()).filter(Boolean);
};
const reminderOf = async (id: string): Promise<{ reminder: string[]; differences: string[]; missing: string[] }> => {
  const r = await row('crm_invoice_request', id);
  return { reminder: listOf(r.billing_reminder), differences: listOf(r.billing_differences), missing: listOf(r.billing_missing) };
};
/** A request of the rep's on `order`, with one line, submitted and approved by Accounts Receivable. */
const approveOne = async (orderId: string): Promise<string> => {
  const id = await newRequest(rep, { crm_sales_order: orderId });
  expect((await addLine(rep, id, {})).status).toBe(201);
  const sub = await setStatus(rep, id, 'in_approval');
  expect(sub.status, JSON.stringify(sub.body)).toBe(200);
  await decide(finance, id, 'approve');
  await settledStatus(id, 'to_invoice');
  return id;
};

describe('billing info: default, choice, snapshot — invoice_request_billing (#3054)', () => {
  it('the account\'s Default is filled and its details copied', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const r = await row('crm_invoice_request', id);
    expect(ref(r.crm_billing_info)).toBe(f.billing!.id);
    expect(r).toMatchObject({
      invoice_title: f.billing!.invoice_title, tax_id: f.billing!.tax_id, bank_account: f.billing!.bank_account,
      invoice_type: 'vat_special', invoice_medium: 'e_invoice', receiving_email: f.billing!.receiving_email,
    });
  });

  it('switching to another enabled billing info of the account copies its details', async () => {
    const f = await fixture();
    const [second] = await verify.seed('crm_billing_info', [{
      crm_account: f.account.id, invoice_title: 'Second Title', tax_id: 'TAX-2', default_invoice_type: 'vat_ordinary',
      default_invoice_medium: 'paper', mailing_address: 'Mail Road 1',
    }]);
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const res = await send(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_billing_info: second!.id });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const r = await row('crm_invoice_request', id);
    expect(r).toMatchObject({
      invoice_title: 'Second Title', tax_id: 'TAX-2', invoice_type: 'vat_ordinary', invoice_medium: 'paper',
      mailing_address: 'Mail Road 1',
    });
    expect(r.receiving_email ?? null).toBeNull();
  });

  it('a disabled billing info, or another account\'s, is refused', async () => {
    const f = await fixture();
    const [off] = await verify.seed('crm_billing_info', [{ crm_account: f.account.id, invoice_title: 'Old Title', disabled: true }]);
    const other = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const disabled = await send(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_billing_info: off!.id });
    expect(disabled.status, JSON.stringify(disabled.body)).toBe(400);
    expect(JSON.stringify(disabled.body)).toContain('This billing info is disabled.');
    const foreign = await send(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_billing_info: other.billing!.id });
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(400);
    expect(JSON.stringify(foreign.body)).toContain('This billing info belongs to another account.');
    expect(ref((await row('crm_invoice_request', id)).crm_billing_info)).toBe(f.billing!.id);
  });

  it('once approved the snapshot is frozen: a changed billing info leaves it as approved', async () => {
    const f = await fixture();
    const id = await approveOne(f.order.id);
    const before = await row('crm_invoice_request', id);
    expect((await send(rep, 'PATCH', `crm_billing_info/${ref(before.crm_billing_info)}`, { invoice_title: 'Renamed Ltd.' })).status).toBe(200);
    expect((await row('crm_invoice_request', id)).invoice_title).toBe(before.invoice_title);
    // A rep's write to the snapshot of an approved request does not land.
    await send(rep, 'PATCH', `crm_invoice_request/${id}`, { invoice_title: 'Changed by rep' });
    expect((await row('crm_invoice_request', id)).invoice_title).toBe(before.invoice_title);
  });
});

describe('the Billing Details Reminder — invoice_request_billing, billing_info_request_check (#3144)', () => {
  it('a new account\'s first request shows First Use; once approved, a request with the same details shows none', async () => {
    const f = await fixture();
    const first = await newRequest(rep, { crm_sales_order: f.order.id });
    expect(await reminderOf(first)).toEqual({ reminder: ['first_use'], differences: [], missing: [] });
    expect((await addLine(rep, first, {})).status).toBe(201);
    expect((await setStatus(rep, first, 'in_approval')).status).toBe(200);
    expect((await reminderOf(first)).reminder, 'kept for Accounts Receivable while it decides').toEqual(['first_use']);
    await decide(finance, first, 'approve');
    await settledStatus(first, 'to_invoice');

    const second = await newRequest(rep, { crm_sales_order: f.order.id });
    expect(await reminderOf(second)).toEqual({ reminder: [], differences: [], missing: [] });
  });

  it('a changed bank account reads Differs from the Last Invoice, naming it; a typo on the request names that too', async () => {
    const f = await fixture();
    await approveOne(f.order.id);
    expect((await send(rep, 'PATCH', `crm_billing_info/${f.billing!.id}`, { bank_account: '6222-NEW' })).status).toBe(200);
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    expect(await reminderOf(id)).toEqual({ reminder: ['differs_from_last'], differences: ['bank_account'], missing: [] });
    expect((await send(rep, 'PATCH', `crm_invoice_request/${id}`, { tax_id: 'TYPO-123' })).status).toBe(200);
    expect((await reminderOf(id)).differences).toEqual(['tax_id', 'bank_account']);
    // Back to what was last invoiced: nothing to remind.
    expect((await send(rep, 'PATCH', `crm_invoice_request/${id}`, { tax_id: f.billing!.tax_id, bank_account: f.billing!.bank_account })).status).toBe(200);
    expect((await reminderOf(id)).reminder).toEqual([]);
  });

  it('the account\'s billing info changed after the submit: the request says so and keeps its details, to invoicing', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    expect((await addLine(rep, id, {})).status).toBe(201);
    expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
    const draft = await newRequest(rep, { crm_sales_order: f.order.id });
    // Marking the Default changes no detail, and marks nothing.
    expect((await send(rep, 'PATCH', `crm_billing_info/${f.billing!.id}`, { is_default: true })).status).toBe(200);
    expect((await reminderOf(id)).reminder).toEqual(['first_use']);

    expect((await send(rep, 'PATCH', `crm_billing_info/${f.billing!.id}`, { bank_name: 'Another Bank' })).status).toBe(200);
    expect((await reminderOf(id)).reminder).toEqual(['first_use', 'changed_after_submit']);
    expect((await row('crm_invoice_request', id)).bank_name, 'the request\'s details do not follow').toBe(f.billing!.bank_name);
    expect((await reminderOf(draft)).reminder, 'a draft is not submitted').not.toContain('changed_after_submit');

    await decide(finance, id, 'approve');
    await settledStatus(id, 'to_invoice');
    expect((await reminderOf(id)).reminder).toEqual(['first_use', 'changed_after_submit']);
  });

  it('shows on the request\'s page and on Awaiting My Approval and To Invoice', () => {
    const object = verify.metadata.items<Rec>('object').find((o) => o.name === 'crm_invoice_request')!;
    const fields = object.fields as Rec;
    expect(fields.billing_reminder).toMatchObject({ group: 'buyer', readonly: true, multiple: true });
    expect(String(fields.billing_reminder.visibleWhen?.source ?? fields.billing_reminder.visibleWhen)).toContain('billing_reminder');
    for (const gone of ['billing_check', 'billing_snapshot_at']) expect(Object.keys(fields)).not.toContain(gone);
    expect(fields.senior_approver?.hidden).toBe(true);
    const lists = verify.metadata.items<Rec>('view')
      .flatMap((v) => [v.list, ...Object.values((v.listViews ?? {}) as Rec)] as Rec[])
      .filter((v) => v && ['invoice_requests_to_approve', 'invoice_requests_to_invoice'].includes(v.name));
    expect(lists).toHaveLength(2);
    for (const list of lists) expect(JSON.stringify(list.columns)).toContain('billing_reminder');
  });
});

describe('what a submit needs by the invoice type (#3144)', () => {
  const submitWith = async (billing: Rec): Promise<{ id: string; res: { status: number; body: Rec } }> => {
    const f = await fixture({ billing });
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    expect((await addLine(rep, id, {})).status).toBe(201);
    return { id, res: await setStatus(rep, id, 'in_approval') };
  };
  const refusedFields = (body: Rec): string[] => (body.fields ?? []).filter((x: Rec) => x.code === 'required').map((x: Rec) => String(x.field)).sort();

  it('a fully digital special invoice needs the taxpayer ID; without the bank it is submitted, and the reminder names what is missing', async () => {
    const noTax = await submitWith({ tax_id: null });
    expect(noTax.res.status, JSON.stringify(noTax.res.body)).toBe(400);
    expect(refusedFields(noTax.res.body)).toEqual(['tax_id']);

    const noBank = await submitWith({ bank_name: null, bank_account: null, billing_phone: null });
    expect(noBank.res.status, JSON.stringify(noBank.res.body)).toBe(200);
    expect(await reminderOf(noBank.id)).toEqual({
      reminder: ['first_use', 'incomplete'], differences: [], missing: ['billing_phone', 'bank_name', 'bank_account'],
    });
  });

  it('a paper special invoice needs all six: the refusal names each one missing', async () => {
    const noBank = await submitWith({ default_invoice_medium: 'paper', bank_name: null, bank_account: null, billing_address: null, billing_phone: null });
    expect(noBank.res.status, JSON.stringify(noBank.res.body)).toBe(400);
    expect(refusedFields(noBank.res.body)).toEqual(['bank_account', 'bank_name', 'billing_address', 'billing_phone']);
    const noTax = await submitWith({ default_invoice_medium: 'paper', tax_id: null });
    expect(noTax.res.status, JSON.stringify(noTax.res.body)).toBe(400);
    expect(refusedFields(noTax.res.body)).toEqual(['tax_id']);
    const whole = await submitWith({ default_invoice_medium: 'paper' });
    expect(whole.res.status, JSON.stringify(whole.res.body)).toBe(200);
    expect((await reminderOf(whole.id)).missing).toEqual([]);
  });

  it('an ordinary invoice still needs only the buyer\'s name', async () => {
    const ordinary = await submitWith({ default_invoice_type: 'vat_ordinary', default_invoice_medium: 'paper', tax_id: null, bank_name: null, bank_account: null });
    expect(ordinary.res.status, JSON.stringify(ordinary.res.body)).toBe(200);
    expect((await reminderOf(ordinary.id)).missing).toEqual([]);
  });
});

describe('statuses and whose step each is — invoice_request_status_guard, invoice_request_line_lock (#3054)', () => {
  it('submit needs a line; the requester submits and the request is stamped', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const empty = await setStatus(rep, id, 'in_approval');
    expect(empty.status, JSON.stringify(empty.body)).toBe(400);
    expect(JSON.stringify(empty.body)).toContain('Add at least one line before you submit this invoice request.');
    expect((await addLine(rep, id, {})).status).toBe(201);
    const ok = await verify.actions.run('crm_invoice_request', 'submit_invoice_request', { as: rep.token, recordId: id });
    expect(ok, JSON.stringify(ok)).toBeTruthy();
    const r = await row('crm_invoice_request', id);
    expect(r.status).toBe('in_approval');
    expect(r.submitted_at).toBeTruthy();
  });

  it('submit needs the billing details', async () => {
    const f = await fixture({ billing: null });
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    expect((await addLine(rep, id, {})).status).toBe(201);
    const res = await setStatus(rep, id, 'in_approval');
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    const fields = (res.body.fields ?? []).map((x: Rec) => [x.field, x.code]);
    expect(fields).toEqual(expect.arrayContaining([['crm_billing_info', 'required'], ['invoice_title', 'required']]));
  });

  it('in approval the lines are locked; the requester recalls it (Withdrawn), corrects, resubmits', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    const line = await addLine(rep, id, {});
    expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
    const added = await addLine(rep, id, {});
    expect(added.status, JSON.stringify(added.body)).toBe(409);
    expect(added.body.code).toBe('RECORD_LOCKED');
    const removed = await send(rep, 'DELETE', `crm_invoice_request_line/${idOf(line.body)}`);
    expect(removed.status).toBe(409);
    // The approval holds the request: the requester withdraws it with the
    // approval's own Recall (hotcrm#3057), not by writing the status.
    expect((await setStatus(rep, id, 'withdrawn')).status).toBe(409);
    await decide(rep, id, 'recall');
    await settledStatus(id, 'withdrawn');
    expect((await addLine(rep, id, { unit_price: 50 })).status).toBe(201);
    expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
  });

  // hotcrm#3035: 19.1 restores the values from before the submitting save
  // unless the step says not to. A resubmit then went back to Withdrawn or
  // Rejected first, and the flow's own status write was refused.
  it.each([['recall', 'withdrawn', 'reject', 'rejected'], ['reject', 'rejected', 'recall', 'withdrawn']] as const)(
    'after a %s and a resubmit, a second decision still lands', async (first, afterFirst, second, afterSecond) => {
      const f = await fixture();
      const id = await newRequest(rep, { crm_sales_order: f.order.id });
      expect((await addLine(rep, id, {})).status).toBe(201);
      expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
      await decide(first === 'recall' ? rep : finance, id, first);
      await settledStatus(id, afterFirst);
      expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
      await decide(second === 'recall' ? rep : finance, id, second);
      await settledStatus(id, afterSecond);
    },
  );

  it('nobody decides by hand: To Invoice, Rejected and Partly Invoiced are refused to people', async () => {
    const f = await fixture();
    const id = await newRequest(rep, { crm_sales_order: f.order.id });
    expect((await addLine(rep, id, { quantity: 2, unit_price: 565 })).status).toBe(201);
    expect((await setStatus(rep, id, 'in_approval')).status).toBe(200);
    // In approval the record is the approval's (hotcrm#3057): every person's
    // status write is refused, and it decides from the Inbox.
    for (const [who, status] of [[rep, 'to_invoice'], [finance, 'to_invoice'], [rep, 'rejected']] as const) {
      const res = await setStatus(who, id, status);
      expect(res.status, JSON.stringify(res.body)).toBe(409);
      expect(res.body.code).toBe('RECORD_LOCKED');
    }
    expect((await row('crm_invoice_request', id)).status).toBe('in_approval');
    await decide(finance, id, 'approve');
    await settledStatus(id, 'to_invoice');
    // Approved, no person sets Partly Invoiced: the registrations do.
    const partly = await setStatus(finance, id, 'partly_invoiced');
    expect(partly.status).toBe(403);
    expect(partly.body.code).toBe('FORBIDDEN');
  });

  it('cancel: the requester on a draft; only finance on To Invoice, with a reason', async () => {
    const f = await fixture();
    const draft = await newRequest(rep, { crm_sales_order: f.order.id });
    expect((await setStatus(finance, draft, 'cancelled')).status).toBe(403);
    expect((await setStatus(rep, draft, 'cancelled')).status).toBe(200);

    const id = await approvedRequest();
    const byRep = await setStatus(rep, id, 'cancelled');
    expect(byRep.status).toBe(403);
    expect(JSON.stringify(byRep.body)).toContain('cancelled by finance');
    const noReason = await setStatus(finance, id, 'cancelled');
    expect(noReason.status, JSON.stringify(noReason.body)).toBe(400);
    expect((noReason.body.fields ?? []).map((x: Rec) => [x.field, x.code])).toContainEqual(['cancel_reason', 'required']);
    const ok = await setStatus(finance, id, 'cancelled', { cancel_reason: 'Customer changed its mind' });
    expect(ok.status, JSON.stringify(ok.body)).toBe(200);
    expect(await row('crm_invoice_request', id)).toMatchObject({ status: 'cancelled', cancel_reason: 'Customer changed its mind' });
  });

  it('Invoicing Complete is finance\'s, from To Invoice; the lines are fixed after approval', async () => {
    const id = await approvedRequest();
    const lines = await verify.rows('crm_invoice_request_line', { crm_invoice_request: id });
    const edit = await send(rep, 'PATCH', `crm_invoice_request_line/${lines[0]!.id}`, { quantity: 9 });
    expect(edit.status).not.toBe(200);
    expect((await row('crm_invoice_request_line', lines[0]!.id)).quantity).toBe(2);
    expect((await setStatus(rep, id, 'invoiced')).status).toBe(403);
    const ok = await verify.actions.run('crm_invoice_request', 'complete_invoicing', { as: controller.token, recordId: id });
    expect(ok, JSON.stringify(ok)).toBeTruthy();
    const r = await row('crm_invoice_request', id);
    expect(r.status).toBe('invoiced');
    expect(r.invoicing_completed_at).toBeTruthy();
  });
});

describe('who sees and writes requests (#3054, the 权限 table on #3050)', () => {
  it('a rep cannot read another rep\'s account\'s request; finance reads it and creates none', async () => {
    const f = await fixture({ owner: otherRep });
    const id = await newRequest(otherRep, { crm_sales_order: f.order.id });
    expect((await verify.apiAs(rep.token, 'GET', `/data/crm_invoice_request/${id}`)).status).not.toBe(200);
    expect((await verify.apiAs(finance.token, 'GET', `/data/crm_invoice_request/${id}`)).status).toBe(200);
    expect((await verify.apiAs(controller.token, 'GET', `/data/crm_invoice_request/${id}`)).status).toBe(200);
    const byFinance = await send(finance, 'POST', 'crm_invoice_request', { crm_sales_order: f.order.id });
    expect(byFinance.status).toBe(403);
  });

  it('the lists: My Invoice Requests, Awaiting My Approval and To Invoice filter as the card says', () => {
    const views = verify.metadata.items<Rec>('view').filter((v) => v.data?.object === 'crm_invoice_request' || v.object === 'crm_invoice_request');
    const flat = JSON.stringify(views);
    expect(flat).toContain('my_invoice_requests');
    expect(flat).toContain('invoice_requests_to_approve');
    expect(flat).toContain('invoice_requests_to_invoice');
  });

  it('Awaiting My Approval, when empty, says nothing waits for approval here (#3113)', () => {
    const list = verify.metadata.items<Rec>('view')
      .flatMap((v) => Object.values((v.listViews ?? {}) as Rec) as Rec[])
      .find((v) => v.name === 'invoice_requests_to_approve');
    expect(list?.emptyState?.title).toMatch(/nothing waiting for your approval/i);
  });
});
