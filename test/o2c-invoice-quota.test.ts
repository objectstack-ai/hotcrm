// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { committedFile, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * Invoicing 5 (hotcrm#3055, part of #3050), on the booted app: the invoice
 * quota.
 *
 * - **Requested** on the order and the contract: the requests In Approval, To
 *   Invoice or Partly Invoiced, each by its Not Yet Registered amount; the
 *   contract's counts its orders' requests. **Available to Request** =
 *   Uninvoiced − Requested, never below 0.
 * - **Submit** above Available to Request is refused (order level when the
 *   request names an order, contract level when it names only a contract),
 *   naming the available amount, in English and from the module's packs.
 * - **Release**: Rejected, Withdrawn and Cancelled release the hold, and
 *   Invoicing Complete the remainder; a resubmitted request holds again and is
 *   checked again.
 * - **No automatic rejection**: a request In Approval carries Available to
 *   Request and the Quota Check, Over Available once an invoice registered
 *   directly took part of it; it stays In Approval.
 * - **The floors**: confirming an order, or changing a framework agreement's
 *   value, below Invoiced + Requested is refused, the message naming both.
 *
 * Every write a person makes is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let rep: Person;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-quota.test', { name: 'Quota Rep', permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, 'fin@o2c-invoice-quota.test', {
    name: 'Quota Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const num = (v: unknown): number => Number(v ?? 0);
