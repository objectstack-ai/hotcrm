// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import { approveAccount, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { CancelInvoiceRequestAction, CopyOrderLinesAction, SubmitInvoiceRequestAction } from '../src/o2c/actions/invoice_request.actions';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * An invoice request whose order changes hands (hotcrm#3288): its owner
 * submits, withdraws and cancels it beside the person who asked for it, and
 * the owner who submits becomes Requested By before the approval starts. A
 * request is still opened by whoever opens its customer, so the earlier rep
 * and a third rep with the customer stand beside the new owner here. Every
 * step over REST.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
const people: Record<string, Person> = {};
let ann: Person;
let ben: Person;
/** A rep the customer is shared with to read, as with Ben. */
let third: Person;
let annsManager: Person;
let bensManager: Person;
let receivables: Person;
let n = 0;

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const one = async (object: string, doc: Rec): Promise<string> => String((await verify.seed(object, [doc]))[0]!.id);
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0] as Rec;
const send = async (who: Person | string, method: string, path: string, body?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(typeof who === 'string' ? who : who.token, method, path, body);
  const text = await res.text();
  return { status: res.status, body: text ? (JSON.parse(text) as Rec) : {} };
};
const idOf = (answer: { body: Rec }): string => String(answer.body.id ?? answer.body.record?.id);
/** Past the approval and the guards: the state is the premise, not the subject. */
const force = async (object: string, id: string, values: Rec): Promise<void> => {
  await (verify.kernel.getService<Rec>('objectql').getDriverForObject(object) as Rec).update(object, id, values);
};
const SENTENCE = 'Only the person who requested this invoice, or its owner, can submit, withdraw or cancel it.';
const NOT_THEIRS = [403, 'FORBIDDEN', SENTENCE];
const refusal = ({ status, body }: { status: number; body: Rec }): unknown[] =>
  [status, body.code ?? body.error?.code, body.userMessage ?? body.error?.message ?? body.message ?? body.error];

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  const person = async (name: string, position = 'crm_sales_rep') =>
    (people[name] = await signUpPerson(verify, `${name.replaceAll(' ', '-')}@request-new-owner.test`, { name, positions: [position] }));
  ann = await person('ann');
  ben = await person('ben');
  third = await person('third rep');
  await person('rep without the customer');
  annsManager = await person('anns manager', 'crm_sales_manager');
  bensManager = await person('bens manager', 'crm_sales_manager');
  receivables = await person('accounts receivable', 'crm_ar_accountant');
  await person('finance controller', 'crm_finance_controller');
  await person('sales director', 'crm_sales_director');
  await person('executive', 'crm_executive');
  await person('service director', 'crm_service_director');
  await person('service agent', 'crm_service_agent');
  await person('marketing user', 'crm_marketing_user');
  await systemUpdate(verify, 'sys_user', { id: ann.id, manager_id: annsManager.id });
  await systemUpdate(verify, 'sys_user', { id: ben.id, manager_id: bensManager.id });
}, 240_000);

