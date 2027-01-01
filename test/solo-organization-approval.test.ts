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
 * that degrades to it) — the expense report and travel request flows from
 * the start, the deal, account and lead flows since hotcrm#2944 — so the sole
 * member's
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
 * The cases below pin that for the expense report and travel request flows
 * and for a large deal, and pin that the remedy works: a colleague added, the
 * request reassigned to them, their approval closes the report.
 *
 * Project Delivery's cases (its timesheet, a report and a trip on a project,
 * a project initiation, and the administrator's timesheet repair) left with
 * that module (hotcrm#3214); they are kept whole in
 * `parked/project-delivery/test/solo-organization-approval.test.ts`.
 *
 * Wording is the platform's and is not pinned: the cases assert codes, keys,
 * and that the notice, the timeline note and the refusal name one remedy.
 */

let verify: VerifyStack;
let admin: string;
let me: string;
let accountId: string;
let k = 0;

const insert = (object: string, doc: Rec): Promise<Rec> => verify.hooks.run(object, 'insert', doc, { as: admin });
const update = (object: string, doc: Rec): Promise<Rec> => verify.hooks.run(object, 'update', doc, { as: admin });
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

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

/** Submit for Reimbursement on one expense, as the sole member: the report it made. */
const submittedReport = async (): Promise<string> => {
  const expense = await insert('crm_expense', {
    name: `Taxi ${++k}`, expense_date: '2026-11-03', category: 'travel', amount: 40,
  });
  const result = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', { as: admin, params: { _selectedIds: [expense.id] } })) as Rec;
  const reports = result.reports as string[];
  expect(reports).toHaveLength(1);
  return reports[0]!;
};

/** A travel request by the sole member, submitted. */
const submittedTrip = async (): Promise<string> => {
  const trip = await insert('crm_expense_request', {
    name: `Site visit ${++k}`, destination: 'Chengdu', start_date: '2026-12-14', end_date: '2026-12-16', estimated_amount: 4200,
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

  const [account] = await verify.rows('crm_account', {});
  accountId = String(account!.id);
}, 180_000);

describe('a one-person organization is told that no one can approve what it submits (objectstack#35316)', () => {
  it('an expense report (expense_report_approval: no manager, no Finance Controller)', async () => {
    const reportId = await submittedReport();
    const { request, remedy } = await expectToldNoOneCanApprove('expense_report_approval', reportId);
    await expectOwnApproveRefused(request, remedy);
  });

  it('a travel request (expense_request_approval: no manager, no Finance Controller)', async () => {
    const tripId = await submittedTrip();
    const { request, remedy } = await expectToldNoOneCanApprove('expense_request_approval', tripId);
    await expectOwnApproveRefused(request, remedy);
  });
});

describe('a one-person organization cannot approve its own large deal (hotcrm#2944)', () => {
  /**
   * The step routes to a POSITION (Sales Manager; Project Delivery's
   * initiation, to Project Director / PMO, did too), and in a one-person organization nobody holds it. Measured on
   * 19.0.0-next.5: with no administrator but the submitter for `admin_rescue`
   * to hand it to (another administrator would take it, pinned in
   * `test/approval-exclude-submitter.test.ts`), the request opens pending on
   * the position itself, so the
   * first person given the position can decide it, and the sole member, its
   * submitter, cannot. Before hotcrm#2944 the steps did not exclude the
   * submitter, and the sole member approved their own request as
   * administrator.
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

describe('the remedy the notice names: add a member, reassign the request to them', () => {
  it('a colleague added and handed the request approves the expense report', async () => {
    const reportId = await submittedReport();
    const { request } = await expectToldNoOneCanApprove('expense_report_approval', reportId);

    const colleague = await signUpPerson(verify, 'colleague@solo-organization.test', {
      name: 'Solo Colleague', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
    });
    const reassigned = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/reassign`, { to: colleague.id, comment: 'Over to you.' });
    expect(reassigned.status, 'the organization\'s administrator may hand the slot over').toBe(200);
    expect(slate(await requestOf(reportId))).toEqual([colleague.id]);

    expect((await verify.apiAs(colleague.token, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'Approved.' })).status).toBe(200);
    expect((await requestOf(reportId)).status).toBe('approved');
    await vi.waitFor(async () => expect((await row('crm_expense_report', reportId)).status).toBe('approved'), { timeout: 10_000, interval: 100 });
  });
});
