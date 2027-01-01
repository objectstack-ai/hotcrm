// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';

/**
 * Billed and Not Yet Billed on the project (hotcrm#2622, Project Delivery
 * phase 3 step 3b). After a Prepare Billing run the project shows what was put
 * on payment plan steps (Billed) and what is left (Not Yet Billed), and the two
 * add up to Approved to Bill; new approved time moves Not Yet Billed; deleting
 * a billing step moves its rows back; a project member reads none of the three;
 * Not Yet Billed is stored, so the people who bill filter on it, and the
 * Projects Overview's Billing by Project table (the billing list, ruling Q3 E
 * on PR #2933) keeps the projects with something left. On the shipped app
 * booted by `@objectstack/verify`.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let pm: Person;
let member: Person;
let controller: Person;
let rate: Rec;
let k = 0;

const O2C = 'app.objectstack.hotcrm.o2c';

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  pm = await signUpPerson(verify, 'pm@psa-billed.test', {
    name: 'Billed PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  member = await signUpPerson(verify, 'member@psa-billed.test', {
    name: 'Billed Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  controller = await signUpPerson(verify, 'controller@psa-billed.test', {
    name: 'Billed Controller', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
  rate = await verify.hooks.run('crm_rate_card', 'insert', {
    name: `Billed Consultant ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 60, bill_rate: 150,
  }, { as: admin });
}, 180_000);

afterAll(async () => {
  await verify?.apiAs(admin, 'PATCH', `/packages/${O2C}/enable`);
});

const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const figures = async (id: string): Promise<number[]> => {
  const p = await row('crm_project', id);
  return [p.billable_amount, p.billed_amount, p.unbilled_amount].map((v) => Number(v ?? 0));
};
const readAs = async (token: string, id: string): Promise<Rec> => {
  const res = await verify.apiAs(token, 'GET', `/data/crm_project/${id}`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as Rec;
  return (body.data ?? body.record ?? body) as Rec;
};

const prepare = async (projectId: string, through: string, who: string) => {
  const res = await verify.raw('/api/v1/actions/crm_project/prepare_billing', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who}` },
    body: JSON.stringify({ recordId: projectId, params: { through_date: through } }),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};

/** A project of `pm`'s on a seed order, the consultant staffed at 150 an hour, one approved timesheet. */
const billableProject = async () => {
  const [order] = await verify.rows('crm_sales_order', {});
  const project = await verify.hooks.run('crm_project', 'insert', {
    name: `Billed ${++k}`, kind: 'delivery', billing_type: 'time_and_materials',
    crm_account: order!.crm_account, crm_sales_order: order!.id,
  }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
  const approved = await systemInsert(verify, 'crm_timesheet', {
    owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
  });
  return { project, approved };
};
const entry = (sheet: Rec, date: string, hours: number, billable = true): Promise<Rec> =>
  systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: date, hours, is_billable: billable });
const expense = (projectId: string, date: string, amount: number, extra: Rec = {}): Promise<Rec> =>
  systemInsert(verify, 'crm_expense', {
    name: `Billed expense ${++k}`, owner_id: member.id, crm_project: projectId, expense_date: date,
    category: 'travel', amount, is_billable: true, status: 'approved', ...extra,
  });

const MONEY = ['billable_labor_amount', 'billable_expense_amount', 'billable_amount', 'billed_labor_amount', 'billed_expense_amount', 'billed_amount', 'unbilled_amount'];
/** Something left to bill: the filter of the Billing by Project table (`projects-overview.dashboard.ts`). */
const TO_BILL = { unbilled_amount: { $gt: 0 } };
const listed = (body: Rec): Rec[] => (body.records ?? body.data?.records ?? body.data ?? []) as Rec[];

