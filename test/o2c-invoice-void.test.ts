// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { VoidInvoiceAction } from '../src/o2c/actions/invoice.actions';
import { InvoiceVoidFlow } from '../src/o2c/flows/invoice-void.flow';
import { zhCN } from '../src/o2c/translations/zh-CN';

/**
 * Voiding a paper invoice (hotcrm#3141, the rules the maintainer agreed on
 * 2026-12-25), on the booted app:
 *
 * - **Void** on an issued paper invoice (Accounts Receivable, the Finance
 *   Controller; no approval) takes the reason, the void date and every copy
 *   recovered; voided, the invoice leaves Invoiced and the order's
 *   Uninvoiced is restored.
 * - **The void date** lies in the issue month, never before the issue date
 *   and never after today.
 * - **When it is registered**: in the issue month; in the month after only
 *   by the Finance Controller, with a late registration reason and the tax
 *   confirmation; later by nobody.
 * - **A voided invoice stays voided**, but for an administrator.
 * - **Nobody in finance deletes an invoice.**
 *
 * The month rules turn on today, so every date here is counted from the
 * server's today (UTC, as `invoice_void_guard` reads it): the suite means the
 * same thing on any day it runs. Every write is a REST call as the person —
 * the Void button, a typed edit and an import row meet the same rules.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let ar: Person;
let controller: Person;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  ar = await signUpPerson(verify, 'ar@o2c-invoice-void.test', {
    name: 'Void AR', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  controller = await signUpPerson(verify, 'ctl@o2c-invoice-void.test', {
    name: 'Void Controller', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
  rep = await signUpPerson(verify, 'rep@o2c-invoice-void.test', {
    name: 'Void Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

// ── Days counted from the server's today ──
const iso = (d: Date): string => d.toISOString().slice(0, 10);
const TODAY = iso(new Date());
const shift = (day: string, days: number): string => {
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return iso(d);
};
const FIRST_OF_MONTH = `${TODAY.slice(0, 7)}-01`;
/** The last day of last month: an invoice issued then is in "the month after" today. */
const LAST_MONTH_END = shift(FIRST_OF_MONTH, -1);
/** A day two months back: past the one-month exception. */
const TWO_MONTHS_BACK = shift(`${LAST_MONTH_END.slice(0, 7)}-01`, -1);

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
const statusOf = async (id: string): Promise<string> => String((await row('crm_invoice', id)).status);
const codeOf = (body: Rec): string => String(body.code ?? body.error?.code ?? '');
/**
 * A refusal at the Void button: the flow door answers 400 `FLOW_FAILED` and
 * carries the rule's own message, in the caller's language, as `userMessage`.
 */
const buttonRefused = (res: { status: number; body: Rec }, message: string): void => {
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(codeOf(res.body)).toBe('FLOW_FAILED');
  expect(JSON.stringify(res.body.error ?? {}), JSON.stringify(res.body)).toContain(message);
};
/** The run's answer inside the action door's envelope. */
const runOf = (body: Rec): Rec => body.data?.result ?? body.result ?? body.data ?? body;

const VOID_GUARD = {
  voided: 'This invoice is voided. Only an administrator can change its status.',
  tooLate: 'A paper invoice\'s void is registered in its issue month, or by the Finance Controller in the month after. This one can no longer be voided: request a red-letter reversal instead.',
  controllerOnly: 'In the month after the issue month, only the Finance Controller registers a void.',
  lateDetails: 'To register a void in the month after the issue month, enter the Late Registration Reason and tick Voided for Tax in the Issue Month.',
};
const DATE_WINDOW = 'must be on or after the Issue Date';

