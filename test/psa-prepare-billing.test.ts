// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import { PrepareBillingAction } from '../src/psa/actions/billing.actions';
import { flowRuns, hotcrmStack, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Prepare Billing (hotcrm#2621, Project Delivery phase 3 step 3a): a
 * project's approved billable time and expenses go on one new payment plan
 * step under the project's order, or its contract, and each row taken is
 * stamped with the step, so the next run takes only what is new. On the
 * shipped app booted by `@objectstack/verify`, driven as the project manager,
 * a project member, finance and an administrator.
 *
 * The fixture builds what a person would have by then: a project staffed at a
 * rate card, an approved timesheet with its hours, and approved billable
 * expenses. They are written as the system (the approvals that produce them
 * are pinned in `psa-approvals.test.ts`); the run itself is the person's
 * click through the real action door.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let pm: Person;
let member: Person;
let finance: Person;
let manager: Person;
let controller: Person;
let director: Person;
let pmo: Person;
let rate: Rec;
let k = 0;

const O2C = 'app.objectstack.hotcrm.o2c';
const FAIL_PACKAGE = 'test.psa-prepare-billing';
/** Arms the failure the transaction case forces: the stamp of this expense is refused. */
const armed: { failStampOf?: string; steal?: { project: string; row: string; to: string } } = {};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  pm = await signUpPerson(verify, 'pm@psa-prepare-billing.test', {
    name: 'Billing PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  member = await signUpPerson(verify, 'member@psa-prepare-billing.test', {
    name: 'Billing Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  finance = await signUpPerson(verify, 'ar@psa-prepare-billing.test', {
    name: 'Billing Receivables', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  manager = await signUpPerson(verify, 'manager@psa-prepare-billing.test', {
    name: 'Billing Sales Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  controller = await signUpPerson(verify, 'controller@psa-prepare-billing.test', {
    name: 'Billing Controller', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
  director = await signUpPerson(verify, 'director@psa-prepare-billing.test', {
    name: 'Billing Director', positions: ['crm_project_director'], permissionSets: ['project_manager', 'finance_controller'],
  });
  pmo = await signUpPerson(verify, 'pmo@psa-prepare-billing.test', {
    name: 'Billing PMO', positions: ['crm_pmo'], permissionSets: ['project_manager', 'finance_controller'],
  });
  rate = await verify.hooks.run('crm_rate_card', 'insert', {
    name: `Billing Consultant ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 60, bill_rate: 150,
  }, { as: admin });
  // The forced failure (a database refusing one write midway): an
  // engine-registered hook that refuses the stamp of one armed expense.
  const ql = verify.kernel.getService<Rec>('objectql');
  ql.registerHook('beforeUpdate', async (ctx: Rec) => {
    const data = ctx.input?.data ?? ctx.input;
    const id = ctx.input?.id ?? data?.id ?? ctx.previous?.id;
    if (!armed.failStampOf || id !== armed.failStampOf || !data?.crm_billing_milestone) return;
    throw new Error('forced failure: this stamp is refused');
  }, { object: 'crm_expense', priority: 10, packageId: FAIL_PACKAGE });
  // Another run taking a row first, inside this run's unit: once the run has
  // read its rows and written its step, the armed row is stamped onto another
  // step by a write that rides the run's own context.
  ql.registerHook('afterInsert', async (ctx: Rec) => {
    const data = ctx.input?.data ?? ctx.input;
    const steal = armed.steal;
    if (!steal || (data?.crm_project ?? ctx.result?.crm_project) !== steal.project) return;
    armed.steal = undefined;
    await ql.update('crm_time_entry', { id: steal.row, crm_billing_milestone: steal.to }, { where: { id: steal.row }, context: ctx.input?.options?.context ?? { isSystem: true } });
  }, { object: 'crm_billing_milestone', priority: 10, packageId: FAIL_PACKAGE });
}, 180_000);

afterAll(async () => {
  verify?.kernel.getService<Rec>('objectql').unregisterHooksByPackage?.(FAIL_PACKAGE);
  await verify?.apiAs(admin, 'PATCH', `/packages/${O2C}/enable`);
});

const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const stepsOf = (projectId: string): Promise<Rec[]> => verify.rows('crm_billing_milestone', { crm_project: projectId });

/** One click of Prepare Billing, as `who`, through the action door. */
const prepare = async (projectId: string, through: string, who: string) => {
  const res = await verify.raw('/api/v1/actions/crm_project/prepare_billing', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who}` },
    body: JSON.stringify({ recordId: projectId, params: { through_date: through } }),
  });
  const body = (await res.json()) as Rec;
  return { status: res.status, code: body.error?.code as string | undefined, message: body.error?.message as string | undefined, data: (body.data ?? body) as Rec, body };
};

/**
 * A project of `pm`'s on a seed order (or contract), the consultant staffed at
 * 150 an hour, one approved timesheet for the week of 2026-03-02 and one draft
 * timesheet for the week after.
 */
const billableProject = async (opts: { source?: 'order' | 'contract' | 'none'; billing?: string } = {}) => {
  const source = opts.source ?? 'order';
  const [order] = await verify.rows('crm_sales_order', {});
  const [contract] = await verify.rows('crm_contract', {});
  const doc: Rec = { name: `Billing ${++k}`, kind: 'delivery', billing_type: opts.billing ?? 'time_and_materials' };
  if (source === 'order') Object.assign(doc, { crm_account: order!.crm_account, crm_sales_order: order!.id });
  else if (source === 'contract') Object.assign(doc, { crm_account: contract!.crm_account, crm_contract: contract!.id });
  else doc.crm_account = contract!.crm_account;
  const project = await verify.hooks.run('crm_project', 'insert', doc, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
  const approved = await systemInsert(verify, 'crm_timesheet', {
    owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
  });
  const draft = await systemInsert(verify, 'crm_timesheet', {
    owner_id: member.id, crm_project: project.id, period_start: '2026-03-09', period_end: '2026-03-15', status: 'draft',
  });
  return { project: await row('crm_project', project.id), order, contract, approved, draft };
};
const entry = (sheet: Rec, date: string, hours: number, billable = true): Promise<Rec> =>
  systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: date, hours, is_billable: billable });
const expense = (projectId: string, date: string, amount: number, extra: Rec = {}): Promise<Rec> =>
  systemInsert(verify, 'crm_expense', {
    name: `Billing expense ${++k}`, owner_id: member.id, crm_project: projectId, expense_date: date,
    category: 'travel', amount, is_billable: true, status: 'approved', ...extra,
  });

describe('a project manager runs Prepare Billing (hotcrm#2621)', () => {
  it('one step under the project\'s order holds the approved billable time and expenses, and the rows taken are stamped with it', async () => {
    const { project, order, approved, draft } = await billableProject();
    const e1 = await entry(approved, '2026-03-02', 8);
    const e2 = await entry(approved, '2026-03-03', 4);
    const unbillable = await entry(approved, '2026-03-04', 2, false);
    const onDraft = await entry(draft, '2026-03-09', 8);
    const x1 = await expense(project.id, '2026-03-03', 230.5);
    const notBillable = await expense(project.id, '2026-03-03', 99, { is_billable: false });
    const pending = await expense(project.id, '2026-03-04', 80, { status: 'submitted' });
    const later = await expense(project.id, '2026-03-20', 70);
    expect([e1.bill_amount, e2.bill_amount], 'fixture: the rate card is copied').toEqual([1200, 600]);

    const run = await prepare(project.id, '2026-03-15', pm.token);
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const steps = await stepsOf(project.id);
    expect(steps, 'one step names the project').toHaveLength(1);
    const step = steps[0]!;
    expect(step.planned_amount, '8 h + 4 h at 150, plus the one approved billable expense').toBe(2030.5);
    expect([step.crm_sales_order, step.crm_account]).toEqual([order!.id, order!.crm_account]);
    expect(step.name).toBe(`${project.project_number} 2026-03-02 – 2026-03-15`);

    for (const r of [e1, e2]) expect((await row('crm_time_entry', r.id)).crm_billing_milestone, 'billed').toBe(step.id);
    expect((await row('crm_expense', x1.id)).crm_billing_milestone).toBe(step.id);
    for (const r of [unbillable, onDraft]) expect((await row('crm_time_entry', r.id)).crm_billing_milestone ?? null, 'not taken').toBeNull();
    for (const r of [notBillable, pending, later]) expect((await row('crm_expense', r.id)).crm_billing_milestone ?? null, 'not taken').toBeNull();
    expect((await row('crm_timesheet', approved.id)).status, 'the stamp went through the approved timesheet\'s lock').toBe('approved');

    // Finance records the payment against the step, as for any step.
    await verify.hooks.run('crm_payment', 'insert', {
      crm_billing_milestone: step.id, payment_date: '2026-03-31', amount: 2030.5,
    }, { as: finance.token });
    expect((await row('crm_billing_milestone', step.id)).received_amount).toBe(2030.5);
  });

  it('a second run takes only what is new; with nothing new it refuses and creates nothing', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-05', pm.token)).status).toBe(200);
    const fresh = await entry(approved, '2026-03-06', 1);
    const second = await prepare(project.id, '2026-03-08', pm.token);
    expect(second.status, JSON.stringify(second.body)).toBe(200);
    const steps = (await stepsOf(project.id)).sort((a, b) => a.planned_amount - b.planned_amount);
    expect(steps.map((s) => s.planned_amount)).toEqual([150, 300]);
    expect((await row('crm_time_entry', fresh.id)).crm_billing_milestone).toBe(steps[0]!.id);

    const third = await prepare(project.id, '2026-03-08', pm.token);
    expect([third.status, third.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(third.message).toBe('There is no approved billable time or expense up to 2026-03-08 that is not billed yet.');
    expect(await stepsOf(project.id), 'nothing created').toHaveLength(2);
  });

  it('a project with no order goes on its contract; with neither it refuses and says to link one', async () => {
    const onContract = await billableProject({ source: 'contract' });
    await entry(onContract.approved, '2026-03-02', 1);
    expect((await prepare(onContract.project.id, '2026-03-08', pm.token)).status).toBe(200);
    const [step] = await stepsOf(onContract.project.id);
    expect([step!.crm_contract, step!.crm_sales_order ?? null]).toEqual([onContract.contract!.id, null]);

    const loose = await billableProject({ source: 'none' });
    await entry(loose.approved, '2026-03-02', 1);
    const refused = await prepare(loose.project.id, '2026-03-08', pm.token);
    expect([refused.status, refused.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(refused.message).toContain('Link this project to its order or its contract first');
    expect(await stepsOf(loose.project.id)).toEqual([]);
  });

  it('a Non-billable project is not billed', async () => {
    const { project, approved } = await billableProject({ billing: 'non_billable' });
    const e = await entry(approved, '2026-03-02', 1);
    const refused = await prepare(project.id, '2026-03-08', pm.token);
    expect([refused.status, refused.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(refused.message).toBe('This project is Non-billable, so it is not billed.');
    expect(await stepsOf(project.id)).toEqual([]);
    expect((await row('crm_time_entry', e.id)).crm_billing_milestone ?? null).toBeNull();
  });
});

/**
 * Whether the button is offered on `project` to `who`: the action's `visible`,
 * through the platform's own evaluator, over the object permissions the server
 * publishes to that person, as the console evaluates it.
 */
const offered = async (who: Person, positions: string[], project: Rec): Promise<boolean> => {
  const res = await verify.apiAs(who.token, 'GET', '/auth/me/permissions');
  expect(res.status, await res.clone().text()).toBe(200);
  const body = (await res.json()) as Rec;
  const permissions = (body.data ?? body).objects as Rec;
  expect(permissions, 'the permissions answer carries no objects map').toBeTruthy();
  const result = ExpressionEngine.evaluate<boolean>(PrepareBillingAction.visible as never, {
    user: { id: who.id, positions }, record: project, permissions: permissions as never,
  });
  expect(result.ok, `prepare_billing.visible did not evaluate: ${JSON.stringify(result)}`).toBe(true);
  return (result as Rec).value === true;
};

describe('who may bill, and who sees what was billed (hotcrm#2621)', () => {
  it('a project member is not offered the action and cannot run it: the body refuses them before anything is written, and they do not see the billed-on field', async () => {
    const { project, approved, order } = await billableProject();
    expect(await offered(pm, ['crm_project_manager'], project), 'control: offered to the manager').toBe(true);
    expect(await offered(member, ['crm_project_member'], project)).toBe(false);
    const e = await entry(approved, '2026-03-02', 1);
    // Since 19.1 (objectstack 26b7542, ADR-0106 amendment "an action's
    // handler") a field named only in a script action's handler no longer
    // withholds the action, so the member's `/meta/action` serves it, where
    // 19.0 withheld it and the run door answered 404. Whether `/meta` lists
    // it is the platform's to decide and is not pinned here. What this app
    // decides is pinned: the button's `visible` asks for read on plan steps,
    // which the member's set does not grant, and the body judges the caller
    // before it reads anything else, so a member's run is refused 403 with the
    // app's own sentence, writes nothing, and carries no value of the
    // project's order (a field the member's set hides).
    const refused = await prepare(project.id, '2026-03-08', member.token);
    expect([refused.status, refused.code], JSON.stringify(refused.body)).toEqual([403, 'FORBIDDEN']);
    expect(refused.message).toBe('Only the project\'s manager, a project director, the PMO or an administrator prepares billing.');
    expect(JSON.stringify(refused.body)).not.toContain(String(order!.id));
    expect(await stepsOf(project.id)).toEqual([]);

    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    const asMember = await verify.apiAs(member.token, 'GET', `/data/crm_time_entry/${e.id}`);
    expect(asMember.status).toBe(200);
    const read = (await asMember.json()) as Rec;
    const record = (read.data ?? read.record ?? read) as Rec;
    expect(record.hours, 'the member reads their own entry').toBe(1);
    expect('crm_billing_milestone' in record, 'but not which step it was billed on').toBe(false);
    const asManager = (await (await verify.apiAs(pm.token, 'GET', `/data/crm_time_entry/${e.id}`)).json()) as Rec;
    expect(((asManager.data ?? asManager.record ?? asManager) as Rec).crm_billing_milestone, 'control: the manager reads it').toBeTruthy();
  });

  it('a finance controller, who reads every project and its plan steps, is refused before anything is written', async () => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 1);
    const refused = await prepare(project.id, '2026-03-08', controller.token);
    expect([refused.status, refused.code], JSON.stringify(refused.body)).toEqual([403, 'FORBIDDEN']);
    expect(refused.message).toBe('Only the project\'s manager, a project director, the PMO or an administrator prepares billing.');
    expect(await stepsOf(project.id)).toEqual([]);
  });

  it('a project manager still cannot create or edit a plan step by hand', async () => {
    const { project, order } = await billableProject();
    const created = await verify.apiAs(pm.token, 'POST', '/data/crm_billing_milestone', {
      name: 'By hand', crm_sales_order: order!.id, crm_account: order!.crm_account, crm_project: project.id,
      planned_amount: 1, planned_date: '2026-03-31',
    });
    expect(created.status).toBe(403);
    const { approved } = await billableProject();
    await entry(approved, '2026-03-02', 1);
    const [any] = await verify.rows('crm_billing_milestone', {});
    const edited = await verify.apiAs(pm.token, 'PATCH', `/data/crm_billing_milestone/${any!.id}`, { planned_amount: 1 });
    expect(edited.status).toBe(403);
  });

  it('a person cannot stamp the billed-on field: the project manager is refused by the field, and a member\'s write on a draft stamps nothing', async () => {
    const { project, approved, draft } = await billableProject();
    const locked = await entry(approved, '2026-03-02', 1);
    const open = await entry(draft, '2026-03-09', 1);
    const other = await billableProject();
    await entry(other.approved, '2026-03-02', 1);
    await prepare(other.project.id, '2026-03-08', pm.token);
    const [someStep] = await stepsOf(other.project.id);

    // `project_manager` carries a read-only Billed On row (hotcrm#2941, ruled
    // A, comment 7766568012), which votes the field not editable: a project
    // manager's write that carries it is refused whole by the field check,
    // before the timesheet lock is asked.
    const onLocked = await verify.apiAs(pm.token, 'PATCH', `/data/crm_time_entry/${locked.id}`, { crm_billing_milestone: someStep!.id });
    expect(onLocked.status, 'the field refuses the project manager').toBe(403);
    expect(((await onLocked.json()) as Rec).code, 'refused as a field write').toBe('PERMISSION_DENIED');
    await verify.apiAs(member.token, 'PATCH', `/data/crm_time_entry/${open.id}`, { crm_billing_milestone: someStep!.id });
    for (const r of [locked, open]) expect((await row('crm_time_entry', r.id)).crm_billing_milestone ?? null, 'not stamped by a person').toBeNull();
    expect(project.id).toBeTruthy();
  });
});

describe('one transaction: a run that fails midway leaves nothing behind (hotcrm#2621)', () => {
  it('a forced failure after the hours are stamped leaves no step and no stamp, and the next run bills each row once', async () => {
    const { project, approved } = await billableProject();
    const e1 = await entry(approved, '2026-03-02', 2);
    const e2 = await entry(approved, '2026-03-03', 2);
    const x1 = await expense(project.id, '2026-03-03', 40);
    const x2 = await expense(project.id, '2026-03-04', 60);
    armed.failStampOf = x2.id;
    let failed;
    try {
      failed = await prepare(project.id, '2026-03-08', pm.token);
    } finally {
      armed.failStampOf = undefined;
    }
    // Not a refusal of the action's own: the error leaves as it came, after
    // the transaction has rolled back. A hook that throws a plain error is
    // answered by the platform as its own 400 HOOK_ABORTED (measured), with
    // the hook's sentence; it is no longer dressed up as a CONFLICT to retry.
    expect([failed.status, failed.code], JSON.stringify(failed.body)).toEqual([400, 'HOOK_ABORTED']);
    expect(failed.message).toBe('forced failure: this stamp is refused');
    expect(await stepsOf(project.id), 'no step').toEqual([]);
    for (const r of [e1, e2]) expect((await row('crm_time_entry', r.id)).crm_billing_milestone ?? null, 'no stamp').toBeNull();
    for (const r of [x1, x2]) expect((await row('crm_expense', r.id)).crm_billing_milestone ?? null, 'no stamp').toBeNull();

    const retry = await prepare(project.id, '2026-03-08', pm.token);
    expect(retry.status, JSON.stringify(retry.body)).toBe(200);
    const steps = await stepsOf(project.id);
    expect(steps.map((s) => s.planned_amount), 'each row billed once: 4 h at 150 plus 100').toEqual([700]);
    for (const r of [e1, e2]) expect((await row('crm_time_entry', r.id)).crm_billing_milestone).toBe(steps[0]!.id);
    for (const r of [x1, x2]) expect((await row('crm_expense', r.id)).crm_billing_milestone).toBe(steps[0]!.id);
  });
});

describe('two runs at the same time (hotcrm#2621)', () => {
  it('six hours at 150, two clicks at once: exactly one 900 step, and the other run is refused', async () => {
    const { project, approved } = await billableProject();
    const rows: Rec[] = [];
    for (let d = 2; d <= 7; d++) rows.push(await entry(approved, `2026-03-0${d}`, 1));
    const runs = await Promise.all([prepare(project.id, '2026-03-08', pm.token), prepare(project.id, '2026-03-08', pm.token)]);
    const statuses = runs.map((r) => `${r.status} ${r.code ?? ''}`.trim()).sort();
    expect(runs.filter((r) => r.status === 200), JSON.stringify(runs.map((r) => r.body))).toHaveLength(1);
    const loser = runs.find((r) => r.status !== 200)!;
    expect([[409, 'CONFLICT'], [400, 'VALIDATION_FAILED']], statuses.join(' | ')).toContainEqual([loser.status, loser.code]);
    const steps = await stepsOf(project.id);
    expect(steps.map((st) => st.planned_amount), 'one step, each hour once').toEqual([900]);
    for (const r of rows) expect((await row('crm_time_entry', r.id)).crm_billing_milestone).toBe(steps[0]!.id);
  });

  it('a row another run billed between the read and the stamp: the stamps fall short of the rows summed, so the run is refused and rolled back', async () => {
    const { project, approved } = await billableProject();
    const rows: Rec[] = [];
    for (let d = 2; d <= 4; d++) rows.push(await entry(approved, `2026-03-0${d}`, 1));
    const [elsewhere] = await verify.rows('crm_billing_milestone', {});
    armed.steal = { project: project.id, row: rows[1]!.id, to: elsewhere!.id };
    let run;
    try {
      run = await prepare(project.id, '2026-03-08', pm.token);
    } finally {
      armed.steal = undefined;
    }
    expect([run.status, run.code], JSON.stringify(run.body)).toEqual([409, 'CONFLICT']);
    expect(await stepsOf(project.id), 'no step').toEqual([]);
    for (const r of rows) expect((await row('crm_time_entry', r.id)).crm_billing_milestone ?? null, 'rolled back, the other write with it').toBeNull();
  });
});

describe('who runs it (hotcrm#2621)', () => {
  it.each([
    ['a project director', () => director.token],
    ['the PMO', () => pmo.token],
    ['an administrator', () => admin],
  ])('%s, who does not manage the project, bills it', async (_who, token) => {
    const { project, approved } = await billableProject();
    await entry(approved, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08', token());
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect((await stepsOf(project.id)).map((st) => st.planned_amount)).toEqual([300]);
  });
});

describe('the order\'s total moving leaves a billing step alone (ruling B1 on hotcrm#2926)', () => {
  const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
  const asAdmin = (object: string, op: 'insert' | 'update', doc: Rec): Promise<Rec> => verify.hooks.run(object, op, doc, { as: admin });
  /** An order written as Confirmed (an import: no step is generated for it) at 10,000. */
  const confirmedOrder = async (): Promise<Rec> => {
    const [account] = await verify.rows('crm_account', {});
    // An import writes as the system: a person creates an order only as a Draft (hotcrm#3090).
    return systemInsert(verify, 'crm_sales_order', {
      name: `Billed order ${++k}`, crm_account: account!.id, status: 'confirmed', order_date: '2026-03-01', subtotal: 10_000, payment_terms: 'net_30',
    });
  };
  /** The order's total to 12,000, the way a rep corrects one: back to Draft, then the amount. */
  const raiseTotal = async (orderId: string): Promise<void> => {
    await asAdmin('crm_sales_order', 'update', { id: orderId, status: 'draft' });
    await asAdmin('crm_sales_order', 'update', { id: orderId, subtotal: 12_000 });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_amount_plan_step', orderId)).toHaveLength(1));
  };

  it('the reviewer\'s case: a 300 billing step, the only step of its order, stays 300 when the total goes from 10,000 to 12,000', async () => {
    const order = await confirmedOrder();
    expect(await verify.rows('crm_billing_milestone', { crm_sales_order: order.id }), 'fixture: an imported Confirmed order has no step').toEqual([]);
    const project = await verify.hooks.run('crm_project', 'insert', {
      name: `Billed on order ${++k}`, kind: 'delivery', billing_type: 'time_and_materials', crm_account: order.crm_account, crm_sales_order: order.id,
    }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
    const sheet = await systemInsert(verify, 'crm_timesheet', {
      owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
    });
    await entry(sheet, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    const [step] = await stepsOf(project.id);
    expect([step!.planned_amount, step!.origin, step!.crm_sales_order]).toEqual([300, 'billing', order.id]);

    await raiseTotal(order.id);
    expect((await row('crm_billing_milestone', step!.id)).planned_amount, 'the billed total stays the rows\' total').toBe(300);
    expect((await row('crm_sales_order', order.id)).plan_differs, 'the order says its plan differs').toBe(true);
  });

  it('control: a sole step typed by hand still follows the total, and a generated one says where it came from', async () => {
    const order = await confirmedOrder();
    const manual = await asAdmin('crm_billing_milestone', 'insert', {
      name: `Advance ${++k}`, crm_sales_order: order.id, planned_amount: 300, planned_date: '2026-03-31',
    });
    expect((await row('crm_billing_milestone', manual.id)).origin).toBe('manual');
    await raiseTotal(order.id);
    await settle(async () => expect((await row('crm_billing_milestone', manual.id)).planned_amount).toBe(12_000));

    const [account] = await verify.rows('crm_account', {});
    const fresh = await asAdmin('crm_sales_order', 'insert', {
      name: `Confirmed by hand ${++k}`, crm_account: account!.id, status: 'draft', order_date: '2026-03-01', subtotal: 5_000, payment_terms: 'net_30',
    });
    // Approved before (hotcrm#3090), so the admin's Confirm confirms it directly.
    await systemUpdate(verify, 'crm_sales_order', { id: fresh.id, approved_amount: 1_000_000_000 });
    await asAdmin('crm_sales_order', 'update', { id: fresh.id, status: 'confirmed' });
    await settle(async () => expect(await verify.rows('crm_billing_milestone', { crm_sales_order: fresh.id })).toHaveLength(1));
    expect((await verify.rows('crm_billing_milestone', { crm_sales_order: fresh.id }))[0]!.origin).toBe('order_confirmation');
  });
});

describe('deleting a billing step (hotcrm#2621, objectstack#34899)', () => {
  it('an administrator\'s delete clears the rows it billed, so the next run bills them again', async () => {
    const { project, approved } = await billableProject();
    const e = await entry(approved, '2026-03-02', 1);
    const x = await expense(project.id, '2026-03-03', 10);
    await prepare(project.id, '2026-03-08', pm.token);
    const [step] = await stepsOf(project.id);
    const deleted = await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${step!.id}`);
    expect(deleted.status).toBe(200);
    expect((await row('crm_time_entry', e.id)).crm_billing_milestone ?? null).toBeNull();
    expect((await row('crm_expense', x.id)).crm_billing_milestone ?? null).toBeNull();
    expect((await prepare(project.id, '2026-03-08', pm.token)).status).toBe(200);
    expect((await stepsOf(project.id)).map((s) => s.planned_amount)).toEqual([160]);
  });

  it('a sales manager deletes a step that billed time: Billed On is cleared on its time and expenses, and the next run bills them again', async () => {
    const { project, approved } = await billableProject();
    const e = await entry(approved, '2026-03-02', 1);
    const x = await expense(project.id, '2026-03-03', 10);
    await prepare(project.id, '2026-03-08', pm.token);
    const [step] = await stepsOf(project.id);
    expect([step!.planned_amount, (await row('crm_time_entry', e.id)).crm_billing_milestone], 'fixture: the step billed the hour and the expense').toEqual([160, step!.id]);
    // Ruling A on hotcrm#3035 (2026-12-29): on 19.1 the platform clears the
    // billed rows' Billed On by the reference's set-null (objectstack#12597),
    // so a sales manager, who deletes plan steps, deletes this one too.
    const deleted = await verify.apiAs(manager.token, 'DELETE', `/data/crm_billing_milestone/${step!.id}`);
    expect(deleted.status, await deleted.clone().text()).toBe(200);
    expect(await stepsOf(project.id), 'the step is gone').toEqual([]);
    expect((await row('crm_time_entry', e.id)).crm_billing_milestone ?? null, 'the hour is no longer billed').toBeNull();
    expect((await row('crm_expense', x.id)).crm_billing_milestone ?? null, 'the expense is no longer billed').toBeNull();
    const rerun = await prepare(project.id, '2026-03-08', pm.token);
    expect(rerun.status, JSON.stringify(rerun.body)).toBe(200);
    const [again] = await stepsOf(project.id);
    expect(again!.planned_amount, 'the next run takes the hour and the expense again').toBe(160);
    expect((await row('crm_time_entry', e.id)).crm_billing_milestone).toBe(again!.id);
    expect((await row('crm_expense', x.id)).crm_billing_milestone).toBe(again!.id);
  });
});

describe('with Order to Cash disabled (hotcrm#2621)', () => {
  it('the action refuses with a sentence before it writes anything, the button\'s gate reads false, and enabling brings every stored value back', async () => {
    const { project, approved } = await billableProject();
    const billed = await entry(approved, '2026-03-02', 1);
    await prepare(project.id, '2026-03-05', pm.token);
    const [step] = await stepsOf(project.id);
    const fresh = await entry(approved, '2026-03-06', 1);
    const can = async (): Promise<Rec | undefined> => {
      const body = (await (await verify.apiAs(pm.token, 'GET', '/auth/me/permissions')).json()) as Rec;
      return ((body.data ?? body).objects ?? {}).crm_billing_milestone;
    };
    expect((await can())?.allowRead, 'control: Order to Cash on, the button\'s gate reads the step').toBe(true);

    expect((await verify.apiAs(admin, 'PATCH', `/packages/${O2C}/disable`)).status).toBe(200);
    try {
      expect(await can(), 'the gate `current_user.can("crm_billing_milestone", "read")` answers false').toBeUndefined();
      const refused = await prepare(project.id, '2026-03-08', pm.token);
      expect([refused.status, refused.code], JSON.stringify(refused.body)).toEqual([400, 'VALIDATION_FAILED']);
      expect(refused.message).toBe('Order to Cash is turned off, so there is no payment plan to bill on. Ask an administrator to turn it on.');
      expect((await row('crm_time_entry', fresh.id)).crm_billing_milestone ?? null, 'nothing stamped').toBeNull();
      const project_ = await verify.apiAs(pm.token, 'GET', `/data/crm_project/${project.id}`);
      expect(project_.status, 'the project still opens').toBe(200);
    } finally {
      expect((await verify.apiAs(admin, 'PATCH', `/packages/${O2C}/enable`)).status).toBe(200);
    }
    expect(await stepsOf(project.id), 'no step was left in the disabled module').toHaveLength(1);
    expect((await row('crm_billing_milestone', step!.id)).crm_project, 'the step\'s project is back').toBe(project.id);
    expect((await row('crm_time_entry', billed.id)).crm_billing_milestone, 'the stamp is back').toBe(step!.id);
  }, 60_000);
});