describe('Billed and Not Yet Billed on the project (hotcrm#2622)', () => {
  it('after a run they add up to Approved to Bill; new approved time moves Not Yet Billed only', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 8);
    await entry(approved, '2026-03-03', 2, false);
    await expense(project.id, '2026-03-03', 230.5);
    await expense(project.id, '2026-03-04', 99, { is_billable: false });
    expect(await figures(project.id), 'nothing billed yet: all of it is left').toEqual([1430.5, 0, 1430.5]);

    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    const after = await row('crm_project', project.id);
    expect([after.billed_labor_amount, after.billed_expense_amount], 'one hop each: the stamped entries and expenses').toEqual([1200, 230.5]);
    expect(await figures(project.id), 'Billed + Not Yet Billed = Approved to Bill').toEqual([1430.5, 1430.5, 0]);

    // New approved time after the run: Approved to Bill and Not Yet Billed
    // move together; Billed holds.
    await entry(approved, '2026-03-05', 2);
    await expense(project.id, '2026-03-06', 40);
    expect(await figures(project.id)).toEqual([1770.5, 1430.5, 340]);
    // A submitted expense is not approved: it moves none of the three.
    await expense(project.id, '2026-03-06', 55, { status: 'submitted' });
    expect(await figures(project.id)).toEqual([1770.5, 1430.5, 340]);

    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    expect(await figures(project.id)).toEqual([1770.5, 1770.5, 0]);
    // Own budget (as hotcrm#2855 / d66957a): two Prepare Billing runs and six fixture writes; 1.1 s locally; the default 5 s is too tight on a loaded CI shard.
  }, 15_000);

  it('deleting a billing step moves its rows back to Not Yet Billed', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 4);
    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    expect(await figures(project.id)).toEqual([600, 600, 0]);
    const [step] = await verify.rows('crm_billing_milestone', { crm_project: project.id });
    const del = await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${step!.id}`);
    expect(del.status).toBe(200);
    expect(await figures(project.id)).toEqual([600, 0, 600]);
    // Own budget (as hotcrm#2855 / d66957a): a run, then a delete that clears the stamps; 0.6 s locally; the default 5 s is too tight on a loaded CI shard.
  }, 15_000);

  it('a project member reads none of the three figures; the project manager and finance read all three', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 1);
    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    const seen = await readAs(member.token, project.id);
    expect(seen.name, 'the member reads the project').toBe(project.name);
    for (const f of MONEY) expect(f in seen ? seen[f] : undefined, `member reads no ${f}`).toBeUndefined();
    for (const who of [pm.token, controller.token]) {
      const p = await readAs(who, project.id);
      expect([p.billable_amount, p.billed_amount, p.unbilled_amount]).toEqual([150, 150, 0]);
    }
    // Own budget (as hotcrm#2855 / d66957a): a run and three readers; 0.5 s locally; the default 5 s is too tight on a loaded CI shard.
  }, 15_000);

  it('Not Yet Billed is stored: the project manager and finance filter on it over REST, and the Billing by Project table keeps the projects with something left', async () => {
    const left = await billableProject();
    await entry(left.approved, '2026-03-02', 1);
    const done = await billableProject();
    await entry(done.approved, '2026-03-02', 1);
    expect((await prepare(done.project.id, '2026-03-08', pm.token)).status).toBe(200);
    // A stored column, so the query is answered by the database, run as the
    // people who bill (no list view carries it: ruling Q3 E on PR #2933).
    for (const who of [pm.token, controller.token]) {
      const res = await verify.apiAs(who, 'GET', `/data/crm_project?filter=${encodeURIComponent(JSON.stringify(TO_BILL))}&top=200`);
      expect(res.status).toBe(200);
      const ids = listed(await res.json()).map((p) => p.id);
      expect(ids).toContain(left.project.id);
      expect(ids).not.toContain(done.project.id);
    }
    // The dashboard's billing list: the table's own binding, as the project manager.
    const dashboard = verify.metadata.items<Rec>('dashboard').find((d) => d.name === 'projects_overview')!;
    const table = (dashboard.widgets as Rec[]).find((w) => w.id === 'billing_by_project')!;
    expect(table.filter, 'the table keeps the projects with something left to bill').toEqual(TO_BILL);
    const dataset = verify.metadata.items<Rec>('dataset').find((d) => d.name === 'project_financials')!;
    const rows = ((await verify.kernel.getService<Rec>('analytics').queryDataset(dataset, {
      dimensions: table.dimensions, measures: table.values, runtimeFilter: table.filter,
    }, await verify.contextFor(pm.token))).rows ?? []) as Rec[];
    const names = rows.map((row) => Object.values(row).find((v) => typeof v === 'string'));
    expect(names).toContain(left.project.name);
    expect(names).not.toContain(done.project.name);
    // Own budget (as hotcrm#2855 / d66957a): two projects, a run, two REST readers and a dataset query; 0.6 s locally; the default 5 s is too tight on a loaded CI shard.
  }, 15_000);

  it('a project member is refused a filter on Not Yet Billed, and lists projects without any billing field', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 1);
    // The filter reads a field hidden from the member: refused, not answered
    // with a guess. It is why no list view may carry it.
    const refused = await verify.apiAs(member.token, 'GET', `/data/crm_project?filter=${encodeURIComponent(JSON.stringify(TO_BILL))}`);
    expect(refused.status).toBe(403);
    const res = await verify.apiAs(member.token, 'GET', '/data/crm_project?top=200');
    expect(res.status).toBe(200);
    const mine = listed(await res.json()).find((p) => p.id === project.id);
    expect(mine, 'the member lists the project').toBeTruthy();
    for (const f of MONEY) expect(f in mine! ? mine![f] : undefined, `member lists no ${f}`).toBeUndefined();
  });

  it('a project member aggregating the billing measures of project_financials is refused', async () => {
    const analytics = verify.kernel.getService<Rec>('analytics');
    const dataset = verify.metadata.items<Rec>('dataset').find((d) => d.name === 'project_financials')!;
    const as = async (token: string) => {
      const ctx = await verify.contextFor(token);
      return analytics.queryDataset(dataset, { measures: ['billed_labor_sum', 'billed_expense_sum', 'billed_sum', 'unbilled_sum', 'approved_to_bill_sum'] }, ctx);
    };
    await expect(as(member.token)).rejects.toThrow(/not permitted to aggregate/);
    const rows = ((await as(pm.token)).rows ?? []) as Rec[];
    expect(rows, 'the project manager is answered').toHaveLength(1);
  });

  it('with Order to Cash disabled the project still reads, and the figures keep their values', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    expect((await verify.apiAs(admin, 'PATCH', `/packages/${O2C}/disable`)).status).toBe(200);
    try {
      const p = await readAs(pm.token, project.id);
      expect([p.billable_amount, p.billed_amount, p.unbilled_amount]).toEqual([300, 300, 0]);
      // New approved time still moves Not Yet Billed while Order to Cash is off.
      await entry(approved, '2026-03-03', 1);
      const q = await readAs(pm.token, project.id);
      expect([q.billable_amount, q.billed_amount, q.unbilled_amount]).toEqual([450, 300, 150]);
    } finally {
      expect((await verify.apiAs(admin, 'PATCH', `/packages/${O2C}/enable`)).status).toBe(200);
    }
    // Own budget (as hotcrm#2855 / d66957a): a run, then a package disable and enable that reload the registry; 1.5 s locally, over 5 s on a CI shard (38475ee); the default 5 s is too tight on a loaded CI shard.
  }, 15_000);
});
