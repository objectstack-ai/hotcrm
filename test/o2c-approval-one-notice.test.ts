// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { InvoiceRequestApprovalFlow } from '../src/o2c/flows/invoice-request-approval.flow';
import { InvoiceReversalApprovalFlow } from '../src/o2c/flows/invoice-reversal-approval.flow';
import { hotcrmStack, signUpPerson, settleNotificationDeliveries, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * hotcrm#3228: the requester of an invoice request or a red reversal request
 * hears of each approval outcome once.
 *
 * Measured on 19.1.0-next.20261229.1 before this change, in the console: a
 * rejected request left its requester two inbox notices about the one event,
 * the platform's `approval.rejected` (`ApprovalNotifier.notifyDecisionOutcome`,
 * `@objectstack/plugin-approvals`, to the request's submitter) and the flow's
 * own `invoice_request_rejected` / `invoice_reversal_rejected` with the
 * approver's comment and what to do next.
 *
 * The approval steps of both flows now say `outcomeNotice: 'flow_on_reject'`:
 *
 * - **Rejected** — the flow's notice alone;
 * - **Approved** — the platform's `approval.approved` alone: the flow's
 *   approved notice goes to Accounts Receivable, not to the requester.
 *
 * Take `outcomeNotice` off `review()` and the two rejection cases go red (two
 * notices); set it to `'flow'` and the two approval cases do (none).
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  finance = await signUpPerson(verify, 'ar@o2c-approval-one-notice.test', {
    name: 'One Notice AR', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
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
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@o2c-approval-one-notice.test`, {
    name, positions: extra.positions ?? ['crm_sales_rep'], permissionSets: extra.permissionSets ?? ['sales_rep'],
  });

const pending = async (object: string, id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).find((r) => r.status === 'pending');
const decide = async (who: Person, object: string, id: string, action: 'approve' | 'reject', comment: string): Promise<void> => {
  const open = await settle(async () => {
    const p = await pending(object, id);
    expect(p, `an open approval step on ${id}`).toBeTruthy();
    return p!;
  });
  await settleNotificationDeliveries(verify, async () => {
    const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
  });
  await settle(async () => expect((await pending(object, id))?.id).not.toBe(open.id));
};

/**
 * The inbox topics `userId` was sent about record `id` of `object`: the
 * flow's notices link the record, the platform's link one of its approval
 * requests.
 */
const inboxTopics = async (userId: string, object: string, id: string): Promise<string[]> => {
  const requests = (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).map((r) => String(r.id));
  return (await verify.rows('sys_notification_delivery', { recipient_id: userId, channel: 'inbox' }))
    .filter((d) => {
      const url = String(d.payload?.actionUrl ?? '');
      return url === `/${object}/${id}` || requests.some((r) => url.endsWith(`request=${r}`));
    })
    .map((d) => String(d.topic))
    .filter((t) => t !== 'approval.requested')
    .sort();
};

/** A submitted invoice request of `rep`'s, one line of 1,130 at 13 %, on a confirmed order of a new account. */
const submittedRequest = async (rep: Person): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{
    name: `One Notice Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `One Notice Buyer ${k} Ltd.`, tax_id: `91310000ON${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `One Notice Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: 5_000,
  }]);
  const res = await send(rep, 'POST', 'data/crm_invoice_request', { crm_sales_order: order!.id });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  const line = await send(rep, 'POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Item ${k}`, quantity: 1, unit_price: 1_130, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  expect((await send(rep, 'PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' })).status).toBe(200);
  return id;
};

