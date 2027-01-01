// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { servedApp } from './helpers/composed-stack';
import { dialogOffers } from './helpers/record-dialog';
import { CancelInvoiceRequestAction } from '../src/o2c/actions/invoice_request.actions';
import { zhCN } from '../src/o2c/translations/zh-CN';

/**
 * Invoicing and red reversal small fixes (hotcrm#3142), on the booted app.
 *
 * - **Other** is the last red reversal reason; with it, Description is
 *   required — on Request Red Reversal and on every other door.
 * - **No Status on New**, on the invoice request and the red reversal
 *   request: their steps move it.
 * - **No New on a red reversal list**: a request starts from Request Red
 *   Reversal on the invoice. **My Red Reversal Requests** lists the reader's
 *   own, under Invoicing and Collection in the Sales app (#3260; My Work before).
 * - **The cancel dialog** reads Cancel Request and Back; **no Edit** on a
 *   cancelled invoice request.
 * - **The contract pickers** on the invoice request and the invoice list the
 *   account's contracts.
 * - **An invoice line is named by its rate**, `13%`, not `13`.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  finance = await signUpPerson(verify, 'ar@o2c-small-fixes.test', {
    name: 'AR Accountant', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person | string, method: 'POST' | 'PATCH', path: string, doc?: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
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
const objectDef = (name: string): Rec => verify.metadata.items<Rec>('object').find((o) => o.name === name)!;
const holds = (predicate: unknown, record: Rec): boolean => {
  const result = ExpressionEngine.evaluate<boolean>(predicate as never, { record } as never);
  expect(result.ok, JSON.stringify(result)).toBe(true);
  return (result as Rec).value === true;
};

/** A rep with no manager, so finance decides their requests alone. */
const rep = (): Promise<Person> =>
  signUpPerson(verify, `rep.${++k}@o2c-small-fixes.test`, { name: `Rep ${k}`, positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });

/** One e-invoice of `amount` at 13 %, registered through an approved invoice request of `who`'s. */
const issued = async (who: Person, amount = 1_130): Promise<{ request: string; invoice: Rec }> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Small Fixes Account ${++k}`, type: 'customer', industry: 'technology', owner_id: who.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Small Fixes Buyer ${k} Ltd.`, tax_id: `91310000SF${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Small Fixes Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: who.id, subtotal: 10_000,
  }]);
  const created = await send(who, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const request = String(created.body.record?.id ?? created.body.id);
  const line = await send(who, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: request, item_name: `Item ${k}`, quantity: 1, unit_price: amount, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(who, 'PATCH', `data/crm_invoice_request/${request}`, { status: 'in_approval' })).status).toBe(200);
  const open = await settle(async () => {
    const pending = (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: request }))
      .find((r) => r.status === 'pending');
    expect(pending).toBeTruthy();
    return pending!;
  });
  expect((await send(finance, 'POST', `approvals/requests/${open.id}/approve`, { comment: 'ok' })).status).toBe(200);
  await settle(async () => expect((await row('crm_invoice_request', request)).status).toBe('to_invoice'));
  const reg = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
    recordId: request,
    params: { invoice_number: `SF-INV-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
  });
  expect(reg.status, JSON.stringify(reg.body)).toBe(200);
  const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: request });
  return { request, invoice: invoice! };
};