/** Ann's order, on a customer Ben and the third rep can open, and her draft request on it with one line. */
const requested = async (by: Person = ann): Promise<{ order: string; id: string }> => {
  const customer = await one('crm_account', { name: `Customer ${++n}`, type: 'prospect', owner_id: ann.id });
  await approveAccount(verify, customer);
  await one('crm_billing_info', { crm_account: customer, invoice_title: `Buyer ${n}`, tax_id: `91310000NEWOWNER${n}`, is_default: true, default_invoice_type: 'vat_ordinary', default_invoice_medium: 'e_invoice' });
  const order = await one('crm_sales_order', { name: `Order ${n}`, crm_account: customer, order_date: '2026-12-01', subtotal: 1_000, status: 'confirmed', owner_id: ann.id });
  for (const rep of [ben, third]) {
    expect((await send(admin, 'POST', `/data/crm_account/${customer}/shares`, { recipientType: 'user', recipientId: rep.id, accessLevel: 'read' })).status).toBe(201);
    await settle(async () => expect((await send(rep, 'GET', `/data/crm_account/${customer}`)).status).toBe(200));
  }
  const made = await send(by, 'POST', '/data/crm_invoice_request', { crm_sales_order: order });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  const id = idOf(made);
  const line = await send(by, 'POST', '/data/crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Work', quantity: 1, unit_price: 100, tax_rate: 6 });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  return { order, id };
};
const handOver = async ({ order, id }: { order: string; id: string }, to: Person): Promise<void> => {
  const answer = await send(admin, 'POST', `/data/crm_sales_order/${order}/change-owner`, { ownerId: to.id });
  expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  await settle(async () => expect((await row('crm_invoice_request', id)).owner_id).toBe(to.id));
};
const to = (who: Person | string, id: string, status: string) => send(who, 'PATCH', `/data/crm_invoice_request/${id}`, { status });
const copy = (who: Person, id: string) => send(who, 'POST', `/actions/crm_invoice_request/copy_order_lines/${id}`, { params: { tax_rate: 6 } });
const stands = async (id: string): Promise<unknown[]> => {
  const r = await row('crm_invoice_request', id);
  return [r.status, r.requested_by];
};
const openStep = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id })).find((r) => r.status === 'pending');
/** The open step, and the one person it waits on. */
const waitsOn = (id: string, who: Person): Promise<string> => settle(async () => {
  const step = await openStep(id);
  expect(step, 'an approval step is open').toBeTruthy();
  const slate = Array.isArray(step!.pending_approvers) ? step!.pending_approvers.map(String) : String(step!.pending_approvers ?? '').split(',').filter(Boolean);
  expect(slate).toEqual([who.id]);
  return String(step!.id);
});
const decide = (who: Person | string, step: string, action: string) => send(who, 'POST', `/approvals/requests/${step}/${action}`, { comment: `${action}.` });
const status = (id: string, expected: string) => settle(async () => expect((await row('crm_invoice_request', id)).status).toBe(expected));
/** Who was told of `topic` at `url`, one entry per notice. */
const told = async (topic: string, url: string): Promise<string[]> =>
  (await verify.rows('sys_inbox_message', { topic })).filter((r) => r.action_url === url).map((r) => String(r.user_id)).sort();
const REJECTED = 'invoice_request_rejected';

describe('the new owner submits, and is Requested By', () => {
  it('a Draft: to their own manager, not the earlier rep\'s', async () => {
    const request = await requested();
    await handOver(request, ben);
    expect(await stands(request.id), 'the hand-over alone names nobody anew').toEqual(['draft', ann.id]);
    const sent = await to(ben, request.id, 'in_approval');
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(await stands(request.id)).toEqual(['in_approval', ben.id]);
    await waitsOn(request.id, bensManager);
  }, 60_000);

  it('a Rejected one too, and the next rejection tells them alone', async () => {
    const request = await requested();
    const { id } = request;
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    expect((await decide(annsManager, await waitsOn(id, annsManager), 'reject')).status).toBe(200);
    await status(id, 'rejected');
    await settle(async () => expect(await told(REJECTED, `/crm_invoice_request/${id}`)).toEqual([ann.id]));
    await handOver(request, ben);
    expect((await to(ben, id, 'in_approval')).status).toBe(200);
    expect(await stands(id)).toEqual(['in_approval', ben.id]);
    expect((await decide(bensManager, await waitsOn(id, bensManager), 'reject')).status).toBe(200);
    await status(id, 'rejected');
    await settle(async () => expect(await told(REJECTED, `/crm_invoice_request/${id}`)).toEqual([ann.id, ben.id].sort()));
  }, 60_000);

  it('an order handed to the manager: the manager submits, and does not approve it', async () => {
    const request = await requested();
    await handOver(request, annsManager);
    expect((await to(annsManager, request.id, 'in_approval')).status).toBe(200);
    expect(await stands(request.id)).toEqual(['in_approval', annsManager.id]);
    await waitsOn(request.id, receivables);
  }, 60_000);
});

