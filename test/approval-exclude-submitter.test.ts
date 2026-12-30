// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, submitDealForApproval, type Person } from './helpers/verify-stack';

/**
 * Nobody approves a request they submitted (hotcrm#2944, ruling Q2 = A,
 * 2026-12-06): every approval step HotCRM ships declares `excludeSubmitter`.
 *
 * Before this change ten steps did not — the large-deal manager and director
 * steps, the qualification, status-change, account and lead-conversion
 * reviews, and both steps of project budget and project initiation. On those,
 * a rep who also held the Sales Manager position was on the slate of their
 * own deal, and an administrator's reassign could hand a step to the person
 * who submitted it (the platform refuses that only on a step that declares
 * `excludeSubmitter`). The expense, timesheet and quote-discount steps
 * already declared it; the ruling puts every step on the same footing, so
 * whether you may approve yourself no longer depends on which approval it is.
 *
 * With the submitter excluded, a bench that held only them is empty, and
 * `onEmptyApprovers: 'admin_rescue'` hands the step to the organization's
 * administrators. The one-person organization (the only administrator is the
 * submitter) is pinned in `test/solo-organization-approval.test.ts`.
 */

type Rec = Record<string, any>;

/** The ten steps the ruling named, by flow and node. */
const RULED_STEPS: ReadonlyArray<readonly [string, string]> = [
  ['opportunity_approval', 'manager_review'],
  ['opportunity_approval', 'director_signoff'],
  ['opportunity_qualification_approval', 'qualification_review'],
  ['opportunity_status_change_approval', 'status_review'],
  ['account_approval', 'account_review'],
  ['lead_conversion_approval', 'conversion_review'],
  ['project_budget_approval', 'leadership_review'],
  ['project_budget_approval', 'finance_review'],
  ['project_initiation_approval', 'leadership_review'],
  ['project_initiation_approval', 'finance_review'],
];

