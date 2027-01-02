// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICE_KIND, voidOn } from './helpers/invoice-kind';
import { InvoiceRequestRedReversalFlow } from '../src/o2c/flows/invoice-request-red-reversal.flow';

/**
 * Invoicing 8 (hotcrm#3059, part of #3050, section 「子单 8」), on the booted
 * app: whole-invoice red reversal.
 *
 * - **Request Red Reversal** on an Issued invoice makes a red reversal
 *   request, born In Approval; the invoice is **Red Reversal In Progress**
 *   and still counts as invoiced (maintainer, 2026-12-23), and takes no
 *   second request. Only an Issued invoice takes one; the account-approval
 *   gate does not apply.
 * - **The same approval** as an invoice request: the direct manager, then
 *   Accounts Receivable (two levels since hotcrm#3144), straight to Accounts
 *   Receivable with no manager. Rejected or
 *   withdrawn, the invoice is Issued again.
 * - **Register Red Reversal** (finance; the request approved) records the red
 *   invoice and its confirmation form; the invoice is **Red Reversed**, no
 *   longer invoiced, the order's Uninvoiced is restored and a new invoice
 *   request fits it. The confirmation must be Not Needed or Confirmed.
 * - **Nobody sets the two statuses by hand**, and an invoice In Progress is
 *   not voided; its number stays live until it is Red Reversed.
 *
 * Runs the hooks `invoice_red_reversal_guard` (the two statuses),
 * `invoice_reversal_open` (the request's stamps and its refusals) and
 * `invoice_reversal_invoice_sync` (the invoice following its request), and
 * the flows `invoice_request_red_reversal` (the button) and
 * `invoice_reversal_approval` (the two levels).
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  finance = await signUpPerson(verify, 'ar@o2c-red-reversal.test', {
    name: 'AR Accountant', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const num = (v: unknown): number => Number(v ?? 0);
const ref = (v: unknown): string => (v && typeof v === 'object' ? String((v as Rec).id ?? '') : String(v ?? ''));
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person | string, method: 'POST' | 'PATCH' | 'DELETE', path: string, doc?: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
  const token = typeof who === 'string' ? who : who.token;
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
      ...(locale ? { 'accept-language': locale } : {}),
    },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const served = async (object: string, id: string): Promise<Rec> => {
  const res = await verify.apiAs(admin, 'GET', `/data/${object}/${id}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as Rec).record;
};
/** The run's answer inside the action door's envelope. */
const runOf = (body: Rec): Rec => body.data?.result ?? body.result ?? body.data ?? body;
const refusalOf = (node: string): string =>
  (InvoiceRequestRedReversalFlow.nodes as Rec[]).find((n) => n.id === node)!.config.message;

const person = (name: string, extra: { positions?: string[]; permissionSets?: string[] } = {}): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@o2c-red-reversal.test`, {
    name, positions: extra.positions ?? ['crm_sales_rep'], permissionSets: extra.permissionSets ?? ['sales_rep'],
  });
const reportsTo = (who: Person, manager: Person | null): Promise<Rec> =>
  systemUpdate(verify, 'sys_user', { id: who.id, manager_id: manager ? manager.id : null });

const pending = async (object: string, id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).find((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
const step = (object: string, id: string): Promise<{ slate: string[]; id: string }> =>
  settle(async () => {
    const open = await pending(object, id);
    expect(open, `an open approval step on ${id}`).toBeTruthy();
    return { slate: slate(open!), id: String(open!.id) };
  });
const decide = async (who: Person | string, object: string, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await step(object, id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(object, id))?.id).not.toBe(open.id));
};

/**
 * An order of `total` on a new account of `rep`'s, and one e-invoice of
 * `amount` registered on it through an approved invoice request.
 */
const issued = async (rep: Person, amount = 1_130, total = 10_000): Promise<{ account: Rec; order: Rec; request: string; invoice: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Red Reversal Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Red Reversal Buyer ${k} Ltd.`, tax_id: `91310000RR${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Red Reversal Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: total,
  }]);
  const created = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const request = String(created.body.record?.id ?? created.body.id);
  const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: request, item_name: `Item ${k}`, quantity: 1, unit_price: amount, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(rep, 'PATCH', `data/crm_invoice_request/${request}`, { status: 'in_approval' })).status).toBe(200);
  // A rep with no manager: finance decides alone.
  if (!(await row('sys_user', rep.id)).manager_id) {
    await decide(finance, 'crm_invoice_request', request, 'approve');
  }
  await settle(async () => expect((await row('crm_invoice_request', request)).status).toBe('to_invoice'));
  const reg = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
    recordId: request,
    params: { invoice_number: `RR-INV-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
  });
  expect(reg.status, JSON.stringify(reg.body)).toBe(200);
  const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: request });
  await settle(async () => expect(num((await served('crm_sales_order', order!.id)).invoiced_amount)).toBe(amount));
  return { account: account!, order: order!, request, invoice: invoice! };
};

