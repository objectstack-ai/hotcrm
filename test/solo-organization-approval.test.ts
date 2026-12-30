// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, landedFlowRuns, notificationsTo, signUpPerson, submitDealForApproval } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A one-person organization's approvals (hotcrm#2654, item 2), on the shipped
 * app booted by `@objectstack/verify`. The boot's organization has one member,
 * the dev admin (its owner and a platform administrator), until the last case
 * adds a second.
 *
 * Ruled on the card (2026-11-21): nobody approves a request they submitted, an
 * administrator included, and a one-person organization gets its approvals by
 * adding a member who can approve. Every HotCRM approval step sets
 * `excludeSubmitter` with `admin_rescue` (or a Finance Controller fallback
 * that degrades to it) — the timesheet, expense report and travel request
 * flows from the start, the deal, account, lead, and project flows since
 * hotcrm#2944 — so the sole member's
 * submission resolves to no one. Before objectstack#35316 the request then sat
 * in Submitted with nobody told. From the platform fix (PR #35661, carried
 * since 19.0.0-next.3) the request still opens on the slate that names no
 * one, and:
 *
 *   - its timeline carries the platform's note naming the remedy;
 *   - the submitter is told in their Inbox (`approval.comment`, the
 *     `approvalNoApprover` sentence);
 *   - the submitter's own Approve is refused (403 `FORBIDDEN`) with the same
 *     remedy.
 *
 * The cases below pin that for the five timesheet and expense flows, for a
 * project initiation and a large deal, and pin that the remedy
 * works: a colleague added, the request reassigned to them, their approval
 * closes the timesheet and moves the project's cost.
 *
 * The administrator's repair in `src/psa/objects/timesheet.hook.ts` (an
 * administrator may set Approved or Rejected by hand) does not reach the
 * sole member's own pending timesheet: the approval holds it locked
 * (409 `RECORD_LOCKED`), and a recalled one is a Draft, which the state
 * machine never moves to Approved. It does reach a timesheet that is
 * Submitted with no approval request at all (one written Submitted by the
 * system, or on a deployment where approvals do not run, hotcrm#2570): there
 * the administrator's hand-set Approved on their own timesheet is accepted.
 * That is the repair the hook documents; whether it should exclude the
 * administrator's own timesheet is a question for the card, not decided here.
 *
 * Wording is the platform's and is not pinned: the cases assert codes, keys,
 * and that the notice, the timeline note and the refusal name one remedy.
 */

let verify: VerifyStack;
let admin: string;
let me: string;
let project: Rec;
let accountId: string;
let k = 0;

const insert = (object: string, doc: Rec): Promise<Rec> => verify.hooks.run(object, 'insert', doc, { as: admin });
const update = (object: string, doc: Rec): Promise<Rec> => verify.hooks.run(object, 'update', doc, { as: admin });
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const num = (v: unknown): number => Number(v ?? 0);

/** The one request on `recordId`, whatever its status. */
const requestOf = async (recordId: string): Promise<Rec> => {
  const rows = await verify.rows('sys_approval_request', { record_id: recordId });
  expect(rows, `one approval request on ${recordId}`).toHaveLength(1);
  return rows[0]!;
};

/** The approvers a request is pending on, however the row stores the slate. */
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};

/**
 * What the sole member sees after submitting `recordId` (run of `flowName`):
 * the flow waits at its approval node, the request is pending on no one, the
 * timeline carries a system note, the Inbox holds the platform's "no one can
 * approve" notice about this request, and its body is that note. Returns the
 * request and the remedy sentence.
 */
