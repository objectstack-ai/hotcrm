// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { PSA_ON } from './helpers/psa-composition';

type Rec = Record<string, any>;

/**
 * ═══ Expense approvals are found in the Inbox, not in two lists (hotcrm#3024) ═══
 *
 * Reports to Approve and Requests to Approve filtered on the record's
 * Approver, which stays blank when a step waits on the Finance Controller
 * position (a submitter with no manager), so a controller found nothing there
 * while a report waited on her. The maintainer ruled option G on 2026-12-28:
 * both entries leave the menus, and the Inbox, which lists every request that
 * waits on the reader, is the one place. The views themselves stay.
 *
 * Driven on the shipped app booted by `@objectstack/verify`, as the two people
 * the ruling names: a Finance Controller and a line manager.
 */
const GONE = ['nav_expense_reports_to_approve', 'nav_travel_requests_to_approve'];
const INBOX = 'nav_approval_requests';

let verify: VerifyStack;
let finance: Person;
let manager: Person;
let spender: Person;
let loner: Person;
let k = 0;

const walk = (nodes: Rec[]): Rec[] => nodes.flatMap((n) => (n.type === 'group' ? walk((n.children ?? []) as Rec[]) : [n]));

/** The app's navigation ids as `who` is served them. */
const navIds = async (app: string, who: Person): Promise<string[]> => {
  const res = await verify.apiAs(who.token, 'GET', `/meta/app/${app}`);
  expect(res.status, `${app} is served`).toBe(200);
  const body = (await res.json()) as Rec;
  return walk(((body.item ?? body.data ?? body).navigation ?? []) as Rec[]).map((i) => String(i.id));
};

/** The record ids in `who`'s approvals Inbox: what waits on them. */
const inbox = async (who: Person): Promise<string[]> => {
  const res = await verify.apiAs(who.token, 'GET', `/approvals/requests?status=pending&approverId=${who.id}`);
  expect(res.status, await res.clone().text()).toBe(200);
  return (((await res.json()) as Rec).data as Rec[] ?? []).map((r) => String(r.record_id));
};

/** Submit for Reimbursement on one new expense, as `who`; the report it made. */
const submittedReport = async (who: Person): Promise<string> => {
  const exp = await verify.hooks.run('crm_expense', 'insert', {
    name: `Taxi ${++k}`, expense_date: '2026-11-02', category: 'travel', amount: 40,
  }, { as: who.token });
  const result = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', { as: who.token, recordId: exp.id })) as Rec;
  return String((result.reports as string[])[0]);
};

/** A travel request filed and submitted by `who`. */
const submittedRequest = async (who: Person): Promise<string> => {
  const req = await verify.hooks.run('crm_expense_request', 'insert', {
    name: `Customer visit ${++k}`, destination: 'Shanghai', start_date: '2026-12-01', end_date: '2026-12-03', estimated_amount: 3000,
  }, { as: who.token });
  await verify.hooks.run('crm_expense_request', 'update', { id: req.id, status: 'submitted' }, { as: who.token });
  return String(req.id);
};

beforeAll(async () => {
  verify = await hotcrmStack();
  finance = await signUpPerson(verify, 'finance@expense-out-of-menu.test', {
    name: 'Menu Finance', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
  manager = await signUpPerson(verify, 'manager@expense-out-of-menu.test', {
    name: 'Menu Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  // A project member with Project Delivery in the build, a sales rep without it (hotcrm#3214).
  spender = await signUpPerson(verify, 'spender@expense-out-of-menu.test', PSA_ON
    ? { name: 'Menu Spender', positions: ['crm_project_member'], permissionSets: ['project_member'] }
    : { name: 'Menu Spender', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  loner = await signUpPerson(verify, 'loner@expense-out-of-menu.test', {
    name: 'Menu Loner', positions: ['crm_marketing_user'], permissionSets: ['marketing_user'],
  });
  await systemUpdate(verify, 'sys_user', { id: spender.id, manager_id: manager.id });
}, 120_000);

describe('the two to-approve lists are in no menu; the Inbox is (hotcrm#3024, option G)', () => {
  it.each([['a Finance Controller', () => finance], ['a line manager', () => manager]])(
    '%s is served the Expenses app with the Inbox and without either list',
    async (_, who) => {
      const ids = await navIds('crm_expenses', who());
      expect(ids).toContain(INBOX);
      for (const id of GONE) expect(ids, id).not.toContain(id);
      expect(ids, 'the other entries stay').toEqual(expect.arrayContaining(['nav_my_expenses', 'nav_my_expense_reports', 'nav_my_travel_requests']));
    },
  );

  it.runIf(PSA_ON)('the Project Delivery app keeps My Expenses and the Inbox, and no longer carries Reports to Approve', async () => {
    const ids = await navIds('crm_psa', finance);
    expect(ids).toEqual(expect.arrayContaining([INBOX, 'nav_my_expenses', 'nav_my_travel_requests']));
    for (const id of GONE) expect(ids, id).not.toContain(id);
  });

  it('the two views stay in the booted app', () => {
    const names = verify.metadata.items<Rec>('view')
      .flatMap((v) => Object.values((v.listViews ?? {}) as Rec) as Rec[])
      .map((v) => v.name);
    expect(names).toEqual(expect.arrayContaining(['expense_reports_to_approve', 'travel_requests_to_approve']));
  });
});

describe('the Inbox lists what waits on the reader, where the lists missed it', () => {
  it('a report by a submitter with no manager is in the Finance Controller\'s Inbox, Approver blank', async () => {
    const id = await submittedReport(loner);
    const [stored] = await verify.rows('crm_expense_report', { id });
    expect(stored!.approver ?? null, 'nothing stamped: the step waits on a position').toBeNull();
    expect(await inbox(finance)).toContain(id);
    expect(await inbox(manager), 'not the manager\'s to decide').not.toContain(id);
  });

  it('a travel request by a traveler with no manager is in the Finance Controller\'s Inbox', async () => {
    const id = await submittedRequest(loner);
    expect(await inbox(finance)).toContain(id);
    expect(await inbox(manager)).not.toContain(id);
  });

  it('a line manager finds their report\'s and their request\'s step in their own Inbox', async () => {
    const report = await submittedReport(spender);
    const request = await submittedRequest(spender);
    const mine = await inbox(manager);
    expect(mine).toContain(report);
    expect(mine).toContain(request);
    expect(await inbox(finance), 'the first step is the manager\'s').not.toContain(report);
  });
});
