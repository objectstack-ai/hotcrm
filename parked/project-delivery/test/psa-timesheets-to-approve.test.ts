// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Timesheets to Approve holds what the reader is asked to decide
 * (hotcrm#3098). A project manager is stamped as the approver of their own
 * timesheet on a project they manage, but nobody approves their own hours: the
 * request goes to an administrator, so the timesheet is not in the manager's
 * list. The same list, and its two expense counterparts, say so when empty.
 */
let verify: VerifyStack;
let admin: Rec;
let pm: Person;
let consultant: Person;
let project: Rec;

const insert = (object: string, doc: Rec, as: string): Promise<Rec> => verify.hooks.run(object, 'insert', doc, { as });

/** A timesheet of one line, submitted by its owner. */
const submitted = async (who: Person): Promise<string> => {
  const line = await insert('crm_time_entry', { crm_project: project.id, entry_date: '2026-06-01', hours: 4 }, who.token);
  await verify.hooks.run('crm_timesheet', 'update', { id: line.crm_timesheet, status: 'submitted' }, { as: who.token });
  return String(line.crm_timesheet);
};

const shippedView = (name: string): Rec => {
  const view = verify.metadata.items<Rec>('view')
    .flatMap((v) => Object.values((v.listViews ?? {}) as Rec) as Rec[])
    .find((v) => v.name === name);
  expect(view, `the booted app serves ${name}`).toBeTruthy();
  return view!;
};

/** The view's rows as `who` reads them: its own filter sent to the data API. */
const listed = async (name: string, who: Person): Promise<string[]> => {
  const view = shippedView(name);
  const OPERATOR: Record<string, string> = { equals: '$eq', not_equals: '$ne' };
  const where = { $and: (view.filter as Rec[]).map((rule) => {
    expect(Object.keys(OPERATOR), `rule on ${rule.field}`).toContain(rule.operator);
    return { [rule.field]: { [OPERATOR[rule.operator]!]: rule.value } };
  }) };
  const res = await verify.apiAs(who.token, 'GET',
    `/data/${view.data.object}?filter=${encodeURIComponent(JSON.stringify(where))}&top=500`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as Rec;
  return ((body.records ?? body.data?.records ?? body.data) as Rec[]).map((r) => String(r.id));
};

beforeAll(async () => {
  verify = await hotcrmStack();
  const token = await verify.signIn();
  [admin] = await verify.rows('sys_user', { email: 'admin@objectos.ai' }) as [Rec];
  pm = await signUpPerson(verify, 'pm@psa-to-approve.test', {
    name: 'To Approve PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  consultant = await signUpPerson(verify, 'consultant@psa-to-approve.test', {
    name: 'To Approve Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  const [account] = await verify.rows('crm_account', {});
  const rate = await insert('crm_rate_card', { name: 'To Approve Consultant', seniority: 'intermediate', unit: 'hour', cost_rate: 50, bill_rate: 120 }, token);
  project = await insert('crm_project', { name: 'To Approve Rollout', crm_account: account!.id, kind: 'delivery' }, pm.token);
  for (const [person, responsibility] of [[pm, 'project_manager'], [consultant, 'consultant']] as const) {
    await insert('crm_project_member', { crm_project: project.id, person: person.id, responsibility, rate_card: rate.id }, pm.token);
  }
  for (const status of ['in_approval', 'approved', 'active']) await systemUpdate(verify, 'crm_project', { id: project.id, status });
}, 120_000);

describe('Timesheets to Approve (#3098)', () => {
  it('lists a team member\'s submitted timesheet for the project manager, and not the manager\'s own', async () => {
    const theirs = await submitted(consultant);
    const own = await submitted(pm);

    const [sheet] = await verify.rows('crm_timesheet', { id: own });
    expect(sheet, 'the manager is the approver stamped on their own').toMatchObject({ approver: pm.id, owner_id: pm.id, status: 'submitted' });
    const [request] = await verify.rows('sys_approval_request', { record_id: own, status: 'pending' });
    expect(request, 'a request is open').toBeTruthy();
    expect(request!.pending_approvers, 'an administrator is asked, not the manager').toBe(admin.id);

    const ids = await listed('timesheets_to_approve', pm);
    expect(ids, 'what the manager is asked to decide').toContain(theirs);
    expect(ids, 'the manager\'s own waits for an administrator').not.toContain(own);
  });

  it.each(['timesheets_to_approve', 'expense_reports_to_approve', 'travel_requests_to_approve'])(
    '%s says nothing waits for approval when empty', (name) => {
      expect(shippedView(name).emptyState?.title).toMatch(/nothing waiting for your approval/i);
    },
  );
});
