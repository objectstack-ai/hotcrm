// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * Invoicing 7 (hotcrm#3057, part of #3050), on the booted app.
 *
 * **Approval** (`invoice_request_approval`): two levels since hotcrm#3144 —
 * the requester's direct manager, then Accounts Receivable. With no manager,
 * or a manager who is the requester, Accounts Receivable decides alone. A
 * request from before the upgrade, stamped with its senior manager, finishes
 * the three levels it was submitted into. A rejection writes Rejected, the
 * requester's recall Withdrawn.
 *
 * **Register Invoice** (`register_invoice`): finance records the issued
 * invoice against a request To Invoice or Partly Invoiced; its lines per tax
 * rate come from the request, and the invoice's Amount and Tax are their sums.
 * One invoice is at most the request's Not Yet Registered amount; the
 * request's Registered, Not Yet Registered and status follow, and the
 * invoice counts in the order's, the contract's and the account's Invoiced.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let adminId: string;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  adminId = String((await verify.contextFor(admin)).userId);
  finance = await signUpPerson(verify, 'ar@o2c-invoice-approval.test', {
    name: 'AR Accountant', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const num = (v: unknown): number => Number(v ?? 0);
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

const person = (name: string, extra: { positions?: string[]; permissionSets?: string[] } = {}): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@o2c-invoice-approval.test`, {
    name, positions: extra.positions ?? ['crm_sales_rep'], permissionSets: extra.permissionSets ?? ['sales_rep'],
  });
const reportsTo = (who: Person, manager: Person | null): Promise<Rec> =>
  systemUpdate(verify, 'sys_user', { id: who.id, manager_id: manager ? manager.id : null });

/** An order of `total` on a new account of `rep`'s, with its Default Billing Info. */
const deal = async (rep: Person, total: number): Promise<{ account: Rec; order: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Approval Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Approval Buyer ${k} Ltd.`, tax_id: `91310000AP${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Approval Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: total,
  }]);
  return { account: account!, order: order! };
};

/** A submitted request of `rep`'s on `order`, one line per `[amount, rate]`. */
const submitted = async (rep: Person, orderId: string, lines: Array<[number, number]>): Promise<string> => {
  const res = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: orderId });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  for (const [amount, rate] of lines) {
    const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
      crm_invoice_request: id, item_name: `Item ${++k}`, quantity: 1, unit_price: amount, tax_rate: rate,
    });
    expect(line.status, JSON.stringify(line.body)).toBe(201);
  }
  const sub = await send(rep, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' });
  expect(sub.status, JSON.stringify(sub.body)).toBe(200);
  return id;
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id })).find((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
/** The open step on the request, once it has opened: its node and who may decide it. */
const step = (id: string): Promise<{ node: string; slate: string[]; id: string }> =>
  settle(async () => {
    const open = await pending(id);
    expect(open, `an open approval step on ${id}`).toBeTruthy();
    return { node: String(open!.step_name ?? open!.node_id ?? ''), slate: slate(open!), id: String(open!.id) };
  });
const decide = async (who: Person | string, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await step(id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};
const statusOf = async (id: string): Promise<string> => String((await row('crm_invoice_request', id)).status);

describe('two levels: the direct manager, then Accounts Receivable — invoice_request_approval (#3144)', () => {
  it('the manager, then straight to Accounts Receivable, then To Invoice; Approver names who decides now', async () => {
    const senior = await person('Senior Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const manager = await person('Sales Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Two Level Rep');
    await reportsTo(rep, manager);
    // The manager's own manager no longer decides (#3144).
    await reportsTo(manager, senior);
    const { order } = await deal(rep, 10_000);
    const id = await submitted(rep, order.id, [[1_000, 13]]);

    expect((await step(id)).slate, 'level 1: the requester\'s direct manager').toEqual([manager.id]);
    const stored = await row('crm_invoice_request', id);
    expect(stored).toMatchObject({ status: 'in_approval', approver: manager.id });
    expect(stored.senior_approver ?? null, 'no second manager is stamped').toBeNull();
    // Locked: the requester cannot change the status under the approval.
    expect((await send(rep, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'withdrawn' })).status).toBe(409);

    await decide(manager, id, 'approve');
    const level2 = await step(id);
    expect(level2.slate, 'level 2: Accounts Receivable, not the manager\'s manager').toEqual([finance.id]);
    expect(level2.node).not.toBe('senior_review');
    expect((await row('crm_invoice_request', id)).approver ?? null, 'a position decides: no Approver').toBeNull();
    expect(await statusOf(id)).toBe('in_approval');

    await decide(finance, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('to_invoice'));
  });

  it('a manager whose own manager is the requester: still the manager, then Accounts Receivable', async () => {
    const manager = await person('Loop Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Loop Rep');
    await reportsTo(rep, manager);
    await reportsTo(manager, rep);
    const { order } = await deal(rep, 5_000);
    const id = await submitted(rep, order.id, [[500, 6]]);
    expect((await step(id)).slate).toEqual([manager.id]);
    await decide(manager, id, 'approve');
    expect((await step(id)).slate).toEqual([finance.id]);
  });

  it('no manager, or a requester who is their own manager: straight to Accounts Receivable', async () => {
    for (const self of [false, true]) {
      const rep = await person(self ? 'Self Managed Rep' : 'Unmanaged Rep');
      if (self) await reportsTo(rep, rep);
      const { order } = await deal(rep, 5_000);
      const id = await submitted(rep, order.id, [[500, 6]]);
      expect((await step(id)).slate, self ? 'own manager: nobody approves their own' : 'no manager').toEqual([finance.id]);
      const stored = await row('crm_invoice_request', id);
      expect([stored.approver ?? null, stored.senior_approver ?? null]).toEqual([null, null]);
      await decide(finance, id, 'approve');
      await settle(async () => expect(await statusOf(id)).toBe('to_invoice'));
    }
  });

  it('a request from before the upgrade, stamped with a senior manager, finishes its three levels and is not stranded', async () => {
    // A request submitted into the three levels of #3057 carries the Senior
    // Approver that approval stamped. Written here as the old stamp wrote it,
    // while the request waits at Manager Review.
    const senior = await person('Old Senior Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const manager = await person('Old Sales Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Upgrade Rep');
    await reportsTo(rep, manager);
    const { order } = await deal(rep, 5_000);
    const id = await submitted(rep, order.id, [[500, 6]]);
    expect((await step(id)).slate).toEqual([manager.id]);
    await systemUpdate(verify, 'crm_invoice_request', { id, senior_approver: senior.id });

    await decide(manager, id, 'approve');
    const level2 = await step(id);
    expect(level2.slate, 'the senior manager it was submitted to').toEqual([senior.id]);
    expect((await row('crm_invoice_request', id)).approver).toBe(senior.id);
    await decide(senior, id, 'approve');
    expect((await step(id)).slate, 'then Accounts Receivable').toEqual([finance.id]);
    await decide(finance, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('to_invoice'));

    // Rejected and sent again, an old request takes the two levels: its stamp is cleared.
    const again = await submitted(rep, order.id, [[500, 6]]);
    await systemUpdate(verify, 'crm_invoice_request', { id: again, senior_approver: senior.id });
    await decide(manager, again, 'reject');
    await settle(async () => expect(await statusOf(again)).toBe('rejected'));
    expect((await send(rep, 'PATCH', `data/crm_invoice_request/${again}`, { status: 'in_approval' })).status).toBe(200);
    expect((await step(again)).slate).toEqual([manager.id]);
    await settle(async () => expect((await row('crm_invoice_request', again)).senior_approver ?? null).toBeNull());
    await decide(manager, again, 'approve');
    expect((await step(again)).slate, 'two levels on the resubmit').toEqual([finance.id]);
  });

  it('a rejection at any level writes Rejected; the requester\'s recall writes Withdrawn, and a resubmit starts again', async () => {
    const manager = await person('Rejecting Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Rejected Rep');
    await reportsTo(rep, manager);
    const { order } = await deal(rep, 5_000);

    const a = await submitted(rep, order.id, [[500, 6]]);
    await decide(manager, a, 'reject');
    await settle(async () => expect(await statusOf(a)).toBe('rejected'));

    const b = await submitted(rep, order.id, [[500, 6]]);
    await decide(manager, b, 'approve');
    await decide(finance, b, 'reject');
    await settle(async () => expect(await statusOf(b)).toBe('rejected'));

    const c = await submitted(rep, order.id, [[500, 6]]);
    await decide(rep, c, 'recall');
    await settle(async () => expect(await statusOf(c)).toBe('withdrawn'));
    // Corrected and sent again: a new run, from level 1.
    expect((await send(rep, 'PATCH', `data/crm_invoice_request/${c}`, { status: 'in_approval' })).status).toBe(200);
    expect((await step(c)).slate).toEqual([manager.id]);
  });

  it('every step excludes the submitter; Accounts Receivable unstaffed falls to an administrator', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === 'invoice_request_approval')!;
    const steps = (flow.nodes as Rec[]).filter((n) => n.type === 'approval');
    // `senior_review` stays for the requests submitted before the upgrade only.
    expect(steps.map((n) => [n.id, n.config.excludeSubmitter, n.config.onEmptyApprovers])).toEqual([
      ['manager_review', true, 'admin_rescue'],
      ['senior_review', true, 'admin_rescue'],
      ['finance_review', true, 'admin_rescue'],
    ]);
    expect(steps.find((n) => n.id === 'finance_review')!.config.approvers).toEqual([{ type: 'position', value: 'crm_ar_accountant' }]);
    // A new submit never stamps a second manager.
    const stamp = (flow.nodes as Rec[]).find((n) => n.id === 'stamp_approvers')!;
    expect(stamp.config.fields.senior_approver).toBeNull();
    expect(adminId).toBeTruthy();
  });
});

describe('Register Invoice — register_invoice, invoice_request_register, invoice_line_tax, invoice_line_cap, invoice_request_registration (#3057)', () => {
  /** A request of a manager-less rep's, approved by finance: To Invoice. */
  const toInvoice = async (lines: Array<[number, number]>, total = 20_000): Promise<{ rep: Person; id: string; order: Rec; account: Rec }> => {
    const rep = await person('Registering Rep');
    const { order, account } = await deal(rep, total);
    const id = await submitted(rep, order.id, lines);
    await decide(finance, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('to_invoice'));
    return { rep, id, order, account };
  };
  const register = (who: Person, id: string, params: Rec, locale?: string) =>
    send(who, 'POST', 'actions/crm_invoice_request/register_invoice', {
      recordId: id, params: { issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice', ...params },
    }, locale);
  const invoicesOf = (id: string): Promise<Rec[]> => verify.rows('crm_invoice', { crm_invoice_request: id });
  const linesOf = async (invoiceId: string): Promise<Array<[number, number, number]>> =>
    (await verify.rows('crm_invoice_line', { crm_invoice: invoiceId }))
      .map((l) => [num(l.tax_rate), num(l.amount), num(l.tax)] as [number, number, number])
      .sort((a, b) => b[0] - a[0]);

  it('fills one line per tax rate from the request; the invoice carries the request\'s deal and counts as invoiced', async () => {
    // Two lines at 13 %, one at 6 %.
    const { id, order, account } = await toInvoice([[1_130, 13], [2_260, 13], [1_060, 6]]);
    const res = await register(finance, id, { invoice_number: `REG-${++k}` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);

    const [invoice] = await invoicesOf(id);
    expect(invoice).toMatchObject({ crm_account: account.id, crm_sales_order: order.id, status: 'issued', invoice_type: 'vat_special', invoice_medium: 'e_invoice' });
    expect(await linesOf(invoice!.id)).toEqual([[13, 3_390, 390], [6, 1_060, 60]]);
    await settle(async () => expect(await row('crm_invoice', invoice!.id)).toMatchObject({ amount: 4_450, tax_amount: 450 }));

    // All of it registered: Invoiced, nothing held, and the order counts it.
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({
      status: 'invoiced', registered_amount: 4_450, unregistered_amount: 0,
    }));
    await settle(async () => expect(await served('crm_sales_order', order.id)).toMatchObject({ invoiced_amount: 4_450, requested_amount: 0 }));
    await settle(async () => expect(num((await served('crm_account', account.id)).invoiced_amount)).toBe(4_450));
  });

  it('two invoices on one request: a line lowered leaves it Partly Invoiced, the second takes the rest and it is Invoiced', async () => {
    const { id, order } = await toInvoice([[1_130, 13], [1_060, 6]]);
    expect((await register(finance, id, { invoice_number: `SPLIT-${++k}` })).status).toBe(200);
    const [first] = await invoicesOf(id);
    const lines = await verify.rows('crm_invoice_line', { crm_invoice: first!.id });
    const six = lines.find((l) => num(l.tax_rate) === 6)!;
    // The customer wants the 6 % part on its own invoice: finance takes it off this one.
    expect((await send(finance, 'DELETE', `data/crm_invoice_line/${six.id}`)).status).toBe(200);
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({
      status: 'partly_invoiced', registered_amount: 1_130, unregistered_amount: 1_060,
    }));
    await settle(async () => expect(num((await served('crm_sales_order', order.id)).requested_amount)).toBe(1_060));

    expect((await register(finance, id, { invoice_number: `SPLIT-${++k}` })).status).toBe(200);
    const second = (await invoicesOf(id)).find((i) => i.id !== first!.id)!;
    expect(await linesOf(second.id), 'only what is left, per rate').toEqual([[6, 1_060, 60]]);
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({ status: 'invoiced', unregistered_amount: 0 }));
    await settle(async () => expect(num((await served('crm_sales_order', order.id)).invoiced_amount)).toBe(2_190));
  });

  it('one invoice at most what the request has not registered: a line raised above it, or a typed amount, is refused', async () => {
    const { id } = await toInvoice([[1_000, 13]]);
    expect((await register(finance, id, { invoice_number: `CAP-${++k}` })).status).toBe(200);
    const [invoice] = await invoicesOf(id);
    const [line] = await verify.rows('crm_invoice_line', { crm_invoice: invoice!.id });
    const up = await send(finance, 'PATCH', `data/crm_invoice_line/${line!.id}`, { amount: 1_000.01 });
    expect(up.status, JSON.stringify(up.body)).toBe(400);
    expect(up.body.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(up.body)).toContain("This invoice's lines would come to 1,000.01, above what its invoice request has not registered yet (1,000.00).");
    const zh = await send(finance, 'PATCH', `data/crm_invoice_line/${line!.id}`, { amount: 1_000.01 }, 'zh-CN');
    expect(JSON.stringify(zh.body)).toContain('超过了所属开票申请尚未登记的金额（1,000.00）');
    expect(num((await row('crm_invoice_line', line!.id)).amount)).toBe(1_000);
    // Lowering it is allowed: the issued invoice was smaller.
    expect((await send(finance, 'PATCH', `data/crm_invoice_line/${line!.id}`, { amount: 600, tax: null })).status).toBe(200);
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({ status: 'partly_invoiced', unregistered_amount: 400 }));

    // An invoice entered against the request directly, above what is left.
    const direct = await send(finance, 'POST', 'data/crm_invoice', {
      ...INVOICE_KIND, invoice_number: `CAP-${++k}`, crm_invoice_request: id, issue_date: '2026-12-21', amount: 400.5,
    });
    expect(direct.status, JSON.stringify(direct.body)).toBe(400);
    expect(JSON.stringify(direct.body)).toContain("This invoice's Total (Tax Incl.) (400.50) is above what its invoice request has not registered yet (400.00).");
    const fits = await send(finance, 'POST', 'data/crm_invoice', {
      ...INVOICE_KIND, invoice_number: `CAP-${++k}`, crm_invoice_request: id, issue_date: '2026-12-21', amount: 400,
    });
    expect(fits.status, JSON.stringify(fits.body)).toBe(201);
    await settle(async () => expect(await statusOf(id)).toBe('invoiced'));
  });

  it('only a request To Invoice or Partly Invoiced takes an invoice, and only finance registers one', async () => {
    const rep = await person('In Approval Rep');
    const { order } = await deal(rep, 5_000);
    const id = await submitted(rep, order.id, [[500, 13]]);
    const early = await register(finance, id, { invoice_number: `EARLY-${++k}` });
    expect(early.status, JSON.stringify(early.body)).toBe(400);
    expect(JSON.stringify(early.body)).toContain('Invoices are registered only on a request that is To Invoice or Partly Invoiced.');
    const direct = await send(finance, 'POST', 'data/crm_invoice', {
      ...INVOICE_KIND, invoice_number: `EARLY-${++k}`, crm_invoice_request: id, issue_date: '2026-12-21', amount: 100,
    });
    expect(direct.status).toBe(400);
    expect(JSON.stringify(direct.body)).toContain('An invoice is registered only against an invoice request that is To Invoice or Partly Invoiced.');

    const { id: open, rep: requester } = await toInvoice([[500, 13]]);
    const byRep = await register(requester, open, { invoice_number: `REP-${++k}` });
    expect(byRep.status).toBe(403);
    expect(await invoicesOf(open)).toHaveLength(0);
  });

  it('a registered paper invoice voided takes the request back to To Invoice; Invoicing Complete stays closed', async () => {
    const { id } = await toInvoice([[800, 13]]);
    expect((await register(finance, id, { invoice_number: `VOID-${++k}`, invoice_medium: 'paper', issue_date: new Date().toISOString().slice(0, 10) })).status).toBe(200);
    await settle(async () => expect(await statusOf(id)).toBe('invoiced'));
    const [invoice] = await invoicesOf(id);
    const voided = await send(finance, 'PATCH', `data/crm_invoice/${invoice!.id}`, {
      status: 'cancelled', void_reason: 'Wrong title.', void_date: new Date().toISOString().slice(0, 10), copies_recovered: true,
    });
    expect(voided.status, JSON.stringify(voided.body)).toBe(200);
    await settle(async () => expect(await row('crm_invoice_request', id)).toMatchObject({ status: 'to_invoice', unregistered_amount: 800 }));

    // Closed by finance: what was not invoiced is closed, whatever a later void does.
    expect((await register(finance, id, { invoice_number: `VOID-${++k}`, invoice_medium: 'paper', issue_date: new Date().toISOString().slice(0, 10) })).status).toBe(200);
    const again = (await invoicesOf(id)).find((i) => i.status === 'issued')!;
    expect((await send(finance, 'PATCH', `data/crm_invoice_line/${(await verify.rows('crm_invoice_line', { crm_invoice: again.id }))[0]!.id}`, { amount: 300, tax: null })).status).toBe(200);
    await settle(async () => expect(await statusOf(id)).toBe('partly_invoiced'));
    expect((await send(finance, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'invoiced' })).status).toBe(200);
    const closed = await send(finance, 'PATCH', `data/crm_invoice/${again.id}`, {
      status: 'cancelled', void_reason: 'Duplicate.', void_date: new Date().toISOString().slice(0, 10), copies_recovered: true,
    });
    expect(closed.status, JSON.stringify(closed.body)).toBe(200);
    await settle(async () => expect(num((await row('crm_invoice_request', id)).registered_amount)).toBe(0));
    expect(await statusOf(id)).toBe('invoiced');
  });
});