const expectToldNoOneCanApprove = async (flowName: string, recordId: string): Promise<{ request: Rec; remedy: string }> => {
  const [run] = await landedFlowRuns(verify, flowName, recordId);
  expect(run!.status, `${flowName} waits at its approval`).toBe('paused');
  const request = await requestOf(recordId);
  expect(request.status).toBe('pending');
  expect(request.submitter_id).toBe(me);
  expect(slate(request), 'nobody is on the slate: not the submitter, not another administrator').toEqual([]);

  const notice = await vi.waitFor(async () => {
    const rows = (await notificationsTo(verify, me, 'approval.comment'))
      .filter((n) => String(n.payload?.actionUrl ?? '').endsWith(`request=${request.id}`));
    expect(rows, 'the submitter is told once').toHaveLength(1);
    return rows[0]!;
  }, { timeout: 10_000, interval: 100 });
  expect(notice.payload.keyedText).toMatchObject({
    titleKey: 'messages.approvalNoApproverTitle',
    bodyKey: 'messages.approvalNoApprover',
  });
  const remedy = String(notice.payload.body);
  expect(remedy).not.toBe('');

  const timeline = await verify.rows('sys_approval_action', { request_id: request.id });
  const notes = timeline.filter((a) => a.action === 'comment' && a.actor_id == null).map((a) => String(a.comment));
  expect(notes, 'the request\'s history says the same').toContain(remedy);
  return { request, remedy };
};

/** The sole member's own Approve on `request`: refused, naming the remedy. */
const expectOwnApproveRefused = async (request: Rec, remedy: string): Promise<void> => {
  const res = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'My own.' });
  expect(res.status).toBe(403);
  const body = (await res.json()) as Rec;
  expect(body.code).toBe('FORBIDDEN');
  expect(String(body.userMessage), 'the refusal names the remedy the notice gave').toContain(remedy);
  expect((await requestOf(String(request.record_id))).status, 'nothing was decided').toBe('pending');
};

/** A timesheet of 8 hours by the sole member, submitted. */
const submittedTimesheet = async (start: string): Promise<Rec> => {
  const end = new Date(Date.parse(`${start}T00:00:00Z`) + 6 * 86_400_000).toISOString().slice(0, 10);
  const sheet = await insert('crm_timesheet', { crm_project: project.id, period_start: start, period_end: end });
  expect(sheet.approver, 'the sole member is the project\'s Project Manager, so its approver').toBe(me);
  await insert('crm_time_entry', { crm_timesheet: sheet.id, entry_date: start, hours: 8 });
  await update('crm_timesheet', { id: sheet.id, status: 'submitted' });
  return sheet;
};

/** Submit for Reimbursement on one expense, as the sole member: the report it made. */
const submittedReport = async (projectId: string | null): Promise<string> => {
  const expense = await insert('crm_expense', {
    name: `Taxi ${++k}`, ...(projectId ? { crm_project: projectId } : {}), expense_date: '2026-11-03', category: 'travel', amount: 40,
  });
  const result = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', { as: admin, params: { _selectedIds: [expense.id] } })) as Rec;
  const reports = result.reports as string[];
  expect(reports).toHaveLength(1);
  return reports[0]!;
};