const amt = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc?: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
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
/** As the API serves it: Available to Request on the order and the contract is a formula. */
const served = async (object: string, id: string): Promise<Rec> => {
  const res = await verify.apiAs(admin, 'GET', `/data/${object}/${id}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as Rec).record;
};
const quotaOf = async (object: 'crm_sales_order' | 'crm_contract', id: string): Promise<[number, number, number]> => {
  const r = await served(object, id);
  return [num(r.uninvoiced_amount), num(r.requested_amount), num(r.available_to_request)];
};

/**
 * The rep's account, and an order of `total` on it, Confirmed: a request is
 * submitted only on a confirmed order (hotcrm#3146).
 */
const deal = async (total: number): Promise<{ account: Rec; order: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Quota Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Quota Buyer ${k} Ltd.`, tax_id: `91310000QA${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Quota Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: total,
  }]);
  expect(num((await row('crm_sales_order', order!.id)).total_price), 'fixture: the total is the subtotal').toBe(total);
  return { account: account!, order: order! };
};

/**
 * An Activated framework agreement of `value` on a new account of the rep's,
 * with its Billing Info: a request naming only a contract is submitted only
 * on an active one (hotcrm#3146).
 */
const contractOf = async (value: number, status: 'activated' | 'draft' = 'activated'): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Quota Contract Co ${++k}`, type: 'customer', owner_id: rep.id }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Quota Contract Buyer ${k}`, default_invoice_type: 'vat_ordinary',
    default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Quo', last_name: `Ta ${k}`, email: `quota${k}@o2c-invoice-quota.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [c] = await verify.seed('crm_contract', [{
    name: `Quota contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, contract_form: 'framework', contract_value: value,
    start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, payment_terms: 'net_30',
    status, ...(status === 'activated' ? { signed_copy: await committedFile(verify, rep.id) } : {}), owner_id: rep.id,
  }]);
  return c!;
};

/** A draft request of the rep's with one line of `amount` (rate 13 %). */
const request = async (doc: Rec, amount: number): Promise<string> => {
  const res = await send(rep, 'POST', 'crm_invoice_request', doc);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = idOf(res.body);
  const line = await send(rep, 'POST', 'crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Quota item ${++k}`, quantity: 1, unit_price: amount, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  return id;
};
const setStatus = (who: Person, id: string, status: string, extra: Rec = {}, locale?: string) =>
  send(who, 'PATCH', `crm_invoice_request/${id}`, { status, ...extra }, locale);
const submit = (id: string, locale?: string) => setStatus(rep, id, 'in_approval', {}, locale);
const submitted = async (id: string): Promise<void> => {
  const res = await submit(id);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
/**
 * Decide the request's open approval step as `who` (hotcrm#3057): the rep has
 * no manager, so the one step is Accounts Receivable's, and the requester
 * recalls it. The approval writes the status.
 */
const decide = async (who: Person, id: string, action: 'approve' | 'reject' | 'recall', status: string): Promise<void> => {
  const open = await vi.waitFor(async () => {
    const [r] = await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id, status: 'pending' });
    expect(r, `an open approval step on ${id}`).toBeTruthy();
    return r!;
  }, { timeout: 15_000, interval: 100 });
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await settle(async () => expect((await row('crm_invoice_request', id)).status).toBe(status));
};

const ORDER_OVER = (amount: number, available: number): string =>
  `This request's Total (Tax Incl.) (${amt(amount)}) is above what is available to request on its order (${amt(available)}: the order's Uninvoiced less what its other invoice requests hold). Lower its lines to at most that.`;
const CONTRACT_OVER = (amount: number, available: number): string =>
  `This request's Total (Tax Incl.) (${amt(amount)}) is above what is available to request on its contract (${amt(available)}: the contract's Uninvoiced less what its other invoice requests hold). Lower its lines to at most that.`;
/** The ADR-0112 envelope and the refusal's own sentence. */
const refused = (res: { status: number; body: Rec }, message: string): void => {
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.code).toBe('VALIDATION_FAILED');
  expect(JSON.stringify(res.body)).toContain(message);
};

describe('Requested and Available to Request on the order; the submit check — invoice_request_quota (#3055)', () => {
  it('a submit holds its amount; one above Available to Request is refused, naming it; at most it passes', async () => {
    const { order } = await deal(10_000);
    expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 0, 10_000]);

    const a = await request({ crm_sales_order: order.id }, 6_000);
    // A draft holds nothing.
    expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 0, 10_000]);
    await submitted(a);
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 6_000, 4_000]));
    expect(await row('crm_invoice_request', a)).toMatchObject({ status: 'in_approval', available_to_request: 10_000, quota_check: 'within' });

    const b = await request({ crm_sales_order: order.id }, 5_000);
    refused(await submit(b), ORDER_OVER(5_000, 4_000));
    // From the module's own packs.
    refused(await submit(b, 'zh-CN'), '本申请的价税合计（5,000.00）超过了所属订单的可申请额（4,000.00，');
    refused(await submit(b, 'ja-JP'), 'この依頼の税込合計（5,000.00）が、受注の依頼可能額（4,000.00：');
    refused(await submit(b, 'es-ES'), 'El Total (IVA incl.) de esta solicitud (5,000.00) supera lo disponible para solicitar en su pedido (4,000.00:');
    expect((await row('crm_invoice_request', b)).status).toBe('draft');

    // Exactly what is available passes, and nothing is left.
    const c = await request({ crm_sales_order: order.id }, 4_000);
    await submitted(c);
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 10_000, 0]));
  });

  it('an invoice issued on the order lowers Uninvoiced, and so Available to Request', async () => {
    const { order } = await deal(10_000);
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-QUOTA-${++k}`, crm_sales_order: order.id, issue_date: '2026-12-01', amount: 7_000,
    }, { as: admin });
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([3_000, 0, 3_000]));
    const a = await request({ crm_sales_order: order.id }, 3_500);
    refused(await submit(a), ORDER_OVER(3_500, 3_000));
  });
});

describe('release and re-hold — invoice_request_quota, invoice_request_quota_refresh (#3055)', () => {
  it('Withdrawn and Rejected release; a resubmit holds again and is checked again', async () => {
    const { order } = await deal(10_000);
    const a = await request({ crm_sales_order: order.id }, 6_000);
    await submitted(a);
    await decide(rep, a, 'recall', 'withdrawn');
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 0, 10_000]));

    // While A is out, B takes 5 000.
    const b = await request({ crm_sales_order: order.id }, 5_000);
    await submitted(b);
    // A again: 6 000 > 5 000 left — refused.
    refused(await submit(a), ORDER_OVER(6_000, 5_000));

    // B is rejected (the approval's write, #3057): released, and A fits again.
    await decide(finance, b, 'reject', 'rejected');
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 0, 10_000]));
    await submitted(a);
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 6_000, 4_000]));
  });

  it('Cancelled releases; Invoicing Complete releases the remainder; approval keeps the hold', async () => {
    const { order } = await deal(10_000);
    const a = await request({ crm_sales_order: order.id }, 3_000);
    const b = await request({ crm_sales_order: order.id }, 2_000);
    await submitted(a);
    await submitted(b);
    // Approved: To Invoice still holds.
    await decide(finance, a, 'approve', 'to_invoice');
    await decide(finance, b, 'approve', 'to_invoice');
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 5_000, 5_000]));
    // Finance cancels A, with a reason.
    const cancelled = await setStatus(finance, a, 'cancelled', { cancel_reason: 'Customer withdrew the order' });
    expect(cancelled.status, JSON.stringify(cancelled.body)).toBe(200);
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 2_000, 8_000]));
    // Finance completes B: nothing was registered, so all of it is released.
    const done = await verify.actions.run('crm_invoice_request', 'complete_invoicing', { as: finance.token, recordId: b });
    expect(done, JSON.stringify(done)).toBeTruthy();
    expect((await row('crm_invoice_request', b)).status).toBe('invoiced');
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([10_000, 0, 10_000]));
  });
});

describe('the contract level (#3055)', () => {
  it('a request naming only the contract is judged against the contract', async () => {
    const c = await contractOf(5_000);
    expect(await quotaOf('crm_contract', c.id)).toEqual([5_000, 0, 5_000]);
    const a = await request({ crm_contract: c.id }, 6_000);
    refused(await submit(a), CONTRACT_OVER(6_000, 5_000));
    refused(await submit(a, 'zh-CN'), '本申请的价税合计（6,000.00）超过了所属合同的可申请额（5,000.00，');
    const b = await request({ crm_contract: c.id }, 5_000);
    await submitted(b);
    await settle(async () => expect(await quotaOf('crm_contract', c.id)).toEqual([5_000, 5_000, 0]));
  });

  it("a request on an order under the contract counts in the contract's Requested too", async () => {
    const c = await contractOf(50_000);
    const [order] = await verify.seed('crm_sales_order', [{
      name: `Quota contract order ${k}`, crm_account: c.crm_account, crm_contract: c.id, status: 'confirmed', owner_id: rep.id, subtotal: 8_000,
    }]);
    const a = await request({ crm_sales_order: order!.id }, 3_000);
    expect((await row('crm_invoice_request', a)).crm_contract).toBe(c.id);
    await submitted(a);
    await settle(async () => {
      expect(await quotaOf('crm_sales_order', order!.id)).toEqual([8_000, 3_000, 5_000]);
      expect((await quotaOf('crm_contract', c.id))[1]).toBe(3_000);
    });
  });
});

describe('no automatic rejection: the Quota Check while In Approval — invoice_quota_refresh, invoice_request_quota_refresh (#3055)', () => {
  it('an invoice registered directly marks a request in approval Over Available; it stays In Approval', async () => {
    const { order } = await deal(10_000);
    const a = await request({ crm_sales_order: order.id }, 6_000);
    await submitted(a);
    expect(await row('crm_invoice_request', a)).toMatchObject({ available_to_request: 10_000, quota_check: 'within' });
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-QUOTA-${++k}`, crm_sales_order: order.id, issue_date: '2026-12-01', amount: 5_000,
    }, { as: admin });
    await settle(async () => expect(await row('crm_invoice_request', a)).toMatchObject({
      status: 'in_approval', available_to_request: 5_000, quota_check: 'over',
    }));
    // Available to Request on the order never reads below 0.
    await settle(async () => expect(await quotaOf('crm_sales_order', order.id)).toEqual([5_000, 6_000, 0]));
  });

  it('another request released refreshes the figure on the one still in approval', async () => {
    const { order } = await deal(10_000);
    const a = await request({ crm_sales_order: order.id }, 4_000);
    const b = await request({ crm_sales_order: order.id }, 5_000);
    await submitted(a);
    await submitted(b);
    expect(await row('crm_invoice_request', b)).toMatchObject({ available_to_request: 6_000, quota_check: 'within' });
    await decide(rep, a, 'recall', 'withdrawn');
    await settle(async () => expect(await row('crm_invoice_request', b)).toMatchObject({ available_to_request: 10_000, quota_check: 'within' }));
  });
});