describe('whose step it is', () => {
  it('the new owner copies the order\'s lines and cancels; a third rep with the customer is refused each', async () => {
    const request = await requested();
    const { id } = request;
    await one('crm_sales_order_line', { crm_sales_order: request.order, product_title: 'Ordered', quantity: 1, unit_price: 50 });
    await handOver(request, ben);
    expect((await send(third, 'GET', `/data/crm_invoice_request/${id}`)).status, 'the third rep opens it').toBe(200);
    for (const who of [third, bensManager, receivables]) {
      for (const step of ['in_approval', 'cancelled']) expect(refusal(await to(who, id, step)), `${who.id} ${step}`).toEqual(NOT_THEIRS);
      expect((await copy(who, id)).status).toBe(403);
    }
    expect(await stands(id)).toEqual(['draft', ann.id]);
    const copied = await copy(ben, id);
    expect(copied.status, JSON.stringify(copied.body)).toBe(200);
    expect((await to(ben, id, 'cancelled')).status).toBe(200);
    expect(await stands(id), 'who cancels is not who asked').toEqual(['cancelled', ann.id]);
  }, 60_000);

  it('the earlier rep, still Requested By, submits while the customer is theirs, and their manager decides', async () => {
    const request = await requested();
    await handOver(request, ben);
    expect((await to(ann, request.id, 'in_approval')).status).toBe(200);
    expect(await stands(request.id)).toEqual(['in_approval', ann.id]);
    await waitsOn(request.id, annsManager);
  }, 60_000);

  it('nobody makes themselves the owner or the requester by writing it', async () => {
    const { id } = await requested();
    const answer = await send(third, 'PATCH', `/data/crm_invoice_request/${id}`, { owner_id: third.id, requested_by: third.id, status: 'cancelled' });
    expect(answer.status).toBe(403);
    await send(third, 'PATCH', `/data/crm_invoice_request/${id}`, { owner_id: third.id });
    await send(third, 'PATCH', `/data/crm_invoice_request/${id}`, { requested_by: third.id });
    const r = await row('crm_invoice_request', id);
    expect([r.owner_id, r.requested_by, r.status]).toEqual([ann.id, ann.id, 'draft']);
  }, 60_000);

  it('an administrator who submits for somebody is not Requested By', async () => {
    const request = await requested();
    await handOver(request, ben);
    expect((await to(admin, request.id, 'in_approval')).status).toBe(200);
    expect(await stands(request.id)).toEqual(['in_approval', ann.id]);
  }, 60_000);

  it('To Invoice stays finance\'s to cancel', async () => {
    const request = await requested();
    await handOver(request, ben);
    await force('crm_invoice_request', request.id, { status: 'to_invoice' });
    expect(refusal(await to(ben, request.id, 'cancelled')).slice(0, 2)).toEqual([403, 'FORBIDDEN']);
    expect((await row('crm_invoice_request', request.id)).status).toBe('to_invoice');
  }, 60_000);

  it('the buttons show to the requester and the owner, and to nobody else', () => {
    for (const action of [SubmitInvoiceRequestAction, CancelInvoiceRequestAction, CopyOrderLinesAction]) {
      const shows = (who: Person) => (ExpressionEngine.evaluate<boolean>(action.visible as never, {
        record: { status: 'draft', crm_sales_order: 'so', requested_by: ann.id, owner_id: ben.id }, extra: { current_user: { id: who.id } },
      }) as Rec).value;
      expect([shows(ann), shows(ben), shows(third)], action.name).toEqual([true, true, false]);
    }
  });
});