/** A red reversal request of `rep`'s on an invoice registered through an approved invoice request. */
const requestedReversal = async (rep: Person): Promise<string> => {
  const request = await submittedRequest(rep);
  await decide(finance, 'crm_invoice_request', request, 'approve', 'Billing details checked.');
  await settle(async () => expect((await row('crm_invoice_request', request)).status).toBe('to_invoice'));
  const reg = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
    recordId: request,
    params: { invoice_number: `ON-INV-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
  });
  expect(reg.status, JSON.stringify(reg.body)).toBe(200);
  const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: request });
  const asked = await send(rep, 'POST', 'actions/crm_invoice/request_red_reversal', {
    recordId: invoice!.id, params: { reason: 'wrong_invoice', description: 'The title was wrong.' },
  });
  expect(asked.status, JSON.stringify(asked.body)).toBe(200);
  const [reversal] = await verify.rows('crm_invoice_reversal', { crm_invoice: invoice!.id });
  return String(reversal!.id);
};

describe('the approval steps leave the rejection notice to the flow (#3228)', () => {
  it.each([
    ['invoice_request_approval', InvoiceRequestApprovalFlow],
    ['invoice_reversal_approval', InvoiceReversalApprovalFlow],
  ] as const)('%s: every approval step says outcomeNotice flow_on_reject', (_name, flow) => {
    const steps = (flow.nodes as Rec[]).filter((n) => n.type === 'approval');
    expect(steps.map((n) => n.id)).toEqual(['manager_review', 'senior_review', 'finance_review']);
    for (const n of steps) expect(n.config.outcomeNotice, n.id).toBe('flow_on_reject');
  });
});

describe('an invoice request\'s requester hears of each outcome once (#3228)', () => {
  it('rejected by the manager: the flow\'s notice alone, with the comment', async () => {
    const manager = await person('IR Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('IR Rejected Rep');
    await systemUpdate(verify, 'sys_user', { id: rep.id, manager_id: manager.id });
    const id = await submittedRequest(rep);
    await decide(manager, 'crm_invoice_request', id, 'reject', 'The tax ID is wrong.');
    await settle(async () => expect((await row('crm_invoice_request', id)).status).toBe('rejected'));
    await settle(async () => expect(await inboxTopics(rep.id, 'crm_invoice_request', id)).toEqual(['invoice_request_rejected']));
  });

  it('rejected by Accounts Receivable after the manager approved: the flow\'s notice alone', async () => {
    const manager = await person('IR Approving Manager', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    const rep = await person('IR Finance Rejected Rep');
    await systemUpdate(verify, 'sys_user', { id: rep.id, manager_id: manager.id });
    const id = await submittedRequest(rep);
    await decide(manager, 'crm_invoice_request', id, 'approve', 'Fine by me.');
    await decide(finance, 'crm_invoice_request', id, 'reject', 'Invoice the lines separately.');
    await settle(async () => expect((await row('crm_invoice_request', id)).status).toBe('rejected'));
    await settle(async () => expect(await inboxTopics(rep.id, 'crm_invoice_request', id)).toEqual(['invoice_request_rejected']));
  });

  it('approved: the platform\'s notice alone', async () => {
    const rep = await person('IR Approved Rep');
    const id = await submittedRequest(rep);
    await decide(finance, 'crm_invoice_request', id, 'approve', 'Billing details checked.');
    await settle(async () => expect((await row('crm_invoice_request', id)).status).toBe('to_invoice'));
    await settle(async () => expect(await inboxTopics(rep.id, 'crm_invoice_request', id)).toEqual(['approval.approved']));
  });
});

describe('a red reversal request\'s requester hears of each outcome once (#3228)', () => {
  it('rejected: the flow\'s notice alone', async () => {
    const rep = await person('RR Rejected Rep');
    const id = await requestedReversal(rep);
    await decide(finance, 'crm_invoice_reversal', id, 'reject', 'The buyer has not returned the goods.');
    await settle(async () => expect((await row('crm_invoice_reversal', id)).status).toBe('rejected'));
    await settle(async () => expect(await inboxTopics(rep.id, 'crm_invoice_reversal', id)).toEqual(['invoice_reversal_rejected']));
  });

  it('approved: the platform\'s notice alone', async () => {
    const rep = await person('RR Approved Rep');
    const id = await requestedReversal(rep);
    await decide(finance, 'crm_invoice_reversal', id, 'approve', 'Go ahead.');
    await settle(async () => expect((await row('crm_invoice_reversal', id)).status).toBe('approved'));
    await settle(async () => expect(await inboxTopics(rep.id, 'crm_invoice_reversal', id)).toEqual(['approval.approved']));
  });
});
