// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { O2cApp } from '../src/o2c/apps/o2c.app';

/**
 * Invoicing 11 (hotcrm#3075, part of #3050, follow-up to #3059), on the
 * booted app: **Reversals to Register**, finance's queue of the red reversal
 * requests that are Approved and whose red invoice is still to register.
 *
 * The list is read the way the console reads it: the shipped view's filter
 * and sort, taken from the booted app's metadata, sent to the data API as
 * Accounts Receivable. An approved request is listed, oldest approval first;
 * Register Red Reversal takes it off; In Approval, Rejected and Withdrawn
 * requests are never listed.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let finance: Person;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  finance = await signUpPerson(verify, 'ar@o2c-reversals-to-register.test', {
    name: 'AR Accountant', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  // No manager: Accounts Receivable decides each request alone.
  rep = await signUpPerson(verify, 'rep@o2c-reversals-to-register.test', {
    name: 'Reversing Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

const pending = async (object: string, id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).find((r) => r.status === 'pending');
const decide = async (who: Person, object: string, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await settle(async () => {
    const p = await pending(object, id);
    expect(p, `an open approval step on ${id}`).toBeTruthy();
    return p!;
  });
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(object, id))?.id).not.toBe(open.id));
};

/** An Issued e-invoice of the rep's, registered through an approved invoice request. */
const issuedInvoice = async (): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{
    name: `To Register Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `To Register Buyer ${k} Ltd.`, tax_id: `91310000TR${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `To Register Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: 10_000,
  }]);
  const created = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const request = String(created.body.record?.id ?? created.body.id);
  const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: request, item_name: `Item ${k}`, quantity: 1, unit_price: 1_130, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(rep, 'PATCH', `data/crm_invoice_request/${request}`, { status: 'in_approval' })).status).toBe(200);
  await decide(finance, 'crm_invoice_request', request, 'approve');
  await settle(async () => expect((await row('crm_invoice_request', request)).status).toBe('to_invoice'));
  const reg = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
    recordId: request,
    params: { invoice_number: `TR-INV-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
  });
  expect(reg.status, JSON.stringify(reg.body)).toBe(200);
  const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: request });
  return String(invoice!.id);
};

/** A red reversal request on a new issued invoice, left in `status`. */
const reversal = async (status: 'in_approval' | 'approved' | 'rejected' | 'withdrawn'): Promise<{ id: string; invoice: string }> => {
  const invoice = await issuedInvoice();
  const res = await send(rep, 'POST', 'actions/crm_invoice/request_red_reversal', {
    recordId: invoice, params: { reason: 'wrong_invoice', description: 'The title was wrong.' },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const [made] = await verify.rows('crm_invoice_reversal', { crm_invoice: invoice });
  const id = String(made!.id);
  if (status === 'approved') await decide(finance, 'crm_invoice_reversal', id, 'approve');
  if (status === 'rejected') await decide(finance, 'crm_invoice_reversal', id, 'reject');
  if (status === 'withdrawn') await decide(rep, 'crm_invoice_reversal', id, 'recall');
  await settle(async () => expect((await row('crm_invoice_reversal', id)).status).toBe(status));
  return { id, invoice };
};

/** The shipped list view, as the booted app serves it. */
const shippedView = (): Rec => {
  const views = verify.metadata.items<Rec>('view')
    .flatMap((v) => [v.list, ...Object.values((v.listViews ?? {}) as Rec)].filter(Boolean) as Rec[]);
  const view = views.find((v) => v.name === 'reversals_to_register');
  expect(view, 'the booted app serves Reversals to Register').toBeTruthy();
  return view!;
};

/**
 * The view's rows as `who` reads them: its filter rules and sort sent to the
 * data API. Only the `equals` rule is spelled here; any other rule fails the
 * test rather than be read loosely.
 */
const listed = async (who: Person): Promise<string[]> => {
  const view = shippedView();
  const where: Rec = {};
  for (const rule of (view.filter ?? []) as Rec[]) {
    expect(rule.operator, `rule on ${rule.field}`).toBe('equals');
    where[rule.field] = rule.value;
  }
  const sort = ((view.sort ?? []) as Rec[]).map((s) => (s.order === 'desc' ? `-${s.field}` : s.field)).join(',');
  const res = await verify.apiAs(who.token, 'GET',
    `/data/crm_invoice_reversal?filter=${encodeURIComponent(JSON.stringify(where))}${sort ? `&sort=${sort}` : ''}&top=500`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as Rec;
  return ((body.records ?? body.data?.records ?? body.data ?? []) as Rec[]).map((r) => String(r.id));
};

describe('Reversals to Register — finance\'s queue of approved red reversals (#3075)', () => {
  let inApproval: { id: string; invoice: string };
  let first: { id: string; invoice: string };
  let second: { id: string; invoice: string };
  let rejected: { id: string; invoice: string };
  let withdrawn: { id: string; invoice: string };

  beforeAll(async () => {
    first = await reversal('approved');
    inApproval = await reversal('in_approval');
    rejected = await reversal('rejected');
    withdrawn = await reversal('withdrawn');
    second = await reversal('approved');
  }, 180_000);

  it('lists the approved requests for Accounts Receivable, oldest approval first; In Approval, Rejected and Withdrawn are not listed', async () => {
    const ids = (await listed(finance)).filter((id) =>
      [first.id, second.id, inApproval.id, rejected.id, withdrawn.id].includes(id));
    expect(ids).toEqual([first.id, second.id]);
  });

  it('Register Red Reversal takes a request off the list', async () => {
    const res = await send(finance, 'POST', 'actions/crm_invoice/register_red_reversal', {
      recordId: first.invoice,
      params: {
        red_invoice_number: `RED-TR-${++k}`, red_issue_date: '2026-12-22', red_confirmation_number: `CF-TR-${k}`,
        red_initiator: 'seller', red_confirmation_started_at: '2026-12-21T09:00:00.000Z', red_confirmation_status: 'not_needed',
      },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await settle(async () => expect((await row('crm_invoice_reversal', first.id)).status).toBe('registered'));
    const ids = await listed(finance);
    expect(ids).not.toContain(first.id);
    expect(ids).toContain(second.id);
  });

  it('is placed in Order to Cash beside the invoice request queues', () => {
    const group = (O2cApp.navigation as Rec[]).find((g) => g.id === 'group_invoice_requests')!;
    const children = (group.children as Rec[]).map((c) => c.id);
    expect(children.slice(0, 3)).toEqual(['nav_invoice_requests_to_invoice', 'nav_billing_info_to_verify', 'nav_reversals_to_register']);
    expect((group.children as Rec[]).find((c) => c.id === 'nav_reversals_to_register'))
      .toMatchObject({ objectName: 'crm_invoice_reversal', viewName: 'reversals_to_register' });
  });
});
