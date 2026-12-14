// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { EXPENSE_FINANCE_REVIEW_AMOUNT } from '../src/sales/objects/_thresholds';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * ═══ A reassigned approval moves the Approver with it (hotcrm#2972) ═══
 *
 * The report's approval stamps the submitter's manager into the report's
 * `approver` before its request opens, the report's hook copies it onto each
 * expense, and `expense_report_approver_edit` / `expense_approver_edit` share
 * both to that field. An administrator who reassigns the request (转签) used
 * to change only the platform's pending approver: the report and its expenses
 * kept a blank Approver (a submitter with no manager) or the old one, and the
 * new approver, with no reporting line to the submitter, could not open what
 * they were asked to decide.
 *
 * The travel request's approval has the same shape and is pinned the same way.
 * A reassign of a report's finance step leaves the Approver alone: it names the
 * first step's person, and finance reads every report through its permission
 * sets.
 *
 * Measured on main before the fix (19.0.0-next.6): after the reassign the
 * report's Approver stayed blank or stale, and the new approver could open the
 * report (the approvals door serves its pending approver) and approve it, but
 * each expense on it answered 404.
 *
 * The new approver here is a plain sales rep: their permission set reads only
 * their own reports and requests, so the sharing rule on `approver` is the
 * only way in.
 */

let verify: VerifyStack;
let admin: string;
let spender: Person;
let loner: Person;
let manager: Person;
let stranger: Person;
let k = 0;