/** A Draft invoice request of `who`'s on a new order of theirs. */
const draftRequest = async (who: Person): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{ name: `Draft Account ${++k}`, type: 'customer', industry: 'technology', owner_id: who.id }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Draft Order ${k}`, crm_account: account!.id, status: 'draft', owner_id: who.id, subtotal: 1_000,
  }]);
  const created = await send(who, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  return String(created.body.record?.id ?? created.body.id);
};

const requestReversal = (who: Person, invoiceId: string, params: Rec, locale?: string) =>
  send(who, 'POST', 'actions/crm_invoice/request_red_reversal', { recordId: invoiceId, params }, locale);
const reversalsOf = (invoiceId: string): Promise<Rec[]> => verify.rows('crm_invoice_reversal', { crm_invoice: invoiceId });

describe('Other as a red reversal reason, with a required Description (#3142)', () => {
  let who: Person;
  beforeAll(async () => { who = await rep(); }, 60_000);

  it('Other is the last reason, so the Request Red Reversal dialog offers it last', () => {
    const reasons = (objectDef('crm_invoice_reversal').fields.reason.options as Rec[]).map((o) => o.value);
    expect(reasons).toEqual(['wrong_invoice', 'goods_returned', 'service_stopped', 'sales_allowance', 'other']);
    expect(zhCN.objects!.crm_invoice_reversal!.fields!.reason!.options).toMatchObject({ other: '其他' });
  });

  it('Other with no Description is refused on Request Red Reversal, and nothing is made', async () => {
    const { invoice } = await issued(who);
    const res = await requestReversal(who, invoice.id, { reason: 'other' });
    expect(res.status, JSON.stringify(res.body)).not.toBe(200);
    expect(JSON.stringify(res.body)).toMatch(/description/i);
    expect(await reversalsOf(invoice.id)).toHaveLength(0);
    expect((await row('crm_invoice', invoice.id)).status).toBe('issued');
  });

  it('Other is refused at REST too without a Description, with the 400 VALIDATION_FAILED envelope', async () => {
    const { invoice } = await issued(who);
    const direct = await send(who, 'POST', 'data/crm_invoice_reversal', { crm_invoice: invoice.id, reason: 'other' });
    expect(direct.status, JSON.stringify(direct.body)).toBe(400);
    expect(direct.body.code ?? direct.body.error?.code).toBe('VALIDATION_FAILED');
    expect(await reversalsOf(invoice.id)).toHaveLength(0);
  });

  it('Other with a Description is made, In Approval, as any other reason', async () => {
    const { invoice } = await issued(who);
    const res = await requestReversal(who, invoice.id, { reason: 'other', description: 'The buyer merged with another company.' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [made] = await reversalsOf(invoice.id);
    expect({ reason: made?.reason, status: made?.status }).toEqual({ reason: 'other', status: 'in_approval' });
  });

  it('the other reasons still need no Description', async () => {
    const { invoice } = await issued(who);
    expect((await requestReversal(who, invoice.id, { reason: 'goods_returned' })).status).toBe(200);
    expect(await reversalsOf(invoice.id)).toHaveLength(1);
  });
});

describe('no Status on New; the steps move it (#3142)', () => {
  it.each(['crm_invoice_request', 'crm_invoice_reversal'])('%s: Status is offered on no New or Edit form, and stays required', (name) => {
    const status = objectDef(name).fields.status;
    expect(dialogOffers('status', status, 'create')).toBe(false);
    expect(dialogOffers('status', status, 'edit')).toBe(false);
    expect(status.required).toBe(true);
  });

  it('a new invoice request is still born Draft, its status written by no form', async () => {
    const who = await rep();
    const { request } = await issued(who);
    expect((await row('crm_invoice_request', await draftRequest(who))).status).toBe('draft');
    // …and the steps still write it.
    expect((await row('crm_invoice_request', request)).status).toBe('invoiced');
  });
});

describe('red reversal lists: no New, and My Red Reversal Requests (#3142)', () => {
  it('no list of red reversal requests offers New, the invoice\'s tab included', () => {
    expect(objectDef('crm_invoice_reversal').userActions?.create).toBe(false);
  });

  it('My Red Reversal Requests lists the reader\'s own requests', () => {
    const list = verify.metadata.items<Rec>('view')
      .flatMap((v) => Object.values((v.listViews ?? {}) as Rec) as Rec[])
      .find((v) => v.name === 'my_invoice_reversals');
    expect(list?.data?.object).toBe('crm_invoice_reversal');
    expect(list?.filter).toEqual([{ field: 'requested_by', operator: 'equals', value: '{current_user_id}' }]);
  });

  it('is under Invoicing and Collection in the Sales app, after the reader\'s invoice requests (#3260)', () => {
    const work = (servedApp('crm_enterprise').navigation as Rec[]).find((n) => n.id === 'group_collection_plan')!;
    const ids = (work.children as Rec[]).map((c) => c.id);
    expect(ids.slice(-3)).toEqual(['nav_my_invoice_requests', 'nav_invoice_requests_to_approve', 'nav_my_invoice_reversals']);
    expect((work.children as Rec[]).at(-1)).toMatchObject({ objectName: 'crm_invoice_reversal', viewName: 'my_invoice_reversals' });
    expect(zhCN.apps!.crm_enterprise!.navigation!.nav_my_invoice_reversals).toEqual({ label: '我的红冲申请' });
  });
});

describe('cancelling an invoice request (#3142)', () => {
  it('the confirm dialog reads Cancel Request and Back', () => {
    // The confirm button is the action's label.
    expect({ label: CancelInvoiceRequestAction.label, cancelText: CancelInvoiceRequestAction.cancelText })
      .toEqual({ label: 'Cancel Request', cancelText: 'Back' });
    expect(zhCN.objects!.crm_invoice_request!._actions!.cancel_invoice_request).toMatchObject({ label: '取消申请', cancelText: '返回' });
  });

  it('a cancelled request offers no Edit; an open one still does', async () => {
    const edit = objectDef('crm_invoice_request').userActions?.edit;
    expect(holds(edit.visibleWhen, { status: 'cancelled' })).toBe(false);
    for (const status of ['draft', 'rejected', 'withdrawn', 'in_approval', 'to_invoice']) {
      expect(holds(edit.visibleWhen, { status }), status).toBe(true);
    }
    expect(holds(edit.visibleWhen, {}), 'the page\'s first render').toBe(true);

    // The record the predicate reads: the requester's Cancel Request.
    const who = await rep();
    const id = await draftRequest(who);
    const cancel = await send(who, 'POST', 'actions/crm_invoice_request/cancel_invoice_request', { recordId: id });
    expect(cancel.status, JSON.stringify(cancel.body)).toBe(200);
    const cancelled = await row('crm_invoice_request', id);
    expect(cancelled.status).toBe('cancelled');
    expect(holds(edit.visibleWhen, cancelled)).toBe(false);
  });
});

describe('the contract pickers list the account\'s contracts (#3142)', () => {
  it.each(['crm_invoice_request', 'crm_invoice'])('%s: Contract depends on Account', (name) => {
    expect(objectDef(name).fields.crm_contract.dependsOn).toEqual(['crm_account']);
  });
});

describe('an invoice line is named by its rate (#3142)', () => {
  it('a registered invoice\'s 13 % line is named 13%, and the name follows a rate change', async () => {
    const who = await rep();
    const { invoice } = await issued(who);
    const [line] = await verify.rows('crm_invoice_line', { crm_invoice: invoice.id });
    expect(Number(line?.tax_rate)).toBe(13);
    expect(line?.line_title).toBe('13%');
    expect(objectDef('crm_invoice_line').nameField).toBe('line_title');
    const res = await send(finance, 'PATCH', `data/crm_invoice_line/${line!.id}`, { tax_rate: 9 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await row('crm_invoice_line', line!.id)).line_title).toBe('9%');
  });
});