/** An order of `total` on a new account, and one issued paper invoice of `amount` on it, entered by Accounts Receivable. */
const issued = async (issueDate: string, extra: Rec = {}, amount = 1_000, total = 10_000): Promise<{ order: Rec; invoice: Rec }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Void Account ${++k}`, type: 'customer', industry: 'technology' }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Void Order ${k}`, crm_account: account!.id, status: 'draft', subtotal: total,
  }]);
  const res = await send(ar, 'POST', 'data/crm_invoice', {
    invoice_number: `VOID-${k}`, crm_account: account!.id, crm_sales_order: order!.id, issue_date: issueDate, amount,
    invoice_type: 'vat_special', invoice_medium: 'paper', ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  await settle(async () => expect(num((await served('crm_sales_order', order!.id)).invoiced_amount)).toBe(amount));
  return { order: order!, invoice: await row('crm_invoice', id) };
};

const voidIt = (who: Person | string, invoiceId: string, params: Rec, locale?: string) =>
  send(who, 'POST', 'actions/crm_invoice/void_invoice', {
    recordId: invoiceId,
    params: { void_reason: 'Wrong buyer title.', copies_recovered: true, ...params },
  }, locale);

describe('Void within the issue month — void_invoice, invoice_void (#3141)', () => {
  it('Accounts Receivable voids an issued paper invoice; it leaves Invoiced and the order\'s Uninvoiced is restored', async () => {
    const f = await issued(FIRST_OF_MONTH);
    await settle(async () => expect(await served('crm_sales_order', f.order.id)).toMatchObject({ invoiced_amount: 1_000, uninvoiced_amount: 9_000 }));
    const res = await voidIt(ar, f.invoice.id, { void_date: TODAY });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await row('crm_invoice', f.invoice.id)).toMatchObject({
      status: 'cancelled', void_reason: 'Wrong buyer title.', copies_recovered: true,
    });
    expect(String((await row('crm_invoice', f.invoice.id)).void_date).slice(0, 10)).toBe(TODAY);
    await settle(async () => expect(await served('crm_sales_order', f.order.id)).toMatchObject({ invoiced_amount: 0, uninvoiced_amount: 10_000 }));
  });

  it('the Finance Controller voids one in the issue month too, with no late registration details', async () => {
    const f = await issued(TODAY);
    const res = await voidIt(controller, f.invoice.id, { void_date: TODAY });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(f.invoice.id)).toBe('cancelled');
  });

  it('every copy must be recovered: unticked, nothing is voided', async () => {
    const f = await issued(TODAY);
    const res = await voidIt(ar, f.invoice.id, { void_date: TODAY, copies_recovered: false });
    buttonRefused(res, 'Tick All Copies Recovered to void a paper invoice');
    expect(await statusOf(f.invoice.id)).toBe('issued');
  });
});

describe('the void date lies between the issue date and today — invoice_paper_void_date_window (#3141)', () => {
  it('a void date after today is refused, on the button and on a typed edit', async () => {
    const f = await issued(TODAY);
    const res = await voidIt(ar, f.invoice.id, { void_date: shift(TODAY, 1) });
    buttonRefused(res, DATE_WINDOW);
    const typed = await send(ar, 'PATCH', `data/crm_invoice/${f.invoice.id}`, {
      status: 'cancelled', void_reason: 'Typed.', void_date: shift(TODAY, 1), copies_recovered: true,
    });
    expect(typed.status, JSON.stringify(typed.body)).toBe(400);
    expect(codeOf(typed.body)).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(typed.body)).toContain(DATE_WINDOW);
    expect(await statusOf(f.invoice.id)).toBe('issued');
  });

  it('a void date before the issue date is refused, on the button and on a typed edit', async () => {
    const f = await issued(TODAY);
    const res = await voidIt(ar, f.invoice.id, { void_date: shift(TODAY, -1) });
    buttonRefused(res, DATE_WINDOW);
    const typed = await send(ar, 'PATCH', `data/crm_invoice/${f.invoice.id}`, {
      status: 'cancelled', void_reason: 'Typed.', void_date: shift(TODAY, -1), copies_recovered: true,
    });
    expect(typed.status, JSON.stringify(typed.body)).toBe(400);
    expect(JSON.stringify(typed.body)).toContain(DATE_WINDOW);
    expect(await statusOf(f.invoice.id)).toBe('issued');
  });

  it('the refusal reads in zh-CN', async () => {
    const f = await issued(TODAY);
    const res = await voidIt(ar, f.invoice.id, { void_date: shift(TODAY, 1) }, 'zh-CN');
    buttonRefused(res, '也不能晚于今天');
  });
});