const report = async (id: string): Promise<Rec> => (await verify.rows('crm_expense_report', { id }))[0]!;
const linesOf = (reportId: string): Promise<Rec[]> => verify.rows('crm_expense', { crm_expense_report: reportId });
const pendingOn = async (recordId: string): Promise<Rec> => {
  const [request] = await verify.rows('sys_approval_request', { record_id: recordId, status: 'pending' });
  expect(request, `no open approval request on ${recordId}`).toBeTruthy();
  return request!;
};
const reassign = async (recordId: string, to: string): Promise<void> => {
  const request = await pendingOn(recordId);
  const res = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/reassign`, { to, comment: 'Handed over in test.' });
  expect(res.status, await res.clone().text()).toBe(200);
};
/** The reassign lines on a record's activity feed, oldest first. */
const reassignLines = async (object: string, recordId: string): Promise<Rec[]> =>
  (await verify.rows('sys_activity', { object_name: object, record_id: recordId, type: 'reassigned' }))
    .sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));
const decide = async (recordId: string, token: string): Promise<number> => {
  const request = await pendingOn(recordId);
  return (await verify.apiAs(token, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'Approved in test.' })).status;
};
const submitExpensesOf = async (owner: Person, amount: number): Promise<{ reportId: string }> => {
  const exp = await verify.hooks.run('crm_expense', 'insert',
    { name: `Reassign Hotel ${++k}`, expense_date: '2026-11-02', category: 'travel', amount }, { as: owner.token });
  const result = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', { as: owner.token, recordId: exp.id })) as Rec;
  return { reportId: String((result.reports as string[])[0]) };
};
const submitExpenses = async (owner: Person, count: number): Promise<{ reportId: string; expenseIds: string[] }> => {
  const expenseIds: string[] = [];
  for (let i = 0; i < count; i++) {
    const exp = await verify.hooks.run('crm_expense', 'insert',
      { name: `Reassign Taxi ${++k}`, expense_date: '2026-11-02', category: 'travel', amount: 40 }, { as: owner.token });
    expenseIds.push(String(exp.id));
  }
  const result = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', expenseIds.length === 1
    ? { as: owner.token, recordId: expenseIds[0] }
    : { as: owner.token, params: { _selectedIds: expenseIds } })) as Rec;
  return { reportId: String((result.reports as string[])[0]), expenseIds };
};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  manager = await signUpPerson(verify, 'manager@expense-approver-reassign.test', {
    name: 'Reassign Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  spender = await signUpPerson(verify, 'spender@expense-approver-reassign.test', {
    name: 'Reassign Spender', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  loner = await signUpPerson(verify, 'loner@expense-approver-reassign.test', {
    name: 'Reassign Loner', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  stranger = await signUpPerson(verify, 'stranger@expense-approver-reassign.test', {
    name: 'Reassign Stranger', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  await systemUpdate(verify, 'sys_user', { id: spender.id, manager_id: manager.id });
}, 180_000);

describe('an expense report reassigned by an administrator (expense_report_approval)', () => {
  it('a submitter with no manager: the blank Approver becomes the new approver, on the report and every expense, who opens and approves it', async () => {
    const { reportId, expenseIds } = await submitExpenses(loner, 2);
    expect((await report(reportId)).approver ?? null, 'no manager, so nothing stamped at submit').toBeNull();
    expect((await verify.apiAs(stranger.token, 'GET', `/data/crm_expense_report/${reportId}`)).status, 'not theirs yet').not.toBe(200);

    await reassign(reportId, stranger.id);

    await vi.waitFor(async () => expect((await report(reportId)).approver).toBe(stranger.id), { timeout: 8_000, interval: 100 });
    expect((await linesOf(reportId)).map((l) => l.approver), 'each expense follows').toEqual([stranger.id, stranger.id]);
    expect((await verify.apiAs(stranger.token, 'GET', `/data/crm_expense_report/${reportId}`)).status, 'the report is shared to them').toBe(200);
    for (const id of expenseIds) {
      expect((await verify.apiAs(stranger.token, 'GET', `/data/crm_expense/${id}`)).status, 'and so is each expense').toBe(200);
    }
    expect(await decide(reportId, stranger.token)).toBe(200);
    expect((await report(reportId)).status).toBe('approved');
  }, 60_000);

  it('a submitter with a manager: the stale Approver is replaced, and sharing moves with it', async () => {
    const { reportId, expenseIds } = await submitExpenses(spender, 1);
    expect((await report(reportId)).approver, 'stamped at submit').toBe(manager.id);

    await reassign(reportId, stranger.id);

    await vi.waitFor(async () => expect((await report(reportId)).approver).toBe(stranger.id), { timeout: 8_000, interval: 100 });
    expect((await linesOf(reportId))[0]!.approver).toBe(stranger.id);
    expect((await verify.apiAs(stranger.token, 'GET', `/data/crm_expense/${expenseIds[0]}`)).status).toBe(200);
    expect((await reassignLines('crm_expense_report', reportId)).map((l) => l.summary), 'one feed line, by name')
      .toEqual(['Approval reassigned from Reassign Manager to Reassign Stranger']);
    expect(await decide(reportId, stranger.token)).toBe(200);
    expect((await report(reportId)).status).toBe('approved');
  }, 60_000);

  it(`the finance step reassigned: the report keeps its first step's Approver (finance reads every report anyway)`, async () => {
    const { reportId } = await submitExpensesOf(spender, EXPENSE_FINANCE_REVIEW_AMOUNT);
    expect(await decide(reportId, manager.token), 'the manager approves the first step').toBe(200);
    expect((await report(reportId)).status, 'now waiting on finance').toBe('submitted');

    await reassign(reportId, stranger.id);
    await vi.waitFor(async () => expect((await pendingOn(reportId)).pending_approvers).toBe(stranger.id), { timeout: 8_000, interval: 100 });

    expect((await report(reportId)).approver, 'the first step\'s approver stays').toBe(manager.id);
    expect((await linesOf(reportId))[0]!.approver).toBe(manager.id);
  }, 60_000);
});

describe('a travel request reassigned by an administrator (expense_request_approval)', () => {
  const request = async (id: string): Promise<Rec> => (await verify.rows('crm_expense_request', { id }))[0]!;

  it('the new approver is written to the request, which they can then open and approve', async () => {
    const created = await verify.hooks.run('crm_expense_request', 'insert', {
      name: `Reassign Trip ${++k}`, destination: 'Beijing', estimated_amount: 3000, start_date: '2026-12-01', end_date: '2026-12-03',
    }, { as: spender.token });
    const id = String(created.id);
    await verify.hooks.run('crm_expense_request', 'update', { id, status: 'submitted' }, { as: spender.token });
    await vi.waitFor(async () => expect((await request(id)).approver).toBe(manager.id), { timeout: 8_000, interval: 100 });
    expect((await verify.apiAs(stranger.token, 'GET', `/data/crm_expense_request/${id}`)).status, 'not theirs yet').not.toBe(200);

    await reassign(id, stranger.id);

    await vi.waitFor(async () => expect((await request(id)).approver).toBe(stranger.id), { timeout: 8_000, interval: 100 });
    expect((await verify.apiAs(stranger.token, 'GET', `/data/crm_expense_request/${id}`)).status).toBe(200);
    expect(await decide(id, stranger.token)).toBe(200);
    expect((await request(id)).status).toBe('approved');
  }, 60_000);
});