describe('the floors: Invoiced + Requested (#3055, extending #3053)', () => {
  const amtMsg = (total: number, invoiced: number, requested: number): string =>
    `This order's Total Price (${amt(total)}) is below what was already invoiced (${amt(invoiced)}) plus what its invoice requests in flight hold (${amt(requested)}). Cancel or correct the invoices or the requests first, or set a total of at least the two together, then confirm.`;

  it('confirming an order below Invoiced + Requested is refused, naming both; at the sum it confirms', async () => {
    const { order } = await deal(10_000);
    // Approved at 10,000 before (hotcrm#3090), so a total not above it confirms without approval.
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, approved_amount: 10_000 });
    const a = await request({ crm_sales_order: order.id }, 6_000);
    await submitted(a);
    // Back to Draft after the submit (the request stays In Approval, hotcrm#3146), so its amount is open again.
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, status: 'draft' });
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-QUOTA-${++k}`, crm_sales_order: order.id, issue_date: '2026-12-01', amount: 3_000,
    }, { as: admin });
    await settle(async () => expect((await quotaOf('crm_sales_order', order.id)).slice(0, 2)).toEqual([7_000, 6_000]));
    const lowered = await verify.apiAs(admin, 'PATCH', `/data/crm_sales_order/${order.id}`, { subtotal: 8_000 });
    expect(lowered.status).toBe(200);
    const res = await verify.apiAs(admin, 'PATCH', `/data/crm_sales_order/${order.id}`, { status: 'confirmed' });
    const body = (await res.json()) as Rec;
    expect(res.status, JSON.stringify(body)).toBe(400);
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(((body.fields ?? []) as Rec[]).map((f) => [f.field, f.code, f.message])).toContainEqual(
      ['total_price', 'rule_violation', amtMsg(8_000, 3_000, 6_000)],
    );
    expect((await row('crm_sales_order', order.id)).status).toBe('draft');
    // Requested alone is a floor: with nothing invoiced, 9 000 confirms (3 000 + 6 000).
    expect((await verify.apiAs(admin, 'PATCH', `/data/crm_sales_order/${order.id}`, { subtotal: 9_000 })).status).toBe(200);
    const ok = await verify.apiAs(admin, 'PATCH', `/data/crm_sales_order/${order.id}`, { status: 'confirmed' });
    expect(ok.status, await ok.text()).toBe(200);
  });

  it("a framework agreement's value below Invoiced + Requested is refused, naming both", async () => {
    // A Draft agreement (an Activated one's value changes only through Change), so the
    // request in flight is on a confirmed order under it (hotcrm#3146: a request naming
    // only a contract is submitted only once it is active).
    const c: Rec | undefined = await contractOf(12_000, 'draft');
    const [order] = await verify.seed('crm_sales_order', [{
      name: `Quota floor order ${k}`, crm_account: c!.crm_account, crm_contract: c!.id, status: 'confirmed', owner_id: rep.id, subtotal: 8_000,
    }]);
    const a = await request({ crm_sales_order: order!.id }, 7_000);
    await submitted(a);
    await settle(async () => expect((await quotaOf('crm_contract', c!.id))[1]).toBe(7_000));
    const res = await verify.apiAs(admin, 'PATCH', `/data/crm_contract/${c!.id}`, { contract_value: 6_000 });
    const body = (await res.json()) as Rec;
    expect(res.status, JSON.stringify(body)).toBe(400);
    expect(((body.fields ?? []) as Rec[]).map((f) => [f.field, f.code, f.message])).toContainEqual([
      'contract_value', 'rule_violation',
      `A framework agreement's Contract Value cannot go below what was already invoiced under it (${amt(0)}) plus what its invoice requests in flight hold (${amt(7_000)}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together.`,
    ]);
    expect(num((await row('crm_contract', c!.id)).contract_value)).toBe(12_000);
  });
});