describe('in the month after the issue month — invoice_void_guard (#3141)', () => {
  it('Accounts Receivable\'s back-dated void is refused, on the button and on a typed edit', async () => {
    const f = await issued(LAST_MONTH_END);
    const res = await voidIt(ar, f.invoice.id, { void_date: LAST_MONTH_END, void_late_reason: 'Missed it.', void_tax_confirmed: true });
    buttonRefused(res, VOID_GUARD.controllerOnly);
    const typed = await send(ar, 'PATCH', `data/crm_invoice/${f.invoice.id}`, {
      status: 'cancelled', void_reason: 'Typed.', void_date: LAST_MONTH_END, copies_recovered: true,
    });
    expect(typed.status, JSON.stringify(typed.body)).toBe(403);
    expect(codeOf(typed.body)).toBe('FORBIDDEN');
    expect(JSON.stringify(typed.body)).toContain(VOID_GUARD.controllerOnly);
    expect(await statusOf(f.invoice.id)).toBe('issued');
    await settle(async () => expect(num((await served('crm_sales_order', f.order.id)).invoiced_amount)).toBe(1_000));
  });

  it('the Finance Controller without the late registration reason or the tax confirmation is refused', async () => {
    const f = await issued(LAST_MONTH_END);
    const bare = await voidIt(controller, f.invoice.id, { void_date: LAST_MONTH_END });
    buttonRefused(bare, VOID_GUARD.lateDetails);
    const unticked = await voidIt(controller, f.invoice.id, { void_date: LAST_MONTH_END, void_late_reason: 'Customer returned the copies late.' });
    buttonRefused(unticked, VOID_GUARD.lateDetails);
    const zh = await voidIt(controller, f.invoice.id, { void_date: LAST_MONTH_END }, 'zh-CN');
    buttonRefused(zh, '开票次月补登作废，请填写补登原因');
    const typed = await send(controller, 'PATCH', `data/crm_invoice/${f.invoice.id}`, {
      status: 'cancelled', void_reason: 'Typed.', void_date: LAST_MONTH_END, copies_recovered: true,
    });
    expect(typed.status, JSON.stringify(typed.body)).toBe(400);
    expect(codeOf(typed.body)).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(typed.body)).toContain(VOID_GUARD.lateDetails);
    expect(await statusOf(f.invoice.id)).toBe('issued');
  });

  it('the Finance Controller registers it with the reason and the confirmation; the void date stays in the issue month', async () => {
    const f = await issued(LAST_MONTH_END);
    const thisMonth = await voidIt(controller, f.invoice.id, { void_date: TODAY, void_late_reason: 'Late.', void_tax_confirmed: true });
    buttonRefused(thisMonth, 'A paper invoice can be voided only in the month it was issued');
    const res = await voidIt(controller, f.invoice.id, {
      void_date: LAST_MONTH_END, void_late_reason: 'Customer returned the copies late.', void_tax_confirmed: true,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await row('crm_invoice', f.invoice.id)).toMatchObject({
      status: 'cancelled', void_late_reason: 'Customer returned the copies late.', void_tax_confirmed: true,
    });
    await settle(async () => expect(await served('crm_sales_order', f.order.id)).toMatchObject({ invoiced_amount: 0, uninvoiced_amount: 10_000 }));
  });

  it('an import row meets the same rule: Accounts Receivable\'s Cancelled row is refused', async () => {
    const f = await issued(LAST_MONTH_END, { erp_ref: `ERP-VOID-${k}` });
    const header = 'ERP Reference,Invoice Number,Account,Issue Date,Amount,Invoice Type,Invoice Medium,Status,Void Reason,Void Date,All Copies Recovered,Late Registration Reason,Voided for Tax in the Issue Month';
    const account = await row('crm_account', String(f.invoice.crm_account?.id ?? f.invoice.crm_account));
    const line = (reason: string, tax: string) =>
      `${f.invoice.erp_ref},${f.invoice.invoice_number},${account.name},${LAST_MONTH_END},1000,VAT Special Invoice,Paper,Cancelled,Duplicate,${LAST_MONTH_END},true,${reason},${tax}`;
    const importAs = async (who: Person, cells: string): Promise<Rec[]> => {
      const res = await verify.apiAs(who.token, 'POST', '/data/crm_invoice/import', {
        mappingName: 'crm_invoice_import', format: 'csv', csv: `${header}\n${cells}\n`,
      });
      expect(res.status).toBe(200);
      return ((await res.json()) as Rec).results ?? [];
    };
    const byAr = await importAs(ar, line('Late.', 'true'));
    expect(byAr[0]).toMatchObject({ ok: false });
    expect(String(byAr[0]?.error)).toContain(VOID_GUARD.controllerOnly);
    expect(await statusOf(f.invoice.id)).toBe('issued');
    const byController = await importAs(controller, line('Copies came back late.', 'true'));
    expect(byController[0], JSON.stringify(byController)).toMatchObject({ ok: true });
    expect(await statusOf(f.invoice.id)).toBe('cancelled');
  });
});

describe('later than the month after, nobody voids it (#3141)', () => {
  it('the Finance Controller is refused too, with every detail given', async () => {
    const f = await issued(TWO_MONTHS_BACK);
    const res = await voidIt(controller, f.invoice.id, { void_date: TWO_MONTHS_BACK, void_late_reason: 'Late.', void_tax_confirmed: true });
    buttonRefused(res, VOID_GUARD.tooLate);
    const typed = await send(controller, 'PATCH', `data/crm_invoice/${f.invoice.id}`, {
      status: 'cancelled', void_reason: 'Typed.', void_date: TWO_MONTHS_BACK, copies_recovered: true,
      void_late_reason: 'Late.', void_tax_confirmed: true,
    });
    expect(typed.status, JSON.stringify(typed.body)).toBe(400);
    expect(codeOf(typed.body)).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(typed.body)).toContain(VOID_GUARD.tooLate);
    expect(await statusOf(f.invoice.id)).toBe('issued');
  });
});

