// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Invoicing 12 (hotcrm#3077, part of #3050), on the booted app: who is told
 * about a red reversal request, as #3060 tells about an invoice request.
 *
 * - **Approved** (`invoice_reversal_approval`) — everyone holding Accounts
 *   Receivable in the request's organization is told, with the invoice and
 *   the amount; the requester is not.
 * - **Rejected** at any level — the requester is told, with the approver's
 *   comment; Accounts Receivable is not.
 * - **Registered** (Register Red Reversal, `invoice_reversal_registered_notice`)
 *   — the requester is told, with the original and the red invoice.
 * - **Recalled** — nobody.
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
  finance = await signUpPerson(verify, 'ar1@o2c-reversal-notices.test', {
    name: 'AR One', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  finance2 = await signUpPerson(verify, 'ar2@o2c-reversal-notices.test', {
    name: 'AR Two', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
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

const person = (name: string, extra: { positions?: string[]; permissionSets?: string[] } = {}): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@o2c-reversal-notices.test`, {
    name, positions: extra.positions ?? ['crm_sales_rep'], permissionSets: extra.permissionSets ?? ['sales_rep'],
  });

const pending = async (object: string, id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).find((r) => r.status === 'pending');
const decide = async (who: Person, object: string, id: string, action: 'approve' | 'reject' | 'recall', comment = `${action} in test.`): Promise<void> => {
  const open = await settle(async () => {
    const p = await pending(object, id);
    expect(p, `an open approval step on ${id}`).toBeTruthy();
    return p!;
  });
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(object, id))?.id).not.toBe(open.id));
};

/** An e-invoice of `amount` registered for `rep` through an approved invoice request (the rep has no manager then). */
const issued = async (rep: Person, amount = 1_130): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Reversal Notice Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Reversal Notice Buyer ${k} Ltd.`, tax_id: `91310000RN${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  // Confirmed: a request is submitted only on a confirmed order (hotcrm#3146).
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Reversal Notice Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: 10_000,
  }]);
  const created = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  const request = String(created.body.record?.id ?? created.body.id);
  const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: request, item_name: `Item ${k}`, quantity: 1, unit_price: amount, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(rep, 'PATCH', `data/crm_invoice_request/${request}`, { status: 'in_approval' })).status).toBe(200);
  await decide(finance, 'crm_invoice_request', request, 'approve');
  await settle(async () => expect((await row('crm_invoice_request', request)).status).toBe('to_invoice'));
  const reg = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
    recordId: request,
    params: { invoice_number: `RN-INV-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
  });
  expect(reg.status, JSON.stringify(reg.body)).toBe(200);
  const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: request });
  expect(invoice, 'the registered invoice').toBeTruthy();
  return invoice!;
};

/** A red reversal request of `rep`'s on `invoice`, In Approval. */
const reversal = async (rep: Person, invoice: Rec): Promise<Rec> => {
  const res = await send(rep, 'POST', 'actions/crm_invoice/request_red_reversal', {
    recordId: invoice.id, params: { reason: 'wrong_invoice', description: 'The title was wrong.' },
  });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  const [made] = await verify.rows('crm_invoice_reversal', { crm_invoice: invoice.id });
  expect(made, 'the red reversal request').toBeTruthy();
  return made!;
};
const statusOf = async (id: string): Promise<string> => String((await row('crm_invoice_reversal', id)).status);

/** The inbox notices of `topic` that point at `url`. */
const inbox = async (topic: string, url: string): Promise<Rec[]> =>
  (await verify.rows('sys_inbox_message', { topic })).filter((r) => r.action_url === url);
const recipients = (rows: Rec[]): string[] => [...new Set(rows.map((r) => String(r.user_id)))].sort();
const text = (r: Rec): string => `${r.title ?? ''} ${r.body_md ?? ''}`;
const TOPICS = ['invoice_reversal_approved', 'invoice_reversal_rejected', 'invoice_reversal_registered'];

