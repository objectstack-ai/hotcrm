// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import { approveAccount, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { CancelInvoiceRequestAction, CopyOrderLinesAction, SubmitInvoiceRequestAction } from '../src/o2c/actions/invoice_request.actions';
import { INVOICE_KIND } from './helpers/invoice-kind';
import type { Rec } from './helpers/sales-documents';
import { billingDocuments } from './helpers/billing-documents';

/**
 * An invoice request whose order changes hands (hotcrm#3069 part C, record
 * 8292544103): its owner submits, withdraws and cancels it beside the person
 * who asked for it, and the owner who submits becomes Requested By before the
 * approval starts. Two reps, each with a manager; every step over REST.
 */

let verify: VerifyStack;
let admin: string;
let adminId: string;
let ann: Person;
let ben: Person;
let colleague: Person;
let annsManager: Person;
let bensManager: Person;
let receivables: Person;
const { one, row, send, account, document, force, letters, share, idOf } = billingDocuments(() => verify);
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const NOT_THEIRS = [403, 'FORBIDDEN'];
const refusal = (answer: { status: number; body: any }): unknown[] => [answer.status, answer.body.code ?? answer.body.error?.code];

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  adminId = String((await verify.contextFor(admin)).userId);
  const person = (name: string, position = 'crm_sales_rep') => signUpPerson(verify, `${name}@request-hand-over.test`, { name, positions: [position] });
  ann = await person('ann');
  ben = await person('ben');
  colleague = await person('colleague');
  annsManager = await person('anns-manager', 'crm_sales_manager');
  bensManager = await person('bens-manager', 'crm_sales_manager');
  receivables = await person('receivables', 'crm_ar_accountant');
  await systemUpdate(verify, 'sys_user', { id: ann.id, manager_id: annsManager.id });
  await systemUpdate(verify, 'sys_user', { id: ben.id, manager_id: bensManager.id });
}, 240_000);

/** Ann's order, on a customer Ben and the managers can open, and her draft request on it with one line. */
const requested = async (): Promise<{ order: string; id: string }> => {
  const customer = await account(ann);
  await approveAccount(verify, customer);
  await one('crm_billing_info', { crm_account: customer, invoice_title: 'Hand-over Buyer', tax_id: '91310000HANDOVER1X', is_default: true, default_invoice_type: 'vat_ordinary', default_invoice_medium: 'e_invoice' });
  const order = await document('crm_sales_order', customer, ann, { subtotal: 1_000 });
  await force('crm_sales_order', order, { status: 'confirmed' });
  expect((await share('crm_account', customer, admin, ben, 'read')).status).toBe(201);
  await settle(async () => expect(await letters(ben, 'crm_account', customer, 'R')).toBe('R'));
  const made = await send(ann, 'POST', '/data/crm_invoice_request', { crm_sales_order: order });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const id = idOf(made);
  const line = await send(ann, 'POST', '/data/crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Work', quantity: 1, unit_price: 100, tax_rate: 6 });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  return { order, id };
};
const handOver = async (order: string, id: string, to: Person): Promise<void> => {
  const answer = await send(admin, 'POST', `/data/crm_sales_order/${order}/change-owner`, { ownerId: to.id });
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  await settle(async () => expect((await row('crm_invoice_request', id))?.owner_id).toBe(to.id));
};
const to = (who: Person | string, id: string, status: string) => send(who, 'PATCH', `/data/crm_invoice_request/${id}`, { status });
const stands = async (id: string): Promise<unknown[]> => {
  const r = (await row('crm_invoice_request', id))!;
  return [r.status, r.requested_by];
};
const open = async (id: string) =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id })).find((r) => r.status === 'pending');
/** The open step, and the one person it waits on. */
const waitsOn = (id: string, who: Person): Promise<string> => settle(async () => {
  const step = await open(id);
  expect(step, 'an approval step is open').toBeTruthy();
  const slate = Array.isArray(step!.pending_approvers) ? step!.pending_approvers.map(String) : String(step!.pending_approvers ?? '').split(',').filter(Boolean);
  expect(slate).toEqual([who.id]);
  return String(step!.id);
});
const decide = (who: Person, step: string, action: string) => send(who, 'POST', `/approvals/requests/${step}/${action}`, { comment: `${action}.` });
const status = (id: string, expected: string) => settle(async () => expect((await row('crm_invoice_request', id))?.status).toBe(expected));
/** Who was told of `topic` at `url`, one entry per notice. */
const told = async (topic: string, url: string): Promise<string[]> =>
  (await verify.rows('sys_inbox_message', { topic })).filter((r) => r.action_url === url).map((r) => String(r.user_id)).sort();