let verify: VerifyStack;
let admin: string;
let adminId: string;
let rep: Person;
let accountId: string;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  adminId = String((await verify.contextFor(admin)).userId);
  // A rep who also holds the Sales Manager position, and the only holder of
  // it: before this change they were the whole slate of their own deal.
  rep = await signUpPerson(verify, 'rep-manager@approval-exclude-submitter.test', {
    name: 'Rep Manager', positions: ['crm_sales_rep', 'crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Exclude Submitter Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
}, 180_000);

const approvalNodes = (): Array<{ flow: string; node: Rec }> =>
  verify.metadata.items<Rec>('flow').flatMap((flow) =>
    ((flow.nodes ?? []) as Rec[]).filter((n) => n.type === 'approval').map((node) => ({ flow: String(flow.name), node })));

describe('every approval step excludes its submitter', () => {
  it('each of the ten steps the ruling named declares excludeSubmitter', () => {
    const nodes = approvalNodes();
    for (const [flow, id] of RULED_STEPS) {
      const hit = nodes.find((n) => n.flow === flow && n.node.id === id);
      expect(hit, `${flow}.${id} is a shipped approval step`).toBeTruthy();
      expect(hit!.node.config?.excludeSubmitter, `${flow}.${id}`).toBe(true);
    }
  });

  it('no shipped approval step leaves it out', () => {
    const missing = approvalNodes().filter(({ node }) => node.config?.excludeSubmitter !== true).map(({ flow, node }) => `${flow}.${node.id}`);
    expect(missing).toEqual([]);
  });
});

const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_opportunity', { id }))[0]!;
const pending = async (id: string): Promise<Rec[]> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id })).filter((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};

describe('a Sales Manager\'s own large deal (opportunity_approval)', () => {
  it('is not on their own slate: it is rescued to the administrator, who approves it', async () => {
    const [deal] = await verify.seed('crm_opportunity', [{
      name: 'Own Large Deal', stage: 'proposal', amount: 42_000, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id,
    }]);
    const id = String(deal!.id);
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 150_000 }, { as: rep.token });
    // A save sends nothing (hotcrm#3206): the rep presses Submit for Approval.
    // A sales manager's deal goes to their own manager, and with none to
    // another sales manager; with none of those, to the administrator.
    await submitDealForApproval(verify, id, rep.token);
    const request = await vi.waitFor(async () => {
      const open = await pending(id);
      expect(open).toHaveLength(1);
      return open[0]!;
    }, { timeout: 15_000, interval: 100 });
    expect(request.submitter_id).toBe(rep.id);
    expect(slate(request), 'the submitter is off the slate; the empty bench is rescued to the administrator').toEqual([adminId]);

    const own = await verify.apiAs(rep.token, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'My own deal.' });
    expect(own.status).toBe(403);
    expect(((await own.json()) as Rec).code).toBe('FORBIDDEN');
    expect((await stored(id)).approval_status).toBe('pending');

    // The administrator may not hand the step back to the person who submitted it.
    const back = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/reassign`, { to: rep.id, comment: 'Yours.' });
    expect(back.ok, 'a reassign to the submitter is refused').toBe(false);
    expect(slate((await pending(id))[0]!)).toEqual([adminId]);

    const res = await verify.apiAs(admin, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'Approved.' });
    expect(res.status, await res.clone().text()).toBe(200);
    await vi.waitFor(async () => expect((await stored(id)).approval_status).toBe('approved'), { timeout: 15_000, interval: 100 });
  });
});

/**
 * An unstaffed position in an organization with another administrator.
 * `admin_rescue` hands the empty step to the organization's administrators,
 * the submitter excluded (`@objectstack/plugin-approvals`): it waits on the
 * position itself only when no administrator but the submitter exists, the
 * one-person case in `test/solo-organization-approval.test.ts`. Runs last in
 * this file, because the second administrator it adds would also join the
 * rescue slate of the case above.
 */
describe('an unstaffed position, and an administrator other than the submitter', () => {
  it('a project the administrator sends for initiation goes to the other administrator, not to the position', async () => {
    const token = await verify.signUp('second.admin@approval-exclude-submitter.test', undefined, 'Second Admin');
    const secondId = String((await verify.contextFor(token)).userId);
    const [member] = await verify.rows('sys_member', { user_id: secondId });
    const promoted = await verify.apiAs(admin, 'POST', '/auth/organization/update-member-role', { memberId: member!.id, role: 'admin' });
    expect(promoted.status, 'fixture: the dev admin promotes the member').toBe(200);
    expect(await verify.rows('sys_user_position', { position: 'crm_project_director' }), 'fixture: nobody is Project Director').toEqual([]);
    expect(await verify.rows('sys_user_position', { position: 'crm_pmo' }), 'fixture: nobody is PMO').toEqual([]);

    const insert = (object: string, doc: Rec): Promise<Rec> => verify.hooks.run(object, 'insert', doc, { as: admin });
    const project = await insert('crm_project', { name: 'Rescued Initiation', crm_account: accountId, kind: 'delivery' });
    const version = await insert('crm_project_budget', { crm_project: project.id });
    await insert('crm_project_budget_line', { crm_project_budget: version.id, category: 'other', description: 'Delivery', quantity: 1, unit_cost: 10_000 });
    await verify.hooks.run('crm_project', 'update', { id: project.id, status: 'in_approval' }, { as: admin });

    const request = await vi.waitFor(async () => {
      const open = (await verify.rows('sys_approval_request', { record_id: project.id })).filter((r) => r.status === 'pending');
      expect(open).toHaveLength(1);
      return open[0]!;
    }, { timeout: 15_000, interval: 100 });
    expect(request.submitter_id).toBe(adminId);
    expect(slate(request), 'rescued to the other administrator; never the submitter, never left on the position').toEqual([secondId]);
  }, 60_000);
});
