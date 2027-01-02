// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT } from '../src/sales/objects/_thresholds';
import { SalesOrder } from '../src/sales/objects/sales_order.object';
import { CrmTranslations } from '../src/sales/translations';
import {
  hotcrmStack, signUpPerson, systemUpdate, flowRuns, settleNotificationDeliveries, activateContract, type Person,
} from './helpers/verify-stack';

/**
 * Contracts 9 (hotcrm#3090, part of #3084), on the booted app.
 *
 * An order with no contract is confirmed through `sales_order_approval`: its
 * Confirm Order submits it (Draft → In Approval), a sales manager approves it
 * (a sales manager's own manager when a sales manager submits), a sales
 * director too over 500,000, and the approval confirms it. A rejection or a
 * recall returns it to Draft. While it waits it is locked, has no payment
 * plan and counts in neither the account's Uninvoiced nor its Unpaid. No
 * person makes such an order Confirmed without the approval, nor creates an
 * order in any status but Draft (`sales_order_approval_status`).
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let director: Person;
let managerA: Person;
let managerB: Person;
let rep: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@order-approval.test`, { name, positions, permissionSets });

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  director = await person('Order Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
  managerA = await person('Order Manager A', ['crm_sales_manager'], ['sales_manager']);
  managerB = await person('Order Manager B', ['crm_sales_manager'], ['sales_manager']);
  rep = await person('Order Rep', ['crm_sales_rep'], ['sales_rep']);
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person | string, method: 'POST' | 'PATCH' | 'DELETE', path: string, doc?: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
  const token = typeof who === 'string' ? who : who.token;
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, ...(locale ? { 'accept-language': locale } : {}) },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (id: string): Promise<Rec> => (await verify.rows('crm_sales_order', { id }))[0]!;
const statusOf = async (id: string): Promise<string> => String((await row(id)).status);
const reportsTo = (who: Person, manager: Person | null): Promise<Rec> =>
  systemUpdate(verify, 'sys_user', { id: who.id, manager_id: manager ? manager.id : null });

/** A Draft order of `amount` with no contract, owned by the rep, on an approved account, written as the system. */
const draft = async (amount: number, extra: Rec = {}): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Order Approval Co ${++k}`, type: 'customer', owner_id: rep.id, approval_status: 'approved',
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Order Approval ${k}`, crm_account: account!.id, owner_id: rep.id, status: 'draft',
    order_date: '2027-01-15', subtotal: amount, discount: 0, payment_terms: 'net_30', ...extra,
  }]);
  return { ...order!, account: account! };
};

