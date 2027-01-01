// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * A request rejected and then cancelled shows one badge, Cancelled
 * (hotcrm#3227). Before, its header read Cancelled and Rejected side by side:
 * the request's status, and the approval's last verdict beside it.
 *
 * The console draws that approval badge from the record's latest approval
 * request, and leaves a Rejected one out when the record is in a state its
 * object lists in `closedStates` (the record header of
 * `@objectstack/console`). So the fix is one declaration on the object,
 * `closedStates: { status: ['cancelled'] }`, and what is pinned here, on the
 * booted app, is what the console reads to decide:
 *
 *   - the declaration as the registry serves it: Cancelled is closed, and no
 *     status a request is decided or worked in is;
 *   - rejected then cancelled: the latest approval request still reads
 *     rejected (the Approvals tab keeps the history) and the request's status
 *     is a closed one, so the header shows Cancelled with the console's
 *     Locked mark beside it and no Rejected badge (seen in a browser on the
 *     booted app, 2026-12-31);
 *   - a request In Approval keeps its pending approval request, and its
 *     status is not closed: it still shows In Approval;
 *   - the lock that comes with a closed state: a cancelled request is refused
 *     to a person's write, an administrator's included (409 RECORD_LOCKED).
 *
 * Every write a person makes is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let rep: Person;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-request-one-badge.test', { name: 'Badge Rep', permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, 'fin@o2c-invoice-request-one-badge.test', {
    name: 'Badge Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const send = async (token: string, method: 'POST' | 'PATCH' | 'DELETE', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const settledStatus = (id: string, status: string): Promise<void> =>
  vi.waitFor(async () => expect((await row('crm_invoice_request', id)).status).toBe(status), { timeout: 15_000, interval: 100 });
const approvalsOf = (id: string): Promise<Rec[]> =>
  verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id });

/** A Draft request of the rep's with one line, submitted. */
const submitted = async (): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Badge Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Badge Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: 1_000_000,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Badge Buyer ${k} Ltd.`, tax_id: `91310000BB${k}X`,
    billing_address: `${k} Buyer Road`, billing_phone: `021-${k}`, bank_name: 'Bank of Somewhere', bank_account: `6222${k}`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', receiving_email: `ap${k}@buyer.test`, is_default: true,
  }]);
  const made = await send(rep.token, 'POST', 'crm_invoice_request', { crm_sales_order: order!.id });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const id = String(made.body.record?.id ?? made.body.id);
  const line = await send(rep.token, 'POST', 'crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Item ${k}`, quantity: 1, unit_price: 100, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(rep.token, 'PATCH', `crm_invoice_request/${id}`, { status: 'in_approval' })).status).toBe(200);
  await settledStatus(id, 'in_approval');
  return id;
};

/** Accounts Receivable rejects the request's open step (the rep has no manager). */
const reject = async (id: string): Promise<void> => {
  const open = await vi.waitFor(async () => {
    const [r] = await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id, status: 'pending' });
    expect(r, `an open approval step on ${id}`).toBeTruthy();
    return r!;
  }, { timeout: 15_000, interval: 100 });
  const res = await verify.apiAs(finance.token, 'POST', `/approvals/requests/${open.id}/reject`, { comment: 'Wrong tax id.' });
  expect(res.status, await res.clone().text()).toBe(200);
  await settledStatus(id, 'rejected');
};

/** Whether the record's status is one its object declares closed, as the console reads it. */
const closedNow = (record: Rec): boolean => {
  const closed = (verify.metadata.object('crm_invoice_request') as Rec | undefined)?.closedStates as Record<string, string[]> | undefined;
  return Object.entries(closed ?? {}).some(([field, values]) => values.includes(String(record[field])));
};

describe('invoice request header: one badge (hotcrm#3227)', () => {
  it('the registry serves Cancelled as the one closed status', () => {
    const served = (verify.metadata.object('crm_invoice_request') as Rec | undefined)?.closedStates;
    expect(served).toEqual({ status: ['cancelled'] });
  });

  it('rejected then cancelled: the status is closed, the rejection stays in the approval history', async () => {
    const id = await submitted();
    await reject(id);
    // Rejected, not yet cancelled: not closed, the request is corrected and sent again.
    expect(closedNow(await row('crm_invoice_request', id))).toBe(false);
    expect((await send(rep.token, 'PATCH', `crm_invoice_request/${id}`, { status: 'cancelled' })).status).toBe(200);
    const request = await row('crm_invoice_request', id);
    expect(request.status).toBe('cancelled');
    expect(closedNow(request), 'a closed status: the console draws no Rejected badge beside it').toBe(true);
    const history = await approvalsOf(id);
    expect(history.map((r) => r.status), 'the Approvals tab keeps the rejection').toContain('rejected');
  }, 60_000);

  it('a request In Approval is not closed and keeps its pending step', async () => {
    const id = await submitted();
    const request = await row('crm_invoice_request', id);
    expect(closedNow(request)).toBe(false);
    await vi.waitFor(async () => expect((await approvalsOf(id)).map((r) => r.status)).toContain('pending'), { timeout: 15_000, interval: 100 });
  }, 60_000);

  it('a cancelled request is refused a person\'s write, an administrator\'s included', async () => {
    const id = await submitted();
    await reject(id);
    expect((await send(rep.token, 'PATCH', `crm_invoice_request/${id}`, { status: 'cancelled' })).status).toBe(200);
    const token = await verify.signIn();
    for (const [method, doc] of [['PATCH', { mailing_address: 'Changed after cancel' }], ['DELETE', undefined]] as const) {
      const res = await send(token, method, `crm_invoice_request/${id}`, doc);
      expect(res.status, `${method} ${JSON.stringify(res.body)}`).toBe(409);
      expect(JSON.stringify(res.body)).toContain('RECORD_LOCKED');
    }
    expect((await row('crm_invoice_request', id)).status).toBe('cancelled');
  }, 60_000);
});