describe('who is told about a red reversal request — invoice_reversal_approval, invoice_reversal_registered_notice (#3077)', () => {
  it('approved: everyone in Accounts Receivable is told which invoice and how much; the requester is not', async () => {
    const rep = await person('Approved Reversal Rep');
    const invoice = await issued(rep, 1_130);
    const req = await reversal(rep, invoice);
    // No manager: Accounts Receivable decides alone.
    await decide(finance, 'crm_invoice_reversal', req.id, 'approve');
    await settle(async () => expect(await statusOf(req.id)).toBe('approved'));
    const told = await settle(async () => {
      const rows = await inbox('invoice_reversal_approved', `/crm_invoice_reversal/${req.id}`);
      expect(recipients(rows)).toEqual([finance.id, finance2.id].sort());
      return rows;
    });
    expect(told).toHaveLength(2);
    expect(String(told[0]!.title ?? told[0]!.subject ?? ''), 'the request and the invoice are named')
      .toMatch(new RegExp(`${req.reversal_number}.*${invoice.invoice_number}`));
    expect(text(told[0]!), 'the amount').toContain('1,130.00');
    expect(recipients(told)).not.toContain(rep.id);
    expect(await inbox('invoice_reversal_rejected', `/crm_invoice_reversal/${req.id}`)).toEqual([]);
  });

  it('rejected by the manager: the requester is told, with the comment; nobody in Accounts Receivable is', async () => {
    const manager = await person('Rejecting Reversal Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('Rejected Reversal Rep');
    const invoice = await issued(rep);
    await systemUpdate(verify, 'sys_user', { id: rep.id, manager_id: manager.id });
    const req = await reversal(rep, invoice);
    await decide(manager, 'crm_invoice_reversal', req.id, 'reject', 'The buyer has not returned the goods.');
    await settle(async () => expect(await statusOf(req.id)).toBe('rejected'));
    const told = await settle(async () => {
      const rows = await inbox('invoice_reversal_rejected', `/crm_invoice_reversal/${req.id}`);
      expect(recipients(rows)).toEqual([rep.id]);
      return rows;
    });
    expect(told).toHaveLength(1);
    expect(text(told[0]!), 'the approver\'s comment').toContain('The buyer has not returned the goods.');
    expect(String(told[0]!.title ?? told[0]!.subject ?? '')).toContain(String(invoice.invoice_number));
    expect(await inbox('invoice_reversal_approved', `/crm_invoice_reversal/${req.id}`)).toEqual([]);
  });

  it('rejected by Accounts Receivable, the last level: the requester is told, with that comment', async () => {
    const rep = await person('Finance Rejected Reversal Rep');
    const invoice = await issued(rep);
    const req = await reversal(rep, invoice);
    await decide(finance, 'crm_invoice_reversal', req.id, 'reject', 'Issue a sales allowance instead.');
    await settle(async () => expect(await statusOf(req.id)).toBe('rejected'));
    const told = await settle(async () => {
      const rows = await inbox('invoice_reversal_rejected', `/crm_invoice_reversal/${req.id}`);
      expect(recipients(rows)).toEqual([rep.id]);
      return rows;
    });
    expect(text(told[0]!)).toContain('Issue a sales allowance instead.');
  });

  it('recalled by the requester: nobody is told', async () => {
    const rep = await person('Recalling Reversal Rep');
    const invoice = await issued(rep);
    const req = await reversal(rep, invoice);
    await decide(rep, 'crm_invoice_reversal', req.id, 'recall');
    await settle(async () => expect(await statusOf(req.id)).toBe('withdrawn'));
    // The recall's run has ended once the status is written; give a stray
    // notice the same window the others are given, then read none.
    await new Promise((r) => setTimeout(r, 1_000));
    for (const topic of TOPICS) {
      expect(await inbox(topic, `/crm_invoice_reversal/${req.id}`), topic).toEqual([]);
    }
  });

  it('registered: the requester is told once, with the original and the red invoice', async () => {
    const rep = await person('Registered Reversal Rep');
    const invoice = await issued(rep);
    const req = await reversal(rep, invoice);
    await decide(finance, 'crm_invoice_reversal', req.id, 'approve');
    await settle(async () => expect(await statusOf(req.id)).toBe('approved'));
    const red = `RN-RED-${++k}`;
    const res = await send(finance, 'POST', 'actions/crm_invoice/register_red_reversal', {
      recordId: invoice.id,
      params: {
        red_invoice_number: red, red_issue_date: '2026-12-22', red_confirmation_number: `RN-CF-${k}`,
        red_initiator: 'seller', red_confirmation_started_at: '2026-12-21T09:00:00.000Z', red_confirmation_status: 'not_needed',
      },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await settle(async () => expect(await statusOf(req.id)).toBe('registered'));
    const told = await settle(async () => {
      const rows = await inbox('invoice_reversal_registered', `/crm_invoice_reversal/${req.id}`);
      expect(recipients(rows)).toEqual([rep.id]);
      return rows;
    });
    expect(told).toHaveLength(1);
    expect(String(told[0]!.title ?? told[0]!.subject ?? ''), 'both invoices are named')
      .toMatch(new RegExp(`${invoice.invoice_number}.*${red}`));
  });
});
