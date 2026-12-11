// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  AccountApprovalReminderFlow, REMIND_AFTER_WORKING_DAYS, ESCALATE_AFTER_WORKING_DAYS, WAITED_WORKING_DAYS,
} from '../src/sales/flows/account-approval-reminder.flow';
import {
  hotcrmStack, signUpPerson, runScheduledFlow, notificationsTo, systemUpdate, conditionHolds,
  settleNotificationDeliveries, type Person,
} from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The account approval reminder (#2980): a pending account approval that has
 * waited two working days reminds its approvers, from five working days the
 * organization's administrators are told too, and a request that is no longer
 * pending sends nothing.
 *
 * The flow counts working days against the real clock (`today()`), so every
 * fixture is placed a computed number of working days back from today with
 * {@link calendarDaysBackFor}, the same Monday-to-Friday rule in plain code.
 */

const DAY_MS = 86_400_000;
const utcMidnight = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Monday-to-Friday dates after `opened`'s UTC date, up to and including today's. */
const workingDaysSince = (opened: Date, today = new Date()): number => {
  let n = 0;
  for (let t = utcMidnight(opened) + DAY_MS; t <= utcMidnight(today); t += DAY_MS) {
    const dow = new Date(t).getUTCDay();
    if (dow !== 0 && dow !== 6) n++;
  }
  return n;
};

/** The fewest calendar days back whose date has waited exactly `n` working days. */
const calendarDaysBackFor = (n: number): number => {
  for (let back = 0; back < 60; back++) {
    if (workingDaysSince(new Date(utcMidnight(new Date()) - back * DAY_MS)) === n) return back;
  }
  throw new Error(`no date waits ${n} working days`);
};

/** An ISO instant `back` calendar days ago, at 10:00 UTC on that date. */
const isoDaysBack = (back: number): string => new Date(utcMidnight(new Date()) - back * DAY_MS + 10 * 3_600_000).toISOString();

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let adminIds: string[];

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'reminder-rep@example.com', { positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  manager = await signUpPerson(verify, 'reminder-mgr@example.com', { positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
  const [org] = await verify.rows('sys_member', { user_id: rep.id });
  adminIds = (await verify.rows('sys_member', { organization_id: org.organization_id }))
    .filter((m) => m.role === 'owner' || m.role === 'admin')
    .map((m) => String(m.user_id));
}, 120_000);

/** A new account by the rep, its pending request, and that request back-dated `back` calendar days. */
const pendingAccount = async (name: string, back: number): Promise<{ accountId: string; requestId: string }> => {
  const res = await verify.apiAs(rep.token, 'POST', '/data/crm_account', { name });
  expect(res.status, await res.clone().text()).toBe(201);
  const body: Rec = await res.json();
  const accountId = String((body.record ?? body.data ?? body).id);
  const [request] = await verify.rows('sys_approval_request', { record_id: accountId, status: 'pending' });
  expect(request, `no pending approval opened for ${name}`).toBeTruthy();
  expect(request.process_name).toBe('flow:account_approval');
  await systemUpdate(verify, 'sys_approval_request', { id: request.id, created_at: isoDaysBack(back) });
  return { accountId, requestId: String(request.id) };
};

const about = (rows: Rec[], accountId: string): Rec[] =>
  rows.filter((r) => JSON.stringify(r.payload ?? r.payload_json ?? r).includes(accountId));

describe('the waited-working-days count', () => {
  const count = { dialect: 'cel', source: WAITED_WORKING_DAYS };
  it('matches the Monday-to-Friday count for every opening day of the last three weeks', () => {
    for (let back = 0; back <= 21; back++) {
      const opened = isoDaysBack(back);
      const expected = workingDaysSince(new Date(opened));
      const source = `(${count.source}) == ${expected}`;
      expect(conditionHolds(verify, source, { currentRequest: { created_at: opened } }), `opened ${opened}`).toBe(true);
    }
  });
});

describe('account approval reminder (#2980)', () => {
  it('is a working-day schedule sweep under system', () => {
    expect(AccountApprovalReminderFlow.type).toBe('schedule');
    expect(AccountApprovalReminderFlow.runAs).toBe('system');
    const start = (AccountApprovalReminderFlow.nodes as Rec[]).find((n) => n.id === 'start');
    expect(start?.config?.schedule?.expression).toBe('0 1 * * 1-5');
    expect([REMIND_AFTER_WORKING_DAYS, ESCALATE_AFTER_WORKING_DAYS]).toEqual([2, 5]);
  });

  it('reminds the approver from 2 working days, tells the administrators from 5, and leaves the rest alone', async () => {
    expect(adminIds.length, 'the organization has no owner or admin to tell').toBeGreaterThan(0);
    const fresh = await pendingAccount('Reminder Fresh Co', calendarDaysBackFor(REMIND_AFTER_WORKING_DAYS - 1));
    const waiting = await pendingAccount('Reminder Waiting Co', calendarDaysBackFor(REMIND_AFTER_WORKING_DAYS));
    const overdue = await pendingAccount('Reminder Overdue Co', calendarDaysBackFor(ESCALATE_AFTER_WORKING_DAYS));
    // Decided before the sweep: an old request that is no longer pending.
    const decided = await pendingAccount('Reminder Decided Co', calendarDaysBackFor(ESCALATE_AFTER_WORKING_DAYS + 3));
    const res = await verify.apiAs(manager.token, 'POST', `/approvals/requests/${decided.requestId}/approve`, { comment: 'ok' });
    expect(res.ok, await res.clone().text()).toBe(true);

    const run: Rec = await settleNotificationDeliveries(verify, () => runScheduledFlow(verify, 'account_approval_reminder'));
    // Every waiting request is handled, none swallowed by the loop's guard.
    expect(run.summary?.failed, JSON.stringify(run.summary?.nodes)).toBe(0);

    const reminders = await notificationsTo(verify, manager.id, 'account_approval_reminder');
    expect(about(reminders, waiting.accountId), 'waiting 2 working days: one reminder').toHaveLength(1);
    expect(about(reminders, overdue.accountId), 'waiting 5 working days: one reminder').toHaveLength(1);
    expect(about(reminders, fresh.accountId), 'waiting 1 working day: none yet').toHaveLength(0);
    expect(about(reminders, decided.accountId), 'approved: nothing').toHaveLength(0);

    const told = (await Promise.all(adminIds.map((id) => notificationsTo(verify, id, 'account_approval_overdue')))).flat();
    expect(about(told, overdue.accountId).length, 'waiting 5 working days: the administrators are told').toBe(adminIds.length);
    expect(about(told, waiting.accountId), 'waiting 2 working days: no administrator yet').toHaveLength(0);
    expect(about(told, decided.accountId), 'approved: nothing').toHaveLength(0);

    // The notice names the account and how long it has waited.
    const [notice] = about(told, overdue.accountId);
    const text = JSON.stringify(notice);
    expect(text).toContain('Reminder Overdue Co');
    expect(text).toContain(`"days":${ESCALATE_AFTER_WORKING_DAYS}`);
  });
});