/** A travel request by the sole member, submitted. */
const submittedTrip = async (projectId: string | null): Promise<string> => {
  const trip = await insert('crm_expense_request', {
    name: `Site visit ${++k}`, destination: 'Chengdu', start_date: '2026-12-14', end_date: '2026-12-16', estimated_amount: 4200,
    ...(projectId ? { crm_project: projectId } : {}),
  });
  await update('crm_expense_request', { id: trip.id, status: 'submitted' });
  return trip.id;
};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  me = String((await verify.contextFor(admin)).userId);
  expect((await verify.rows('sys_user', {})).map((u) => u.id), 'a one-person organization').toEqual([me]);
  expect(await verify.rows('sys_member', {}), 'one member').toHaveLength(1);

  // The sole member's project. Project initiation excludes its submitter
  // (hotcrm#2944), so the sole member cannot initiate a project through the
  // approval: that is its own case below. The project the timesheet and
  // expense cases run on is written Active by the system, and its Project
  // Manager comes from the real member door.
  const [account] = await verify.rows('crm_account', {});
  accountId = String(account!.id);
  const card = await insert('crm_rate_card', { name: `Solo Consultant ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 300, bill_rate: 600 });
  const [seeded] = await verify.seed('crm_project', [{ name: `Solo Practice ${++k}`, crm_account: accountId, kind: 'delivery', status: 'active', owner_id: me }]);
  await insert('crm_project_member', { crm_project: seeded!.id, person: me, responsibility: 'project_manager', rate_card: card.id });
  project = await row('crm_project', String(seeded!.id));
  expect(project.project_manager).toBe(me);
}, 180_000);

describe('a one-person organization is told that no one can approve what it submits (objectstack#35316)', () => {
  it('a timesheet (timesheet_approval)', async () => {
    const sheet = await submittedTimesheet('2026-11-02');
    const { request, remedy } = await expectToldNoOneCanApprove('timesheet_approval', sheet.id);
    await expectOwnApproveRefused(request, remedy);
    expect((await row('crm_timesheet', sheet.id)).status).toBe('submitted');
    expect(num((await row('crm_project', project.id)).actual_labor_cost), 'no hours reach the project\'s cost').toBe(0);
  });

  it('an expense report on a project (expense_report_project_approval)', async () => {
    const reportId = await submittedReport(project.id);
    const { request, remedy } = await expectToldNoOneCanApprove('expense_report_project_approval', reportId);
    await expectOwnApproveRefused(request, remedy);
  });

  it('an expense report with no project (expense_report_approval: no manager, no Finance Controller)', async () => {
    const reportId = await submittedReport(null);
    const { request, remedy } = await expectToldNoOneCanApprove('expense_report_approval', reportId);
    await expectOwnApproveRefused(request, remedy);
  });

  it('a travel request on a project (expense_request_project_approval)', async () => {
    const tripId = await submittedTrip(project.id);
    const { request, remedy } = await expectToldNoOneCanApprove('expense_request_project_approval', tripId);
    await expectOwnApproveRefused(request, remedy);
  });

  it('a travel request with no project (expense_request_approval: no manager, no Finance Controller)', async () => {
    const tripId = await submittedTrip(null);
    const { request, remedy } = await expectToldNoOneCanApprove('expense_request_approval', tripId);
    await expectOwnApproveRefused(request, remedy);
  });
});

describe('a one-person organization cannot approve its own project or large deal (hotcrm#2944)', () => {
  /**
   * These two steps route to a POSITION (Project Director / PMO, Sales
   * Manager), and in a one-person organization nobody holds it. Measured on
   * 19.0.0-next.5: with no administrator but the submitter for `admin_rescue`
   * to hand it to (another administrator would take it, pinned in
   * `test/approval-exclude-submitter.test.ts`), the request opens pending on
   * the position itself, so the
   * first person given the position can decide it, and the sole member, its
   * submitter, cannot. Before hotcrm#2944 the steps did not exclude the
   * submitter, and the sole member approved their own request as
   * administrator (this file's setup did exactly that for its project).
   */
  const expectPendingOnPosition = async (flowName: string, recordId: string, positions: string[]): Promise<Rec> => {
    const [run] = await landedFlowRuns(verify, flowName, recordId);
    expect(run!.status, `${flowName} waits at its approval`).toBe('paused');
    const request = await requestOf(recordId);
    expect(request.status).toBe('pending');
    expect(request.submitter_id).toBe(me);
    expect(slate(request), 'pending on the unheld position, not on the submitter').toEqual(positions.map((p) => `position:${p}`));
    const own = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'My own.' });
    expect(own.status, 'the submitter may not approve their own request, administrator or not').toBe(403);
    expect(((await own.json()) as Rec).code).toBe('FORBIDDEN');
    expect((await requestOf(recordId)).status, 'nothing was decided').toBe('pending');
    return request;
  };

  it('a project initiation (project_initiation_approval)', async () => {
    const draft = await insert('crm_project', { name: `Solo Initiation ${++k}`, crm_account: accountId, kind: 'delivery' });
    const version = await insert('crm_project_budget', { crm_project: draft.id });
    await insert('crm_project_budget_line', { crm_project_budget: version.id, category: 'other', description: 'Delivery', quantity: 1, unit_cost: 10_000 });
    await update('crm_project', { id: draft.id, status: 'in_approval' });
    await expectPendingOnPosition('project_initiation_approval', draft.id, ['crm_project_director', 'crm_pmo']);
    expect((await row('crm_project', draft.id)).status).toBe('in_approval');
  });

  it('a large deal (opportunity_approval): it stays pending until someone else decides it, or it is withdrawn', async () => {
    // hotcrm#3206: created before Proposal and sent with Submit for Approval.
    const deal = await insert('crm_opportunity', {
      name: `Solo Deal ${++k}`, stage: 'needs_analysis', amount: 150_000, close_date: '2030-06-30', crm_account: accountId,
    });
    await submitDealForApproval(verify, String(deal.id), admin);
    const request = await expectPendingOnPosition('opportunity_approval', deal.id, ['crm_sales_manager']);
    expect((await row('crm_opportunity', deal.id)).approval_status).toBe('pending');
    // Withdrawing is the submitter's own way out, and it is not refused.
    expect((await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/recall`, { comment: 'Back.' })).status).toBe(200);
    await vi.waitFor(async () => expect((await row('crm_opportunity', deal.id)).approval_status).toBe('not_required'), { timeout: 10_000, interval: 100 });
  });
});