describe('the new owner submits, and is Requested By', () => {
  it('a Draft: to their own manager, not the earlier rep\'s', async () => {
    const { order, id } = await requested();
    await handOver(order, id, ben);
    expect(await stands(id), 'the hand-over alone names nobody anew').toEqual(['draft', ann.id]);
    expect((await to(ann, id, 'in_approval')).status, 'the earlier rep opens it no more').toBe(404);
    expect((await to(ben, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', ben.id]);
    await waitsOn(id, bensManager);
  }, 60_000);

  it('a Rejected one too, and the next rejection tells them alone', async () => {
    const { order, id } = await requested();
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    expect((await decide(annsManager, await waitsOn(id, annsManager), 'reject')).status).toBe(200);
    await status(id, 'rejected');
    await settle(async () => expect(await told('invoice_request_rejected', `/crm_invoice_request/${id}`)).toEqual([ann.id]));
    await handOver(order, id, ben);
    expect((await to(ben, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', ben.id]);
    expect((await decide(bensManager, await waitsOn(id, bensManager), 'reject')).status).toBe(200);
    await status(id, 'rejected');
    await settle(async () => expect(await told('invoice_request_rejected', `/crm_invoice_request/${id}`)).toEqual([ann.id, ben.id].sort()));
  }, 60_000);

  it('an order handed to the manager: the manager submits, and does not approve it', async () => {
    const { order, id } = await requested();
    await handOver(order, id, annsManager);
    expect((await to(annsManager, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', annsManager.id]);
    await waitsOn(id, receivables);
  }, 60_000);
});

describe('the other steps', () => {
  it('the new owner cancels, and copies the order\'s lines', async () => {
    const { order, id } = await requested();
    await one('crm_sales_order_line', { crm_sales_order: order, product_title: 'Ordered', quantity: 1, unit_price: 50 });
    const copy = (who: Person) => send(who, 'POST', `/actions/crm_invoice_request/copy_order_lines/${id}`, { params: { tax_rate: 6 } });
    await handOver(order, id, ben);
    expect(refusal(await copy(bensManager))).toEqual(NOT_THEIRS);
    const copied = await copy(ben);
    expect(copied.status, JSON.stringify(copied.body)).toBe(200);
    expect((await to(ben, id, 'cancelled')).status).toBe(200);
    expect(await stands(id)).toEqual(['cancelled', ann.id]);
  }, 60_000);

  it('Requested By, when not the owner, still submits and cancels what they can change, and stays Requested By', async () => {
    const order = (await requested()).order;
    const made = await send(annsManager, 'POST', '/data/crm_invoice_request', { crm_sales_order: order });
    const id = idOf(made);
    expect((await row('crm_invoice_request', id))?.owner_id).toBe(ann.id);
    expect((await send(annsManager, 'POST', '/data/crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Work', quantity: 1, unit_price: 10, tax_rate: 6 })).status).toBe(201);
    expect((await to(annsManager, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', annsManager.id]);
  }, 60_000);

  it('whoever is neither is refused: a manager, and a colleague it is shared with to edit', async () => {
    const { order, id } = await requested();
    await handOver(order, id, ben);
    expect((await share('crm_invoice_request', id, ben, colleague, 'edit')).status).toBe(201);
    await settle(async () => expect(await letters(colleague, 'crm_invoice_request', id, 'R')).toBe('R'));
    for (const who of [bensManager, colleague]) {
      for (const step of ['in_approval', 'cancelled']) expect(refusal(await to(who, id, step)), step).toEqual(NOT_THEIRS);
    }
    expect(await stands(id)).toEqual(['draft', ann.id]);
  }, 60_000);

  it('an administrator who submits for somebody is not Requested By', async () => {
    const { order, id } = await requested();
    await handOver(order, id, ben);
    expect((await to(admin, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', ann.id]);
    expect(adminId).not.toBe(ann.id);
  }, 60_000);

  it('To Invoice stays finance\'s to cancel', async () => {
    const { order, id } = await requested();
    await handOver(order, id, ben);
    await force('crm_invoice_request', id, { status: 'to_invoice' });
    expect(refusal(await to(ben, id, 'cancelled'))).toEqual(NOT_THEIRS);
  }, 60_000);
});

it('the buttons show to the requester and the owner, and to nobody else', () => {
  for (const action of [SubmitInvoiceRequestAction, CancelInvoiceRequestAction, CopyOrderLinesAction]) {
    const shows = (who: Person) => (ExpressionEngine.evaluate<boolean>(action.visible as never, {
      record: { status: 'draft', crm_sales_order: 'so', requested_by: ann.id, owner_id: ben.id }, extra: { current_user: { id: who.id } },
    }) as Rec).value;
    expect([shows(ann), shows(ben), shows(colleague)], action.name).toEqual([true, true, false]);
  }
});

it('the earlier rep, still Requested By, gets the answer of a request that does not exist from Copy from Order Lines', async () => {
  const { order, id } = await requested();
  await one('crm_sales_order_line', { crm_sales_order: order, product_title: 'Ordered', quantity: 1, unit_price: 50 });
  await handOver(order, id, ben);
  expect((await row('crm_invoice_request', id))?.requested_by).toBe(ann.id);
  const copy = async (of: string): Promise<string> => {
    const answer = await send(ann, 'POST', `/actions/crm_invoice_request/copy_order_lines/${of}`, { params: { tax_rate: 6 } });
    return `${answer.status} ${JSON.stringify(answer.body).replaceAll(of, 'ID')}`;
  };
  const answered = await copy(id);
  expect(answered).toMatch(/^404 /);
  expect(answered).toBe(await copy('no-such-request'));
  expect(await verify.rows('crm_invoice_request_line', { crm_invoice_request: id })).toHaveLength(1);
}, 60_000);

describe('handed over while In Approval', () => {
  it('it goes to the new owner at once, and the approval stays where it is', async () => {
    const { order, id } = await requested();
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(id, annsManager);
    await handOver(order, id, ben);
    expect(await stands(id)).toEqual(['in_approval', ann.id]);
    expect(await waitsOn(id, annsManager)).toBe(step);
    expect([await letters(ann, 'crm_invoice_request', id, 'R'), await letters(ben, 'crm_invoice_request', id, 'R')]).toEqual(['-', 'R']);
    // The approval is still the earlier rep's submission: they may take it back from their Inbox.
    expect((await decide(ann, step, 'recall')).status).toBe(200);
    await status(id, 'withdrawn');
  }, 60_000);

  it('the new owner recalls it: the approval is recalled, the request Withdrawn, and theirs to submit', async () => {
    const { order, id } = await requested();
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(id, annsManager);
    await handOver(order, id, ben);
    expect((await decide(colleague, step, 'recall')).status, 'a rep who is neither').toBeGreaterThanOrEqual(400);
    const recalled = await decide(ben, step, 'recall');
    expect(recalled.status, JSON.stringify(recalled.body)).toBe(200);
    await status(id, 'withdrawn');
    expect((await row('sys_approval_request', step))?.status).toBe('recalled');
    // The platform tells who submitted it and whoever it waited on.
    const notices = async (): Promise<string[]> => {
      const rows = await verify.rows('sys_inbox_message', { topic: 'approval.recalled' });
      return rows.filter((r) => JSON.stringify(r).includes(id) || JSON.stringify(r).includes(step)).map((r) => String(r.user_id)).sort();
    };
    await settle(async () => expect(await notices()).toEqual([ann.id, annsManager.id].sort()));
    expect(await open(id)).toBeUndefined();
    expect((await to(ben, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', ben.id]);
    await waitsOn(id, bensManager);
  }, 60_000);

  it('handed to the manager it waits for: they still decide it', async () => {
    const { order, id } = await requested();
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(id, annsManager);
    await handOver(order, id, annsManager);
    expect((await decide(annsManager, step, 'approve')).status).toBe(200);
    await waitsOn(id, receivables);
  }, 60_000);

  it('rejected, then another approved and invoiced: both are told, once each', async () => {
    const { order, id } = await requested();
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(id, annsManager);
    await handOver(order, id, ben);
    expect((await decide(annsManager, step, 'reject')).status).toBe(200);
    await status(id, 'rejected');
    await settle(async () => expect(await told('invoice_request_rejected', `/crm_invoice_request/${id}`)).toEqual([ann.id, ben.id].sort()));

    const other = await requested();
    await handOver(other.order, other.id, ben);
    await force('crm_invoice_request', other.id, { status: 'to_invoice' });
    const invoice = async (request: string): Promise<string> => {
      const answer = await send(receivables, 'POST', `/actions/crm_invoice_request/register_invoice/${request}`, {
        params: { ...INVOICE_KIND, invoice_number: `HAND-${request}`, issue_date: '2026-12-01' },
      });
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      return String((await verify.rows('crm_invoice', { crm_invoice_request: request }))[0]!.id);
    };
    const first = await invoice(other.id);
    await settle(async () => expect(await told('invoice_registered', `/crm_invoice/${first}`)).toEqual([ann.id, ben.id].sort()));
    // The same person: one notice.
    const own = await requested();
    await force('crm_invoice_request', own.id, { status: 'to_invoice' });
    const second = await invoice(own.id);
    await settle(async () => expect(await told('invoice_registered', `/crm_invoice/${second}`)).toEqual([ann.id]));
  }, 90_000);
});

it.each([
  ['the sales manager', () => bensManager],
  ['Accounts Receivable', () => receivables],
  ['a colleague it is shared with to edit', () => colleague],
])('recall is open to whoever may change the request: %s too', async (_who, who) => {
  const { id } = await requested();
  if (who() === colleague) {
    expect((await share('crm_invoice_request', id, ann, colleague, 'edit')).status).toBe(201);
    await settle(async () => expect(await letters(colleague, 'crm_invoice_request', id, 'R')).toBe('R'));
  }
  expect((await to(ann, id, 'in_approval')).status).toBe(200);
  expect((await decide(who(), await waitsOn(id, annsManager), 'recall')).status).toBe(200);
  await status(id, 'withdrawn');
}, 60_000);