describe('a voided invoice stays voided — invoice_void_guard (#3141)', () => {
  let id: string;
  beforeAll(async () => {
    const f = await issued(TODAY);
    id = f.invoice.id;
    expect((await voidIt(ar, id, { void_date: TODAY })).status).toBe(200);
  }, 60_000);

  it.each([['Accounts Receivable', () => ar], ['the Finance Controller', () => controller]])('%s cannot set it back to Issued', async (_who, who) => {
    const res = await send(who(), 'PATCH', `data/crm_invoice/${id}`, { status: 'issued' });
    expect(res.status, JSON.stringify(res.body)).toBe(403);
    expect(codeOf(res.body)).toBe('FORBIDDEN');
    expect(JSON.stringify(res.body)).toContain(VOID_GUARD.voided);
    expect(await statusOf(id)).toBe('cancelled');
  });

  it('a save that keeps it voided is not judged again', async () => {
    const res = await send(ar, 'PATCH', `data/crm_invoice/${id}`, { void_reason: 'Wrong buyer title, corrected note.' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });

  it('an administrator can set it back', async () => {
    const res = await send(admin, 'PATCH', `data/crm_invoice/${id}`, { status: 'issued' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(id)).toBe('issued');
  });
});

describe('the Void button is drawn only where a void is possible (#3141)', () => {
  // The console's evaluation context, as `record-primary-action.test.ts` builds it.
  const offered = (record: Rec, positions: string[]): boolean => {
    const result = ExpressionEngine.evaluate<boolean>(VoidInvoiceAction.visible as never, { user: { id: 'u1', positions }, record } as never);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    return (result as Rec).value === true;
  };

  it('on an issued paper invoice, or one with no medium, for Accounts Receivable and the Finance Controller', () => {
    expect(offered({ status: 'issued', invoice_medium: 'paper' }, ['crm_ar_accountant'])).toBe(true);
    expect(offered({ status: 'issued', invoice_medium: 'paper' }, ['crm_finance_controller'])).toBe(true);
    expect(offered({ status: 'issued' }, ['crm_ar_accountant'])).toBe(true);
  });

  it.each([
    ['an e-invoice', { status: 'issued', invoice_medium: 'e_invoice' }],
    ['an invoice in red reversal', { status: 'red_reversal_in_progress', invoice_medium: 'paper' }],
    ['a red-reversed invoice', { status: 'red_reversed', invoice_medium: 'paper' }],
    ['a voided invoice', { status: 'cancelled', invoice_medium: 'paper' }],
  ])('not on %s', (_what, record) => {
    expect(offered(record, ['crm_ar_accountant'])).toBe(false);
  });

  it('not for a sales rep', () => {
    expect(offered({ status: 'issued', invoice_medium: 'paper' }, ['crm_sales_rep'])).toBe(false);
  });

  it('an e-invoice is refused at the door too, whatever drew the button', async () => {
    const f = await issued(TODAY, { invoice_medium: 'e_invoice' });
    const res = await voidIt(ar, f.invoice.id, { void_date: TODAY });
    const refusal = (InvoiceVoidFlow.nodes as Rec[]).find((n) => n.id === 'refuse_e_invoice')!.config.message;
    expect({ status: runOf(res.body).status, message: runOf(res.body).refusalMessage }).toEqual({ status: 'refused', message: refusal });
    expect(await statusOf(f.invoice.id)).toBe('issued');
  });

  it('the zh-CN pack names it 作废', () => {
    expect((zhCN as Rec).objects.crm_invoice._actions.void_invoice.label).toBe('作废');
  });
});

describe('nobody in finance deletes an invoice (#3141)', () => {
  it.each([['Accounts Receivable', () => ar], ['the Finance Controller', () => controller]])('%s is refused', async (_who, who) => {
    const f = await issued(TODAY);
    const res = await send(who(), 'DELETE', `data/crm_invoice/${f.invoice.id}`);
    expect(res.status, JSON.stringify(res.body)).toBe(403);
    expect(await row('crm_invoice', f.invoice.id)).toBeTruthy();
  });

  it('Accounts Receivable still edits an invoice of an account it does not own (the edit reach is the account read)', async () => {
    const f = await issued(TODAY);
    const res = await send(ar, 'PATCH', `data/crm_invoice/${f.invoice.id}`, { amount: 1_200 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(num((await row('crm_invoice', f.invoice.id)).amount)).toBe(1_200);
  });

  it('a sales rep edits none', async () => {
    const f = await issued(TODAY);
    const res = await send(rep, 'PATCH', `data/crm_invoice/${f.invoice.id}`, { amount: 1 });
    expect([403, 404]).toContain(res.status);
  });
});