describe('the administrator\'s repair (timesheet_stamps) and the sole member\'s own timesheet', () => {
  it('cannot set their own pending timesheet Approved: the approval holds it locked', async () => {
    const sheet = await submittedTimesheet('2026-11-09');
    const request = await requestOf(sheet.id);
    const res = await verify.apiAs(admin, 'PATCH', `/data/crm_timesheet/${sheet.id}`, { status: 'approved' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as Rec).code).toBe('RECORD_LOCKED');
    expect((await row('crm_timesheet', sheet.id)).status).toBe('submitted');
    expect((await requestOf(sheet.id)).status).toBe('pending');
    expect(num((await row('crm_project', project.id)).actual_labor_cost)).toBe(0);

    // Recalled, it is a Draft again, and Draft never moves to Approved.
    expect((await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/recall`, { comment: 'Back.' })).status).toBe(200);
    await vi.waitFor(async () => expect((await row('crm_timesheet', sheet.id)).status).toBe('draft'), { timeout: 10_000, interval: 100 });
    const fromDraft = await verify.apiAs(admin, 'PATCH', `/data/crm_timesheet/${sheet.id}`, { status: 'approved' });
    expect(fromDraft.ok, 'the state machine refuses Draft → Approved').toBe(false);
    expect(((await fromDraft.json()) as Rec).code).toBe('VALIDATION_FAILED');
    expect((await row('crm_timesheet', sheet.id)).status).toBe('draft');
  });

  it('can set Approved on their own timesheet that is Submitted with no approval request (the repair the hook documents)', async () => {
    // Written Submitted by the system, so no approval opened on it: the state
    // a deployment without approvals leaves every submission in (hotcrm#2570).
    const [sheet] = await verify.seed('crm_timesheet', [{
      name: `Unrouted ${++k}`, crm_project: project.id, period_start: '2026-11-16', period_end: '2026-11-22',
      status: 'submitted', owner_id: me, approver: me,
    }]);
    expect(await verify.rows('sys_approval_request', { record_id: sheet!.id }), 'no approval runs on it').toEqual([]);
    const res = await verify.apiAs(admin, 'PATCH', `/data/crm_timesheet/${sheet!.id}`, { status: 'approved' });
    expect(res.status).toBe(200);
    expect((await row('crm_timesheet', sheet!.id)).status).toBe('approved');
  });
});

describe('the remedy the notice names: add a member, reassign the request to them', () => {
  it('a colleague added and handed the request approves the timesheet, and its hours reach the project', async () => {
    const sheet = await submittedTimesheet('2026-11-23');
    const { request } = await expectToldNoOneCanApprove('timesheet_approval', sheet.id);
    const before = num((await row('crm_project', project.id)).actual_labor_cost);

    const colleague = await signUpPerson(verify, 'colleague@solo-organization.test', {
      name: 'Solo Colleague', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
    });
    const reassigned = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/reassign`, { to: colleague.id, comment: 'Over to you.' });
    expect(reassigned.status, 'the organization\'s administrator may hand the slot over').toBe(200);
    expect(slate(await requestOf(sheet.id))).toEqual([colleague.id]);

    expect((await verify.apiAs(colleague.token, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'Approved.' })).status).toBe(200);
    expect((await requestOf(sheet.id)).status).toBe('approved');
    expect((await row('crm_timesheet', sheet.id)).status).toBe('approved');
    expect(num((await row('crm_project', project.id)).actual_labor_cost) - before, '8 hours at 300').toBe(2400);
  });
});