/** Confirm Order on an order that needs approval: the submission. */
const submit = async (who: Person | string, id: string): Promise<void> => {
  const res = await send(who, 'PATCH', `data/crm_sales_order/${id}`, { status: 'in_approval' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
const confirm = (who: Person | string, id: string, locale?: string) => send(who, 'PATCH', `data/crm_sales_order/${id}`, { status: 'confirmed' }, locale);
const backToDraft = async (id: string): Promise<void> => {
  const res = await send(rep, 'PATCH', `data/crm_sales_order/${id}`, { status: 'draft' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
const setAmount = async (id: string, subtotal: number): Promise<void> => {
  const res = await send(rep, 'PATCH', `data/crm_sales_order/${id}`, { subtotal });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_sales_order', record_id: id })).find((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
const step = (id: string): Promise<{ node: string; slate: string[]; id: string }> =>
  settle(async () => {
    const open = await pending(id);
    expect(open, `an open approval step on ${id}`).toBeTruthy();
    return { node: String(open!.current_step ?? open!.flow_node_id ?? ''), slate: slate(open!), id: String(open!.id) };
  });
const decide = async (who: Person | string, id: string, action: 'approve' | 'reject' | 'recall', comment = `${action} in test.`): Promise<void> => {
  const open = await step(id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};
const lastRun = async (id: string): Promise<Rec | undefined> => {
  const runs = await flowRuns(verify, 'sales_order_approval', id);
  return runs.sort((a, b) => String(a.created_at ?? a.started_at ?? '').localeCompare(String(b.created_at ?? b.started_at ?? ''))).at(-1);
};
const planSteps = (id: string): Promise<Rec[]> => verify.rows('crm_billing_milestone', { crm_sales_order: id });
const account = async (id: string): Promise<Rec> => (await verify.rows('crm_account', { id }))[0]!;

describe('who approves an order with no contract — sales_order_approval (#3090)', () => {
  it('a 400,000 order: Confirm submits it, a sales manager approves it, and it is confirmed with no director', async () => {
    const o = await draft(400_000);
    const direct = await confirm(rep, o.id);
    expect(direct.status, JSON.stringify(direct.body)).toBe(403);
    expect(await statusOf(o.id)).toBe('draft');

    await submit(rep, o.id);
    const s = await step(o.id);
    expect(s.node).toBe('manager_review');
    expect(s.slate).toEqual(expect.arrayContaining([managerA.id, managerB.id]));
    expect(s.slate).not.toContain(rep.id);
    expect(s.slate).not.toContain(director.id);
    expect(await row(o.id)).toMatchObject({ status: 'in_approval', submitted_by: rep.id });

    await decide(managerA, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
    expect((await row(o.id)).approved_amount).toBe(400_000);
    expect(await pending(o.id)).toBeUndefined();
    expect((await lastRun(o.id))?.status).toBe('completed');
    // Confirmed exactly as Confirm Order confirmed it: the payment plan's first step follows.
    await settle(async () => expect(await planSteps(o.id)).toHaveLength(1));
  });

  it('a 600,000 order is confirmed only after the manager and then the director approve', async () => {
    const o = await draft(600_000);
    await submit(rep, o.id);
    await decide(managerB, o.id, 'approve');
    const s = await step(o.id);
    expect(s.node).toBe('director_review');
    expect(s.slate).toContain(director.id);
    expect(s.slate).not.toContain(managerB.id);
    expect(await statusOf(o.id)).toBe('in_approval');
    await decide(director, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
    expect((await row(o.id)).approved_amount).toBe(600_000);
  });

  it('exactly the line is decided at level 1', async () => {
    const o = await draft(CONTRACT_DIRECTOR_APPROVAL_AMOUNT);
    await submit(rep, o.id);
    await decide(managerA, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
  });

  it('a sales manager\'s submission goes to their direct manager; when that is the director, over the line is approved once', async () => {
    await reportsTo(managerA, director);
    try {
      const o = await draft(900_000);
      await submit(managerA, o.id);
      const s = await step(o.id);
      expect(s.node).toBe('direct_manager_review');
      expect(s.slate).toEqual([director.id]);
      await decide(director, o.id, 'approve');
      await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
      expect(await pending(o.id)).toBeUndefined();
    } finally {
      await reportsTo(managerA, null);
    }
  });

  it('a sales manager with no manager: another sales manager approves', async () => {
    const o = await draft(10_000);
    await submit(managerB, o.id);
    const s = await step(o.id);
    expect(s.node).toBe('direct_manager_review');
    expect(s.slate).toContain(managerA.id);
    expect(s.slate).not.toContain(managerB.id);
    await decide(managerA, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
  });

  it('rejected at either level, or recalled, it returns to Draft and can be submitted again', async () => {
    const o = await draft(700_000);
    await submit(rep, o.id);
    await decide(managerA, o.id, 'reject');
    await settle(async () => expect(await statusOf(o.id)).toBe('draft'));
    expect((await lastRun(o.id))?.status).toBe('completed');

    await submit(rep, o.id);
    await decide(managerA, o.id, 'approve');
    await decide(director, o.id, 'reject');
    await settle(async () => expect(await statusOf(o.id)).toBe('draft'));

    await submit(rep, o.id);
    await decide(rep, o.id, 'recall');
    await settle(async () => expect(await statusOf(o.id)).toBe('draft'));
    expect((await row(o.id)).approved_amount ?? null).toBeNull();
    expect(await planSteps(o.id)).toEqual([]);
  });

  it('the Approval Center reads the order\'s Total Price (#3044)', () => {
    const numeric = (SalesOrder.highlightFields ?? []).find((f) => {
      const field = (SalesOrder.fields as Rec)[f];
      return field && !field.hidden && ['number', 'currency', 'percent', 'summary'].includes(field.type);
    });
    expect(numeric).toBe('total_price');
  });
});

describe('changing an approved order (#3090)', () => {
  it('approved at 600,000, back to Draft: 550,000 confirms directly, 700,000 is approved again', async () => {
    const o = await draft(600_000);
    await submit(rep, o.id);
    await decide(managerA, o.id, 'approve');
    await decide(director, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));

    // The amount changes only from Draft.
    const locked = await send(rep, 'PATCH', `data/crm_sales_order/${o.id}`, { subtotal: 550_000 });
    expect(locked.status).toBe(409);
    await backToDraft(o.id);
    await setAmount(o.id, 550_000);
    const lower = await confirm(rep, o.id);
    expect(lower.status, JSON.stringify(lower.body)).toBe(200);
    expect(await statusOf(o.id)).toBe('confirmed');
    expect(await pending(o.id)).toBeUndefined();

    await backToDraft(o.id);
    await setAmount(o.id, 700_000);
    const higher = await confirm(rep, o.id);
    expect(higher.status, JSON.stringify(higher.body)).toBe(403);
    expect(await statusOf(o.id)).toBe('draft');
    await submit(rep, o.id);
    expect((await step(o.id)).node).toBe('manager_review');
    await decide(managerA, o.id, 'approve');
    await decide(director, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
    expect((await row(o.id)).approved_amount).toBe(700_000);
  });
});

describe('an order In Approval (#3090)', () => {
  it('is locked: no amount, no line, no status move and no delete by hand; no Draft Contract', async () => {
    const o = await draft(300_000, { crm_contact: undefined });
    await submit(rep, o.id);
    await step(o.id);

    const amount = await send(rep, 'PATCH', `data/crm_sales_order/${o.id}`, { subtotal: 1 });
    expect(amount.status, JSON.stringify(amount.body)).toBeGreaterThanOrEqual(400);
    const line = await send(rep, 'POST', 'data/crm_sales_order_line', {
      crm_sales_order: o.id, product_title: 'Extra', quantity: 1, unit_price: 10,
    });
    expect(line.status, JSON.stringify(line.body)).toBeGreaterThanOrEqual(400);
    for (const status of ['confirmed', 'draft', 'cancelled']) {
      const moved = await send(rep, 'PATCH', `data/crm_sales_order/${o.id}`, { status, cancel_reason: 'Cancelled in test.' });
      expect(moved.status, `${status}: ${JSON.stringify(moved.body)}`).toBeGreaterThanOrEqual(400);
    }
    const gone = await send(rep, 'DELETE', `data/crm_sales_order/${o.id}`);
    expect(gone.status, JSON.stringify(gone.body)).toBeGreaterThanOrEqual(400);
    expect(await row(o.id)).toMatchObject({ status: 'in_approval', subtotal: 300_000 });
  });

  it('has no payment plan and counts in neither Uninvoiced nor Unpaid until approved', async () => {
    const o = await draft(250_000);
    await submit(rep, o.id);
    await step(o.id);
    expect(await planSteps(o.id)).toEqual([]);
    const waiting = await account(o.account.id);
    expect(Number(waiting.uninvoiced_on_orders ?? 0)).toBe(0);
    expect(Number(waiting.unpaid_on_orders ?? 0)).toBe(0);

    await decide(managerA, o.id, 'approve');
    await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
    await settle(async () => {
      const confirmed = await account(o.account.id);
      expect(Number(confirmed.uninvoiced_on_orders)).toBe(250_000);
      expect(Number(confirmed.unpaid_on_orders)).toBe(250_000);
    });
  });
});

describe('no way around the approval (#3090)', () => {
  it('a person creates an order only as a Draft, through the API too, administrators included', async () => {
    const [acct] = await verify.seed('crm_account', [{ name: `Hand Order Co ${++k}`, type: 'customer', owner_id: rep.id, approval_status: 'approved' }]);
    for (const [who, status] of [[rep, 'confirmed'], [admin, 'confirmed'], [rep, 'in_approval'], [rep, 'completed']] as const) {
      const res = await send(who, 'POST', 'data/crm_sales_order', {
        name: `Hand Order ${++k}`, crm_account: acct!.id, status, order_date: '2027-02-01', subtotal: 1_000,
      });
      expect(res.status, `${status}: ${JSON.stringify(res.body)}`).toBeGreaterThanOrEqual(400);
    }
    const ok = await send(rep, 'POST', 'data/crm_sales_order', {
      name: `Hand Order ${++k}`, crm_account: acct!.id, order_date: '2027-02-01', subtotal: 1_000,
    });
    expect(ok.status, JSON.stringify(ok.body)).toBeLessThan(300);
    expect(await statusOf(String(ok.body.id ?? ok.body.data?.id))).toBe('draft');
  });

  it('the API cannot confirm an order with no contract, an administrator neither', async () => {
    const o = await draft(5_000);
    for (const who of [rep, managerA, admin]) {
      const res = await confirm(who, o.id);
      expect(res.status, JSON.stringify(res.body)).toBe(403);
      expect(res.body?.error?.code ?? res.body?.code).toBe('FORBIDDEN');
    }
    expect(await statusOf(o.id)).toBe('draft');
  });

  /** A Draft order under an activated framework agreement, which Confirm submits for approval. */
  const underFramework = async (amount: number): Promise<Rec> => {
    const o = await draft(amount);
    const [contact] = await verify.seed('crm_contact', [{ first_name: 'Fay', last_name: `Frame ${++k}`, crm_account: o.account.id }]);
    const [framework] = await verify.seed('crm_contract', [{
      name: `Frame ${k}`, crm_account: o.account.id, crm_contact: contact!.id, status: 'draft', contract_form: 'framework',
      contract_type: 'service', contract_value: 1_000_000, billing_frequency: 'monthly', payment_terms: 'net_30',
      start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12, owner_id: rep.id,
    }]);
    await activateContract(verify, String(framework!.id), rep.id);
    await systemUpdate(verify, 'crm_sales_order', { id: o.id, crm_contract: framework!.id });
    return o;
  };

  it('an order under a framework agreement is judged by its own rules (#3091): with only an amount, Confirm submits it', async () => {
    const o = await underFramework(50_000);
    // No line, so no standard price to judge the discount by: a sales
    // manager approves it (`test/sales-order-contract-approval.test.ts`).
    const res = await confirm(rep, o.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(o.id)).toBe('in_approval');
    expect((await row(o.id)).approval_reason).toEqual(['discount_unknown']);
  });

  // The notice is shown to the person who clicked Confirm Order and stored
  // nowhere, so it reads in THEIR language (`locale: 'caller'`,
  // objectstack#47157): measured before #3225, a zh-CN rep read it in English.
  it.each(['en', 'zh-CN', 'ja-JP', 'es-ES'] as const)('the "submitted for approval" notice reads in the confirming person\'s language: %s (#3225)', async (locale) => {
    const o = await underFramework(1_000);
    const res = await confirm(rep, o.id, locale);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(o.id)).toBe('in_approval');
    // `en` carries no hook pack: it reads the hook's declared source sentence.
    const template: string = locale === 'en'
      ? 'Order {{order}} needs approval, so it was submitted for approval instead of being confirmed. Its Approval Reason says why; once approved, it is confirmed.'
      : (CrmTranslations as Rec)[locale].hooks.sales_order_approval_status.texts.submitted.message;
    expect(res.body.notice, JSON.stringify(res.body)).toBe(template.replace(/\{\{\s*order\s*\}\}/g, String(o.name)));
  });
});

describe('who is told (#3090): one notice each, in the recipient\'s language', () => {
  const inbox = (userId: string, topic: string, requestIds: string[]): Promise<Rec[]> =>
    verify.rows('sys_notification_delivery', { recipient_id: userId, channel: 'inbox', topic })
      .then((rows) => rows.filter((d) => requestIds.some((id) => String(d.payload?.actionUrl ?? '').endsWith(`request=${id}`))));
  const requestsOf = async (id: string): Promise<string[]> =>
    (await verify.rows('sys_approval_request', { record_id: id })).map((r) => String(r.id));

  it('submit tells the approvers, approval tells the submitter; a Chinese approver reads it in Chinese', async () => {
    await systemUpdate(verify, 'sys_user', { id: managerB.id, locale: 'zh-CN' });
    try {
      const o = await draft(120_000);
      await settleNotificationDeliveries(verify, () => submit(rep, o.id));
      await step(o.id);
      const requests = await requestsOf(o.id);
      expect(await inbox(managerA.id, 'approval.requested', requests)).toHaveLength(1);
      expect(await inbox(managerB.id, 'approval.requested', requests)).toHaveLength(1);
      expect(await inbox(rep.id, 'approval.requested', requests)).toEqual([]);
      const zh = await settle(async () => {
        const rows = (await verify.rows('sys_inbox_message', { user_id: managerB.id, topic: 'approval.requested' }))
          .filter((r) => requests.some((id) => String(r.action_url ?? '').endsWith(`request=${id}`)));
        expect(rows).toHaveLength(1);
        return rows[0]!;
      });
      expect(`${zh.title ?? ''} ${zh.body ?? ''}`).toMatch(/[\u4e00-\u9fff]/);

      await settleNotificationDeliveries(verify, () => decide(managerA, o.id, 'approve'));
      await settle(async () => expect(await statusOf(o.id)).toBe('confirmed'));
      expect(await inbox(rep.id, 'approval.approved', requests)).toHaveLength(1);
      expect(await inbox(rep.id, 'approval.rejected', requests)).toEqual([]);
    } finally {
      await systemUpdate(verify, 'sys_user', { id: managerB.id, locale: null });
    }
  });

  it('a rejection tells the submitter once, with the approver\'s comment', async () => {
    const o = await draft(80_000);
    await submit(rep, o.id);
    await settleNotificationDeliveries(verify, () => decide(managerA, o.id, 'reject', 'Price too low for this account.'));
    await settle(async () => expect(await statusOf(o.id)).toBe('draft'));
    const told = await inbox(rep.id, 'approval.rejected', await requestsOf(o.id));
    expect(told).toHaveLength(1);
    expect(JSON.stringify(told[0]!.payload)).toContain('Price too low for this account.');
  });
});