const requestReversal = (who: Person | string, invoiceId: string, params: Rec = { reason: 'wrong_invoice', description: 'The title was wrong.' }, locale?: string) =>
  send(who, 'POST', 'actions/crm_invoice/request_red_reversal', { recordId: invoiceId, params }, locale);
const reversalsOf = (invoiceId: string): Promise<Rec[]> => verify.rows('crm_invoice_reversal', { crm_invoice: invoiceId });
const registerReversal = (who: Person | string, invoiceId: string, params: Rec = {}, locale?: string) =>
  send(who, 'POST', 'actions/crm_invoice/register_red_reversal', {
    recordId: invoiceId,
    params: {
      red_invoice_number: `RED-${++k}`, red_issue_date: '2026-12-22', red_confirmation_number: `CF-${k}`,
      red_initiator: 'seller', red_confirmation_started_at: '2026-12-21T09:00:00.000Z', red_confirmation_status: 'not_needed',
      ...params,
    },
  }, locale);
const statusOf = async (invoiceId: string): Promise<string> => String((await row('crm_invoice', invoiceId)).status);

describe('Request Red Reversal → approval → Register Red Reversal — invoice_request_red_reversal, invoice_reversal_open, invoice_reversal_invoice_sync (#3059)', () => {
  let rep: Person;
  let f: Awaited<ReturnType<typeof issued>>;
  let reversal: Rec;

  beforeAll(async () => {
    rep = await person('Reversing Rep');
    f = await issued(rep);
  }, 120_000);

  it('a request on an issued invoice is born In Approval, stamped from the invoice; the invoice is In Progress and still counts as invoiced', async () => {
    const res = await requestReversal(rep, f.invoice.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const made = await reversalsOf(f.invoice.id);
    expect(made).toHaveLength(1);
    reversal = made[0]!;
    expect(runOf(res.body).output?.reversalNumber).toBe(reversal.reversal_number);
    expect({
      status: reversal.status, reason: reversal.reason, requestedBy: ref(reversal.requested_by),
      account: ref(reversal.crm_account), amount: num(reversal.amount), submitted: Boolean(reversal.submitted_at),
    }).toEqual({ status: 'in_approval', reason: 'wrong_invoice', requestedBy: rep.id, account: f.account.id, amount: 1_130, submitted: true });
    await settle(async () => expect(await statusOf(f.invoice.id)).toBe('red_reversal_in_progress'));
    // 「红冲中」仍计入已开票 (maintainer, 2026-12-23).
    await settle(async () => expect(await served('crm_sales_order', f.order.id)).toMatchObject({ invoiced_amount: 1_130, uninvoiced_amount: 8_870 }));
    expect(num((await served('crm_account', f.account.id)).invoiced_amount)).toBe(1_130);
  });

  it('takes no second request while one is in progress — at the button and at REST, in the caller\'s language', async () => {
    const again = await requestReversal(rep, f.invoice.id);
    expect({ status: runOf(again.body).status, message: runOf(again.body).refusalMessage })
      .toEqual({ status: 'refused', message: refusalOf('refuse_in_progress') });
    const direct = await send(rep, 'POST', 'data/crm_invoice_reversal', { crm_invoice: f.invoice.id, reason: 'goods_returned' });
    expect(direct.status, JSON.stringify(direct.body)).toBe(400);
    expect(direct.body.code ?? direct.body.error?.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(direct.body)).toContain('A red reversal of this invoice is already in progress.');
    const zh = await send(rep, 'POST', 'data/crm_invoice_reversal', { crm_invoice: f.invoice.id, reason: 'goods_returned' }, 'zh-CN');
    expect(JSON.stringify(zh.body)).toContain('这张发票已在红冲中');
    expect(await reversalsOf(f.invoice.id)).toHaveLength(1);
  });

  it('nobody moves the invoice by hand while it is in progress: no void, no status set back (invoice_red_reversal_guard)', async () => {
    const back = await send(finance, 'PATCH', `data/crm_invoice/${f.invoice.id}`, { status: 'issued' });
    expect(back.status, JSON.stringify(back.body)).toBe(403);
    expect(JSON.stringify(back.body)).toContain('A red reversal of this invoice is in progress.');
    const reversed = await send(finance, 'PATCH', `data/crm_invoice/${f.invoice.id}`, { status: 'red_reversed' });
    expect(reversed.status).toBe(403);
    expect(await statusOf(f.invoice.id)).toBe('red_reversal_in_progress');
  });

  it('its number stays live: a second invoice with it on the account is refused while it is in progress', async () => {
    const twin = await send(finance, 'POST', 'data/crm_invoice', {
      ...INVOICE_KIND, invoice_number: f.invoice.invoice_number, crm_account: f.account.id, issue_date: '2026-12-21', amount: 10,
    });
    expect(twin.status, JSON.stringify(twin.body)).toBe(409);
  });

  it('finance approves (the rep has no manager); registering before approval, or by a rep, is refused', async () => {
    const early = await registerReversal(finance, f.invoice.id);
    expect(early.status, JSON.stringify(early.body)).toBe(400);
    expect(JSON.stringify(early.body)).toContain('The red reversal request of this invoice is not approved yet.');
    expect((await step('crm_invoice_reversal', reversal.id)).slate).toEqual([finance.id]);
    await decide(finance, 'crm_invoice_reversal', reversal.id, 'approve');
    await settle(async () => expect((await row('crm_invoice_reversal', reversal.id)).status).toBe('approved'));
    expect(await statusOf(f.invoice.id), 'approved: still in progress until registered').toBe('red_reversal_in_progress');
    const byRep = await registerReversal(rep, f.invoice.id);
    expect(byRep.status).toBe(403);
  });

  it('a confirmation form still awaiting the other party, or expired, registers nothing', async () => {
    for (const status of ['awaiting', 'expired']) {
      const res = await registerReversal(finance, f.invoice.id, { red_confirmation_status: status });
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(JSON.stringify(res.body)).toContain('A red invoice is issued only once the confirmation form needs no confirmation or is confirmed.');
    }
    expect(await statusOf(f.invoice.id)).toBe('red_reversal_in_progress');
    expect((await row('crm_invoice_reversal', reversal.id)).status).toBe('approved');
  });

  it('registered: the invoice is Red Reversed with the red invoice on it, its request Registered, and the order\'s Uninvoiced restored', async () => {
    const res = await registerReversal(finance, f.invoice.id, { red_invoice_number: 'RED-0001', red_confirmation_status: 'confirmed', red_initiator: 'buyer' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await row('crm_invoice', f.invoice.id)).toMatchObject({
      status: 'red_reversed', red_invoice_number: 'RED-0001', red_initiator: 'buyer', red_confirmation_status: 'confirmed',
    });
    expect(String((await row('crm_invoice', f.invoice.id)).red_issue_date).slice(0, 10)).toBe('2026-12-22');
    const done = await row('crm_invoice_reversal', reversal.id);
    expect({ status: done.status, registered: Boolean(done.registered_at) }).toEqual({ status: 'registered', registered: true });
    await settle(async () => expect(await served('crm_sales_order', f.order.id)).toMatchObject({ invoiced_amount: 0, uninvoiced_amount: 10_000 }));
    expect(num((await served('crm_account', f.account.id)).invoiced_amount)).toBe(0);
  });

  it('the old invoice request stays Invoiced and holds nothing, so a new request for the restored amount fits', async () => {
    expect(await row('crm_invoice_request', f.request)).toMatchObject({ status: 'invoiced', registered_amount: 1_130, unregistered_amount: 0 });
    expect(num((await served('crm_sales_order', f.order.id)).requested_amount)).toBe(0);
    const again = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: f.order.id });
    expect(again.status).toBe(201);
    const id = String(again.body.record?.id ?? again.body.id);
    expect((await send(rep, 'POST', 'data/crm_invoice_request_line', {
      crm_invoice_request: id, item_name: 'Reissue', quantity: 1, unit_price: 10_000, tax_rate: 13,
    })).status).toBe(201);
    const sub = await send(rep, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' });
    expect(sub.status, JSON.stringify(sub.body)).toBe(200);
    expect((await row('crm_invoice_request', id)).quota_check).toBe('within');
  });

  it('red reversed is final: no new request, no status change; its number may be issued again', async () => {
    const res = await requestReversal(rep, f.invoice.id);
    expect({ status: runOf(res.body).status, message: runOf(res.body).refusalMessage })
      .toEqual({ status: 'refused', message: refusalOf('refuse_not_issued') });
    const direct = await send(rep, 'POST', 'data/crm_invoice_reversal', { crm_invoice: f.invoice.id, reason: 'wrong_invoice' });
    expect(direct.status).toBe(400);
    expect(JSON.stringify(direct.body)).toContain('This invoice is already red-reversed.');
    const back = await send(finance, 'PATCH', `data/crm_invoice/${f.invoice.id}`, { status: 'issued' });
    expect(back.status).toBe(403);
    expect(JSON.stringify(back.body)).toContain('This invoice is red-reversed.');
    const reuse = await send(finance, 'POST', 'data/crm_invoice', {
      ...INVOICE_KIND, invoice_number: f.invoice.invoice_number, crm_account: f.account.id, issue_date: '2026-12-23', amount: 10,
    });
    expect(reuse.status, JSON.stringify(reuse.body)).toBe(201);
  });
});

describe('the same two levels as an invoice request — invoice_reversal_approval (#3059, #3144)', () => {
  it('the direct manager, then Accounts Receivable; Approver names who decides now', async () => {
    const senior = await person('Reversal Senior', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const manager = await person('Reversal Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Two Level Reversal Rep');
    const f = await issued(rep);
    await reportsTo(rep, manager);
    // The manager's own manager no longer decides (#3144).
    await reportsTo(manager, senior);
    expect((await requestReversal(rep, f.invoice.id, { reason: 'goods_returned' })).status).toBe(200);
    const [r] = await reversalsOf(f.invoice.id);
    expect((await step('crm_invoice_reversal', r!.id)).slate).toEqual([manager.id]);
    const stored = await row('crm_invoice_reversal', r!.id);
    expect(stored).toMatchObject({ approver: manager.id });
    expect(stored.senior_approver ?? null).toBeNull();
    await decide(manager, 'crm_invoice_reversal', r!.id, 'approve');
    expect((await step('crm_invoice_reversal', r!.id)).slate, 'straight to Accounts Receivable').toEqual([finance.id]);
    expect((await row('crm_invoice_reversal', r!.id)).approver ?? null).toBeNull();
    await decide(finance, 'crm_invoice_reversal', r!.id, 'approve');
    await settle(async () => expect((await row('crm_invoice_reversal', r!.id)).status).toBe('approved'));
  });

  it('rejected, or recalled by the requester: the invoice is Issued again and takes a new request', async () => {
    const manager = await person('Rejecting Reversal Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Rejected Reversal Rep');
    const f = await issued(rep);
    await reportsTo(rep, manager);

    expect((await requestReversal(rep, f.invoice.id)).status).toBe(200);
    const [a] = await reversalsOf(f.invoice.id);
    await decide(manager, 'crm_invoice_reversal', a!.id, 'reject');
    await settle(async () => expect((await row('crm_invoice_reversal', a!.id)).status).toBe('rejected'));
    await settle(async () => expect(await statusOf(f.invoice.id)).toBe('issued'));

    expect((await requestReversal(rep, f.invoice.id, { reason: 'sales_allowance' })).status).toBe(200);
    const b = (await reversalsOf(f.invoice.id)).find((r) => r.id !== a!.id)!;
    await settle(async () => expect(await statusOf(f.invoice.id)).toBe('red_reversal_in_progress'));
    await decide(rep, 'crm_invoice_reversal', b.id, 'recall');
    await settle(async () => expect((await row('crm_invoice_reversal', b.id)).status).toBe('withdrawn'));
    await settle(async () => expect(await statusOf(f.invoice.id)).toBe('issued'));
    // Withdrawn stays on record: a new request is made, not this one resubmitted.
    expect((await send(admin, 'PATCH', `data/crm_invoice_reversal/${b.id}`, { status: 'in_approval' })).status).toBe(400);
    expect(await reversalsOf(f.invoice.id)).toHaveLength(2);
  });
});

describe('who may ask, and on what (#3059)', () => {
  it('finance may request one too; another rep\'s invoice is out of a rep\'s reach', async () => {
    const owner = await person('Owning Rep');
    const stranger = await person('Other Rep');
    const f = await issued(owner);
    const outside = await requestReversal(stranger, f.invoice.id);
    // The action door answers an invoice the person cannot read as not found, before the run.
    expect(outside.status, JSON.stringify(outside.body)).toBe(404);
    expect(await reversalsOf(f.invoice.id)).toHaveLength(0);
    const byFinance = await requestReversal(finance, f.invoice.id, { reason: 'service_stopped' });
    expect(byFinance.status, JSON.stringify(byFinance.body)).toBe(200);
    expect(ref((await reversalsOf(f.invoice.id))[0]!.requested_by)).toBe(finance.id);
  });

  it('is not held by the account-approval gate', async () => {
    const rep = await person('Gated Account Rep');
    const f = await issued(rep);
    await systemUpdate(verify, 'crm_account', { id: f.account.id, approval_status: 'pending' });
    const res = await requestReversal(rep, f.invoice.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await reversalsOf(f.invoice.id)).toHaveLength(1);
  });

  it('a cancelled invoice takes none', async () => {
    const rep = await person('Voiding Rep');
    const [account] = await verify.seed('crm_account', [{ name: `Void Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id }]);
    const [invoice] = await verify.seed('crm_invoice', [{
      ...INVOICE_KIND, invoice_number: `VOID-RR-${k}`, crm_account: account!.id, issue_date: '2026-12-20', amount: 100, status: 'cancelled', ...voidOn('2026-12-20'),
    }]);
    const res = await requestReversal(rep, invoice!.id);
    expect({ status: runOf(res.body).status, message: runOf(res.body).refusalMessage })
      .toEqual({ status: 'refused', message: refusalOf('refuse_not_issued') });
    const direct = await send(rep, 'POST', 'data/crm_invoice_reversal', { crm_invoice: invoice!.id, reason: 'wrong_invoice' });
    expect(direct.status).toBe(400);
    expect(JSON.stringify(direct.body)).toContain('Only an issued invoice can be red-reversed.');
  });

  it('an invoice entered already Red Reversed is accepted, with its red invoice; one entered In Progress is not', async () => {
    const [account] = await verify.seed('crm_account', [{ name: `Imported Account ${++k}`, type: 'customer', industry: 'technology' }]);
    const base = { ...INVOICE_KIND, crm_account: account!.id, issue_date: '2026-11-02', amount: 500 };
    const reversed = await send(finance, 'POST', 'data/crm_invoice', {
      ...base, invoice_number: `HIST-${k}`, status: 'red_reversed',
      red_invoice_number: `HIST-RED-${k}`, red_issue_date: '2026-11-20', red_confirmation_number: `HIST-CF-${k}`,
      red_initiator: 'seller', red_confirmation_status: 'not_needed',
    });
    expect(reversed.status, JSON.stringify(reversed.body)).toBe(201);
    const missing = await send(finance, 'POST', 'data/crm_invoice', { ...base, invoice_number: `HIST-${++k}`, status: 'red_reversed' });
    expect(missing.status, 'the red invoice is required on a Red Reversed one').toBe(400);
    const inProgress = await send(finance, 'POST', 'data/crm_invoice', { ...base, invoice_number: `HIST-${++k}`, status: 'red_reversal_in_progress' });
    expect(inProgress.status).toBe(403);
  });
});