describe('handed over while In Approval', () => {
  it('the approval stays where it is; the new owner recalls it, the earlier rep is told, and it is the new owner\'s to cancel or submit', async () => {
    const request = await requested();
    const { id } = request;
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(id, annsManager);
    await handOver(request, ben);
    expect(await stands(id)).toEqual(['in_approval', ann.id]);
    expect(await waitsOn(id, annsManager)).toBe(step);
    const recalled = await decide(ben, step, 'recall');
    expect(recalled.status, JSON.stringify(recalled.body)).toBe(200);
    await status(id, 'withdrawn');
    expect((await row('sys_approval_request', step)).status).toBe('recalled');
    // The platform tells who submitted it and whoever it waited on.
    await settle(async () => {
      const rows = await verify.rows('sys_inbox_message', { topic: 'approval.recalled' });
      const mine = rows.filter((r) => JSON.stringify(r).includes(id) || JSON.stringify(r).includes(step)).map((r) => String(r.user_id)).sort();
      expect(mine).toEqual([ann.id, annsManager.id].sort());
    });
    expect(await openStep(id)).toBeUndefined();
    expect(refusal(await to(third, id, 'cancelled'))).toEqual(NOT_THEIRS);
    expect((await to(ben, id, 'cancelled')).status).toBe(200);
  }, 60_000);

  it('handed to the manager it waits for: they still decide it', async () => {
    const request = await requested();
    expect((await to(ann, request.id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(request.id, annsManager);
    await handOver(request, annsManager);
    expect((await decide(annsManager, step, 'approve')).status).toBe(200);
    await waitsOn(request.id, receivables);
  }, 60_000);

  it('rejected, and another invoiced: both are told, once each; one person once', async () => {
    const request = await requested();
    const { id } = request;
    expect((await to(ann, id, 'in_approval')).status).toBe(200);
    const step = await waitsOn(id, annsManager);
    await handOver(request, ben);
    expect((await decide(annsManager, step, 'reject')).status).toBe(200);
    await status(id, 'rejected');
    await settle(async () => expect(await told(REJECTED, `/crm_invoice_request/${id}`)).toEqual([ann.id, ben.id].sort()));

    const invoice = async (of: string): Promise<string> => {
      await force('crm_invoice_request', of, { status: 'to_invoice' });
      const answer = await send(receivables, 'POST', `/actions/crm_invoice_request/register_invoice/${of}`, {
        params: { ...INVOICE_KIND, invoice_number: `NEW-${of}`, issue_date: '2026-12-01' },
      });
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      return String((await verify.rows('crm_invoice', { crm_invoice_request: of }))[0]!.id);
    };
    const other = await requested();
    await handOver(other, ben);
    const first = await invoice(other.id);
    await settle(async () => expect(await told('invoice_registered', `/crm_invoice/${first}`)).toEqual([ann.id, ben.id].sort()));
    const second = await invoice((await requested()).id);
    await settle(async () => expect(await told('invoice_registered', `/crm_invoice/${second}`)).toEqual([ann.id]));
  }, 90_000);
});

describe('who recalls a request In Approval', () => {
  /** Everybody asked in turn on a request of Ann's order, now Ben's; a recall that lands is followed by a new submit. */
  const recallers = async (before: (step: string) => Promise<void> = async () => {}): Promise<string[]> => {
    const request = await requested();
    await handOver(request, ben);
    const asked: Record<string, Person | string> = { ...people, administrator: admin };
    const opens: string[] = [];
    for (const [name, who] of Object.entries(asked)) if ((await send(who, 'GET', `/data/crm_invoice_request/${request.id}`)).status === 200) opens.push(name);
    // Leadership reads it and may not change it, so a position with no answer here is not one the stack does not know.
    expect(opens).toEqual(expect.arrayContaining(['sales director', 'executive']));
    const may: string[] = [];
    let step = '';
    for (const [name, who] of Object.entries(asked)) {
      if (!step) {
        expect((await to(ann, request.id, 'in_approval')).status).toBe(200);
        step = await waitsOn(request.id, annsManager);
        await before(step);
      }
      if ((await decide(who, step, 'recall')).status === 200) {
        may.push(name);
        await status(request.id, 'withdrawn');
        step = '';
      }
    }
    return may;
  };

  it('whoever may change the request: the reps who open its customer, the sales managers, finance, an administrator', async () => {
    expect(await recallers()).toEqual([
      'ann', 'ben', 'third rep', 'anns manager', 'bens manager', 'accounts receivable', 'finance controller', 'administrator',
    ]);
  }, 120_000);

  it('one submitted before this version: who submitted it, and an administrator', async () => {
    const asBefore = async (step: string): Promise<void> => {
      const stored = (await row('sys_approval_request', step)).node_config_json;
      const config = typeof stored === 'string' ? JSON.parse(stored) : stored;
      expect(config.recallBy).toBe('record_editors');
      const { recallBy: _, ...rest } = config;
      await force('sys_approval_request', step, { node_config_json: JSON.stringify(rest) });
    };
    expect(await recallers(asBefore)).toEqual(['ann', 'administrator']);
  }, 120_000);
});

it('an owner who cannot open the customer opens no request of it', async () => {
  const request = await requested();
  const outside = people['rep without the customer']!;
  await handOver(request, outside);
  expect((await to(outside, request.id, 'in_approval')).status).toBe(404);
  expect(await stands(request.id)).toEqual(['draft', ann.id]);
}, 60_000);
