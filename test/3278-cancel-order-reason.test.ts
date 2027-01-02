// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ensureProbePackage, flowRuns, hotcrmStack, predicateUpdate, PROBE_PACKAGE, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Cancelling an order needs a reason and no invoice that still counts
 * (hotcrm#3278, REQ-0017), on the booted app.
 *
 * - **Reason** (`cancel_reason_required`, the order's own rule): the move to
 *   Cancelled carries a Cancellation Reason, whoever writes it; blank spaces
 *   are none, and one written on the order earlier does not count. After the
 *   cancel only an administrator corrects it, and nobody empties it. An order
 *   cancelled before the rule keeps every later edit, and may get a reason.
 * - **Invoices** (`cancel_with_invoices`, the Order to Cash module's rule):
 *   refused while an invoice is Issued or its red reversal is not registered,
 *   naming the amount, for a person who cannot open the invoice too.
 * - **Notice** (`sales_order_cancelled_notice`): Accounts Receivable is told
 *   once when a Confirmed order is cancelled; a Draft tells nobody.
 */

type Rec = Record<string, any>;
type Answer = { status: number; body: Rec };

let verify: VerifyStack;
let admin: string;
let rep: Person;
let finance: Person;
let finance2: Person;
let k = 0;

const NO_REASON = 'Enter a Cancellation Reason to cancel this order.';
const INVOICED = (amount: string): string =>
  `This order cannot be cancelled while it has invoices for ${amount} that still count: request their red reversal, or have finance void them. A red reversal counts once finance registers it.`;
const REASON = 'The customer withdrew the purchase.';

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (token: string, method: string, path: string, doc?: Rec, headers: Rec = {}): Promise<Answer> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...headers },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const statusOf = async (id: string): Promise<string> => String((await row('crm_sales_order', id)).status);

/** An order of the rep's for `total`, on an account of its own. */
const order = async (total = 100_000, over: Rec = {}): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Cancel Co ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id }]);
  const [made] = await verify.seed('crm_sales_order', [{
    name: `Cancel Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: total, ...over,
  }]);
  return { ...made!, account: account!.name };
};
/** An issued invoice of `amount` on the order, entered by finance. */
const invoice = async (o: Rec, amount: number, medium: 'e_invoice' | 'paper' = 'e_invoice'): Promise<Rec> => {
  const before = Number((await row('crm_sales_order', o.id)).invoiced_amount ?? 0);
  const res = await send(finance.token, 'POST', 'data/crm_invoice', {
    invoice_number: `CAN-INV-${++k}`, crm_sales_order: o.id, issue_date: new Date().toISOString().slice(0, 10), amount,
    invoice_type: 'vat_special', invoice_medium: medium,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  await settle(async () => expect(Number((await row('crm_sales_order', o.id)).invoiced_amount)).toBe(before + amount));
  return row('crm_invoice', String(res.body.record?.id ?? res.body.id));
};
const cancel = (o: Rec, reason: string | undefined = REASON, token = rep.token): Promise<Answer> =>
  send(token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled', ...(reason === undefined ? {} : { cancel_reason: reason }) });
const button = (o: Rec, params: Rec, token = rep.token): Promise<Answer> =>
  send(token, 'POST', 'actions/crm_sales_order/cancel_sales_order', { recordId: o.id, params });
const importRow = async (o: Rec, cells: Rec, token = rep.token): Promise<Rec> => {
  const res = await send(token, 'POST', 'data/crm_sales_order/import', {
    format: 'json', writeMode: 'update', matchFields: ['order_number'], rows: [{ order_number: o.order_number, ...cells }],
  });
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  return (res.body.results as Rec[])[0]!;
};
const refused = async (res: Answer, o: Rec, message: string, was = 'confirmed'): Promise<void> => {
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(JSON.stringify(res.body)).toContain(message);
  expect(await statusOf(o.id)).toBe(was);
};

const notices = async (o: Rec): Promise<Rec[]> =>
  (await verify.rows('sys_inbox_message', { topic: 'sales_order_cancelled' })).filter((r) => r.action_url === `/crm_sales_order/${o.id}`);
const text = (r: Rec): string => `${r.title ?? ''} ${r.body_md ?? ''}`;
/** The notice, once both accountants have theirs. */
const told = (o: Rec): Promise<Rec[]> => settle(async () => {
  const rows = await notices(o);
  expect(rows.map((r) => String(r.user_id)).sort()).toEqual([finance.id, finance2.id].sort());
  return rows;
});

const approveOpen = async (object: string, id: string): Promise<void> => {
  const open = await settle(async () => {
    const p = (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).find((r) => r.status === 'pending');
    expect(p, 'an open approval step').toBeTruthy();
    return p!;
  });
  const res = await send(finance.token, 'POST', `approvals/requests/${open.id}/approve`, { comment: 'Approved in test.' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@cancel-order.test', { name: 'Cancel Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, 'ar1@cancel-order.test', { name: 'AR One', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
  finance2 = await signUpPerson(verify, 'ar2@cancel-order.test', { name: 'AR Two', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
}, 180_000);

describe('the move to Cancelled needs a reason', () => {
  it.each(['confirmed', 'draft'])('from %s: refused by the button, the API and an import, with no reason or blank spaces', async (status) => {
    const o = await order(1_000, { status });
    for (const reason of [undefined, '', '   ', ' \n\t ', '\u3000']) {
      const cells = reason === undefined ? {} : { cancel_reason: reason };
      await refused(await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled', ...cells }), o, NO_REASON, status);
      const clicked = await button(o, cells);
      expect(clicked.status, JSON.stringify(clicked.body)).toBe(400);
      expect(await statusOf(o.id)).toBe(status);
      const imported = await importRow(o, { status: 'cancelled', ...cells });
      expect(imported.ok, JSON.stringify(imported)).toBe(false);
      expect(await statusOf(o.id)).toBe(status);
    }
  }, 90_000);

  it('the refusal is said in the person\'s language', async () => {
    const o = await order(1_000);
    for (const [locale, message] of [
      ['zh-CN', '请填写「取消原因」，再取消订单。'],
      ['es-ES', 'Introduzca un «Motivo de la cancelación» para cancelar este pedido.'],
      ['ja-JP', 'この注文をキャンセルするには「キャンセル理由」を入力してください。'],
    ] as const) {
      const res = await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled' }, { 'accept-language': locale });
      await refused(res, o, message);
    }
  }, 60_000);

  it('a reason cancels it, by the button and by an import, and is kept on the order with its history', async () => {
    const clicked = await order(1_000);
    const res = await button(clicked, { cancel_reason: REASON });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await row('crm_sales_order', clicked.id)).toMatchObject({ status: 'cancelled', cancel_reason: REASON });

    const imported = await order(1_000);
    const result = await importRow(imported, { status: 'cancelled', cancel_reason: REASON });
    expect(result.ok, JSON.stringify(result)).toBe(true);
    expect(await row('crm_sales_order', imported.id)).toMatchObject({ status: 'cancelled', cancel_reason: REASON });
  }, 60_000);

  it('the other doors are held to both rules: the system\'s own write, a predicate update and the bulk routes', async () => {
    for (const [message, o] of [[NO_REASON, await order(1_000)], [INVOICED('400.00'), await order(1_000)]] as const) {
      const doc: Rec = { status: 'cancelled' };
      if (message !== NO_REASON) {
        await invoice(o, 400);
        doc.cancel_reason = REASON;
      }
      await expect(systemUpdate(verify, 'crm_sales_order', { id: o.id, ...doc })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      await expect(predicateUpdate(verify, 'crm_sales_order', doc, { id: o.id }, admin)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
      // The order takes no bulk call today; the predicate update above is what one would run.
      for (const [path, body] of [
        ['data/crm_sales_order/updateMany', { records: [{ id: o.id, data: doc }] }],
        ['batch', { operations: [{ object: 'crm_sales_order', action: 'update', id: o.id, data: doc }] }],
      ] as const) expect((await send(admin, 'POST', path, body)).body.code, path).toBe('OBJECT_API_METHOD_NOT_ALLOWED');
      expect(await statusOf(o.id)).toBe('confirmed');
    }
  }, 60_000);

  it('a reason written on the order earlier does not cancel it: the save that cancels carries one', async () => {
    const early = 'Written weeks ago.';
    const o = await order(1_000);
    expect((await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { cancel_reason: early })).status).toBe(200);
    await refused(await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled' }), o, NO_REASON);
    const clicked = await button(o, {});
    expect(clicked.status, JSON.stringify(clicked.body)).toBe(400);
    expect((await importRow(o, { status: 'cancelled' })).ok).toBe(false);
    await expect(systemUpdate(verify, 'crm_sales_order', { id: o.id, status: 'cancelled' })).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(predicateUpdate(verify, 'crm_sales_order', { status: 'cancelled' }, { id: o.id }, admin)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    // Nothing of the refused saves is stored, and the same words, sent again, are a reason.
    expect(await row('crm_sales_order', o.id)).toMatchObject({ status: 'confirmed', cancel_reason: early });
    const res = await cancel(o, early);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await row('crm_sales_order', o.id)).toMatchObject({ status: 'cancelled', cancel_reason: early });
  }, 60_000);

  it('after the cancel nobody rewrites or empties the reason; an administrator may correct it, never empty it', async () => {
    const o = await order(1_000);
    expect((await cancel(o)).status).toBe(200);
    const write = (token: string, doc: Rec, headers: Rec = {}): Promise<Answer> => send(token, 'PATCH', `data/crm_sales_order/${o.id}`, doc, headers);
    const kept = async (res: Answer, message: string, reason = REASON): Promise<void> => {
      expect(res.status, JSON.stringify(res.body)).toBe(409);
      expect(JSON.stringify(res.body)).toContain('RECORD_LOCKED');
      expect(JSON.stringify(res.body)).toContain(message);
      expect((await row('crm_sales_order', o.id)).cancel_reason).toBe(reason);
    };
    const LOCKED = 'so its Cancellation Reason can no longer be changed. An administrator can correct it, but not empty it.';
    for (const value of ['Rewritten.', '', '   ', '\u3000', null]) {
      await kept(await write(rep.token, { cancel_reason: value }), LOCKED);
      await kept(await write(rep.token, { cancel_reason: value, status: 'cancelled' }), LOCKED);
    }
    expect((await importRow(o, { cancel_reason: 'From a file.' })).ok).toBe(false);
    for (const [locale, words] of [['zh-CN', '取消原因'], ['es-ES', 'motivo de la cancelación'], ['ja-JP', 'キャンセル理由']] as const) {
      await kept(await write(rep.token, { cancel_reason: 'Rewritten.' }, { 'accept-language': locale }), words);
    }
    // A form that sends the same reason back saves its other fields.
    expect((await write(rep.token, { cancel_reason: REASON, description: 'Filed.' })).status).toBe(200);

    const corrected = await write(admin, { cancel_reason: 'Corrected.' });
    expect(corrected.status, JSON.stringify(corrected.body)).toBe(200);
    for (const value of ['', '  ', null]) await kept(await write(admin, { cancel_reason: value }), LOCKED, 'Corrected.');
    await expect(systemUpdate(verify, 'crm_sales_order', { id: o.id, cancel_reason: null })).rejects.toMatchObject({ code: 'RECORD_LOCKED' });
    await expect(predicateUpdate(verify, 'crm_sales_order', { cancel_reason: null }, { id: o.id }, admin)).rejects.toMatchObject({ code: 'RECORD_LOCKED' });
    expect((await row('crm_sales_order', o.id)).cancel_reason).toBe('Corrected.');
  }, 60_000);

  it('a copy of a cancelled order does not start with its reason', async () => {
    const o = await order(1_000);
    expect((await cancel(o)).status).toBe(200);
    const res = await send(rep.token, 'POST', `data/crm_sales_order/${o.id}/clone`, { overrides: { status: 'draft', name: 'Copied order' } });
    expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
    const copy = (await verify.rows('crm_sales_order', { name: 'Copied order' }))[0]!;
    expect(copy.cancel_reason ?? null).toBeNull();
    await refused(await send(rep.token, 'PATCH', `data/crm_sales_order/${copy.id}`, { status: 'cancelled' }), copy, NO_REASON, 'draft');
  }, 60_000);

  it('an order cancelled before the rule, its invoice still issued, opens and saves a note with no reason', async () => {
    const o = await order(1_000);
    await invoice(o, 400);
    // The stored shape of an order cancelled on 7.3.0: written under the rules, as no door can any more.
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_sales_order').update('crm_sales_order', o.id, { status: 'cancelled' });
    const opened = await send(rep.token, 'GET', `data/crm_sales_order/${o.id}`);
    expect([opened.status, opened.body.record.status, opened.body.record.cancel_reason ?? null]).toEqual([200, 'cancelled', null]);
    for (const doc of [{ description: 'Filed.' }, { description: 'Filed again.', status: 'cancelled' }]) {
      const res = await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, doc);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    }
    expect((await importRow(o, { description: 'From a file.', status: 'cancelled' })).ok).toBe(true);
    expect(await row('crm_sales_order', o.id)).toMatchObject({ description: 'From a file.', status: 'cancelled' });
    // It may still get a reason, once.
    const given = await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { cancel_reason: REASON });
    expect(given.status, JSON.stringify(given.body)).toBe(200);
    expect((await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { cancel_reason: 'Another.' })).status).toBe(409);
    expect((await row('crm_sales_order', o.id)).cancel_reason).toBe(REASON);
  }, 60_000);
});

describe('an invoice that still counts stops the cancel', () => {
  it('100,000 with 40,000 invoiced: refused until the red reversal is registered, then cancelled, and each accountant has one notice', async () => {
    const o = await order(100_000);
    const inv = await invoice(o, 40_000);
    await refused(await cancel(o), o, INVOICED('40,000.00'));
    const clicked = await button(o, { cancel_reason: REASON });
    expect(JSON.stringify(clicked.body)).toContain(INVOICED('40,000.00'));
    const imported = await importRow(o, { status: 'cancelled', cancel_reason: REASON });
    expect(imported.ok).toBe(false);
    const zh = await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled', cancel_reason: REASON }, { 'accept-language': 'zh-CN' });
    expect(JSON.stringify(zh.body)).toContain('40,000.00');
    expect(JSON.stringify(zh.body)).toContain('红冲');

    // Requested.
    const asked = await send(rep.token, 'POST', 'actions/crm_invoice/request_red_reversal', {
      recordId: inv.id, params: { reason: 'wrong_invoice', description: 'The title was wrong.' },
    });
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    const reversal = (await verify.rows('crm_invoice_reversal', { crm_invoice: inv.id }))[0]!;
    await settle(async () => expect((await row('crm_invoice', inv.id)).status).toBe('red_reversal_in_progress'));
    await refused(await cancel(o), o, INVOICED('40,000.00'));

    // Approved, not registered.
    await approveOpen('crm_invoice_reversal', reversal.id);
    await settle(async () => expect((await row('crm_invoice_reversal', reversal.id)).status).toBe('approved'));
    await refused(await cancel(o), o, INVOICED('40,000.00'));

    // Registered.
    const registered = await send(finance.token, 'POST', 'actions/crm_invoice/register_red_reversal', {
      recordId: inv.id,
      params: {
        red_invoice_number: `CAN-RED-${++k}`, red_issue_date: new Date().toISOString().slice(0, 10), red_confirmation_number: `CAN-CF-${k}`,
        red_initiator: 'seller', red_confirmation_started_at: new Date().toISOString(), red_confirmation_status: 'not_needed',
      },
    });
    expect(registered.status, JSON.stringify(registered.body)).toBe(200);
    await settle(async () => expect(Number((await row('crm_sales_order', o.id)).invoiced_amount ?? 0)).toBe(0));
    const done = await cancel(o);
    expect(done.status, JSON.stringify(done.body)).toBe(200);
    for (const notice of await told(o)) {
      for (const part of [o.order_number, o.name, o.account, REASON, 'Cancel Rep', '0.00']) expect(text(notice)).toContain(part);
    }
    // One run, so one notice each; a later edit of the order adds none.
    expect((await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { description: 'Filed.' })).status).toBe(200);
    expect(await flowRuns(verify, 'sales_order_cancelled_notice', o.id)).toHaveLength(1);
  }, 120_000);

  it('adds up every invoice that counts, and a voided one no longer does', async () => {
    const o = await order(100_000);
    const paper = await invoice(o, 40_000, 'paper');
    const second = await invoice(o, 12_345.67, 'paper');
    await refused(await cancel(o), o, INVOICED('52,345.67'));
    for (const [inv, left] of [[paper, 12_345.67], [second, 0]] as const) {
      const voided = await send(finance.token, 'POST', 'actions/crm_invoice/void_invoice', {
        recordId: inv.id, params: { void_reason: 'Wrong title.', void_date: new Date().toISOString().slice(0, 10), copies_recovered: true },
      });
      expect(voided.status, JSON.stringify(voided.body)).toBe(200);
      await settle(async () => expect(Number((await row('crm_sales_order', o.id)).invoiced_amount ?? 0)).toBe(left));
      if (left > 0) await refused(await cancel(o), o, INVOICED('12,345.67'));
    }
    expect((await cancel(o)).status).toBe(200);
  }, 90_000);

  it('a Draft order with an issued invoice is held too', async () => {
    const o = await order(5_000, { status: 'draft' });
    await invoice(o, 700);
    await refused(await cancel(o), o, INVOICED('700.00'), 'draft');
  }, 60_000);

  it('the figure the rule reads cannot be written by the caller in the same save', async () => {
    const o = await order(5_000);
    await invoice(o, 700);
    for (const token of [rep.token, admin]) {
      const res = await send(token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled', cancel_reason: REASON, invoiced_amount: 0 });
      await refused(res, o, INVOICED('700.00'));
    }
  }, 60_000);

  it('a person who cannot open the invoice is refused with the same sentence and nothing else about it', async () => {
    const reader = await signUpPerson(verify, 'blind@cancel-order.test', { name: 'Blind Rep' });
    await blindGrant(reader);
    const o = await order(5_000, { owner_id: reader.id });
    await systemUpdate(verify, 'crm_account', { id: o.crm_account, owner_id: reader.id });
    const inv = await invoice(o, 700);
    const open = await send(reader.token, 'GET', `data/crm_invoice/${inv.id}`);
    expect(open.status, 'fixture: the invoice does not open').toBeGreaterThanOrEqual(403);
    const res = await cancel(o, REASON, reader.token);
    await refused(res, o, INVOICED('700.00'));
    for (const hidden of [inv.id, inv.invoice_number]) expect(JSON.stringify(res.body)).not.toContain(hidden);
  }, 60_000);
});

describe('who is told', () => {
  it('30,000 received, no invoice and a request still open: cancelled, and the notice names both', async () => {
    const o = await order(100_000);
    await verify.hooks.run('crm_payment', 'insert', { crm_sales_order: o.id, payment_date: new Date().toISOString().slice(0, 10), amount: 30_000 }, { as: admin });
    await settle(async () => expect(Number((await row('crm_sales_order', o.id)).received_amount)).toBe(30_000));
    const [billing] = await verify.seed('crm_billing_info', [{
      crm_account: o.crm_account, invoice_title: `Cancel Buyer ${k} Ltd.`, tax_id: `91310000CO${k}X`,
      default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
    }]);
    expect(billing).toBeTruthy();
    const numbers: string[] = [];
    for (let i = 0; i < 2; i++) {
      const made = await send(rep.token, 'POST', 'data/crm_invoice_request', { crm_sales_order: o.id });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const id = String(made.body.record?.id ?? made.body.id);
      const line = await send(rep.token, 'POST', 'data/crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Item', quantity: 1, unit_price: 1_130, tax_rate: 13 });
      expect(line.status, JSON.stringify(line.body)).toBe(201);
      // The second stays a draft, which is not open.
      if (i === 0) expect((await send(rep.token, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' })).status).toBe(200);
      numbers.push(String((await row('crm_invoice_request', id)).request_number));
    }
    const res = await cancel(o, 'Budget cut. <b>Call</b> & confirm.');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    for (const notice of await told(o)) {
      expect(text(notice)).toContain('30,000.00');
      expect(text(notice)).toContain(numbers[0]);
      expect(text(notice)).not.toContain(numbers[1]);
      expect(text(notice)).toContain('Budget cut.');
    }
  }, 90_000);

  it('a cancelled Draft, and an order that never was Confirmed, tell nobody', async () => {
    const o = await order(1_000, { status: 'draft' });
    expect((await cancel(o)).status).toBe(200);
    const historic = await systemInsert(verify, 'crm_sales_order', { name: `Imported ${++k}`, crm_account: o.crm_account, status: 'cancelled' });
    // The trim flow runs on the same save, so its end says the save's flows ran.
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', o.id)).toHaveLength(1));
    expect(await flowRuns(verify, 'sales_order_cancelled_notice', o.id)).toEqual([]);
    expect(await flowRuns(verify, 'sales_order_cancelled_notice', String(historic.id))).toEqual([]);
  }, 60_000);
});

describe('with the Order to Cash module disabled', () => {
  const PKG = 'packages/app.objectstack.hotcrm.o2c';
  it('the reason is still asked, and nothing about invoices is', async () => {
    const o = await order(5_000);
    await invoice(o, 700);
    expect((await send(admin, 'PATCH', `${PKG}/disable`)).status).toBe(200);
    try {
      await refused(await send(rep.token, 'PATCH', `data/crm_sales_order/${o.id}`, { status: 'cancelled' }), o, NO_REASON);
      const res = await cancel(o);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
    } finally {
      expect((await send(admin, 'PATCH', `${PKG}/enable`)).status).toBe(200);
    }
  }, 120_000);
});

/** Edit on orders and accounts, nothing on invoices: an administrator's own permission set. */
async function blindGrant(who: Person): Promise<void> {
  const own = { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false };
  await ensureProbePackage(verify, admin);
  const res = await send(admin, 'PUT', `meta/permission/cancel_blind_rep?package=${PROBE_PACKAGE}`, {
    name: 'cancel_blind_rep', label: 'Blind Rep', objects: { crm_account: own, crm_sales_order: own },
  });
  expect(res.status, JSON.stringify(res.body)).toBeLessThan(300);
  await verify.seed('sys_user_permission_set', [{ user_id: who.id, permission_set: 'cancel_blind_rep' }]);
}
