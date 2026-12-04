// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { flowRuns, hotcrmStack, runShippedHook, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';
import billingMilestoneHooks from '../src/o2c/objects/billing_milestone.hook';

/**
 * Prepare Billing reduces the order's automatic full-amount step (hotcrm#2934,
 * the maintainer's ruling Q1 = B on #2933, variant B-1): the step the order's
 * confirmation generated (`origin = order_confirmation`) gives up what each
 * run bills, in the run's own transaction, and is deleted at zero. So the
 * plan still adds up to the order, *Payment Plan Differs* stays empty, and
 * the expected receipts are not counted twice. A deleted billing step gives
 * its amount back. On the shipped app booted by `@objectstack/verify`, the
 * run clicked by the project manager through the action door.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let pm: Person;
let member: Person;
let finance: Person;
let rate: Rec;
let k = 0;

const PKG = 'test.psa-prepare-billing-order-step';
/** Arms a writer that moves the order's generated step while a run is inside its unit. */
/** Each compare-and-set write on a plan step first moves `step` to the next amount in `to`. */
const armed: { nudge?: { step: string; to: number[] } } = {};
let nudging = false;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  pm = await signUpPerson(verify, 'pm@psa-order-step.test', {
    name: 'Order Step PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  member = await signUpPerson(verify, 'member@psa-order-step.test', {
    name: 'Order Step Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  finance = await signUpPerson(verify, 'ar@psa-order-step.test', {
    name: 'Order Step Receivables', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  rate = await verify.hooks.run('crm_rate_card', 'insert', {
    name: `Order Step Consultant ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 60, bill_rate: 150,
  }, { as: admin });
  // Another writer between the run's read of the generated step and its
  // write: as the run's compare-and-set write reaches the engine, the step's
  // amount is moved first, by a write riding the run's own context.
  const ql = verify.kernel.getService<Rec>('objectql');
  ql.registerHook('beforeUpdate', async (ctx: Rec) => {
    const nudge = armed.nudge;
    const data = ctx.input?.data ?? ctx.input;
    if (!nudge || nudging || data?.planned_amount === undefined || nudge.to.length === 0) return;
    const to = nudge.to.shift()!;
    if (nudge.to.length === 0) armed.nudge = undefined;
    nudging = true;
    try {
      await ql.update('crm_billing_milestone', { id: nudge.step, planned_amount: to }, { where: { id: nudge.step }, context: ctx.input?.options?.context ?? { isSystem: true } });
    } finally {
      nudging = false;
    }
}, { object: 'crm_billing_milestone', priority: 10, packageId: PKG });
}, 180_000);

afterAll(() => {
  verify?.kernel.getService<Rec>('objectql').unregisterHooksByPackage?.(PKG);
});

const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];
const stepsOfOrder = (orderId: string): Promise<Rec[]> => verify.rows('crm_billing_milestone', { crm_sales_order: orderId });
const byOrigin = async (orderId: string): Promise<Record<string, number[]>> => {
  const out: Record<string, number[]> = {};
  for (const s of await stepsOfOrder(orderId)) (out[s.origin ?? 'manual'] ??= []).push(Number(s.planned_amount));
  for (const v of Object.values(out)) v.sort((a, b) => a - b);
  return out;
};

const prepare = async (projectId: string, through: string) => {
  const res = await verify.raw('/api/v1/actions/crm_project/prepare_billing', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${pm.token}` },
    body: JSON.stringify({ recordId: projectId, params: { through_date: through } }),
  });
  const body = (await res.json()) as Rec;
  return { status: res.status, code: body.error?.code as string | undefined, body };
};

/**
 * A Time & Materials order at `amount`, confirmed the way a rep confirms one
 * (Draft, then Confirmed), so its confirmation generates the full-amount
 * step; a project of `pm`'s on it, the consultant at 150 an hour, and one
 * approved timesheet for the week of 2026-03-02.
 */
const orderedProject = async (amount: number) => {
  const [account] = await verify.rows('crm_account', {});
  const order = await verify.hooks.run('crm_sales_order', 'insert', {
    name: `T&M order ${++k}`, crm_account: account!.id, status: 'draft', order_date: '2026-03-01', subtotal: amount, payment_terms: 'net_30',
  }, { as: admin });
  await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'confirmed' }, { as: admin });
  await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [amount] }));
  const project = await verify.hooks.run('crm_project', 'insert', {
    name: `T&M project ${++k}`, kind: 'delivery', billing_type: 'time_and_materials', crm_account: order.crm_account, crm_sales_order: order.id,
  }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
  const sheet = await systemInsert(verify, 'crm_timesheet', {
    owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
  });
  const [auto] = await stepsOfOrder(order.id);
  return { order, project, sheet, auto: auto! };
};
const hours = (sheet: Rec, date: string, h: number): Promise<Rec> =>
  systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: date, hours: h, is_billable: true });
const orderFigures = async (orderId: string) => {
  const o = (await row('crm_sales_order', orderId))!;
  return { planned: Number(o.planned_amount), total: Number(o.total_price), differs: o.plan_differs ?? null };
};

describe('Prepare Billing reduces the order\'s generated full-amount step (hotcrm#2934)', () => {
  it('10,000 order: billing 300 then 150 leaves the generated step at 9,700 then 9,550, the plan at 10,000, and no Payment Plan Differs', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    const first = await prepare(project.id, '2026-03-03');
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect((first.body.data ?? first.body).order_step).toEqual({ id: auto.id, amount: 9_700, deleted: false });
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));

    await hours(sheet, '2026-03-04', 1);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_550], billing: [150, 300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
    // The expected receipts: what is still open on the plan is the order once.
    const open = (await stepsOfOrder(order.id)).reduce((s, st) => s + Number(st.open_amount), 0);
    expect(open, 'open across the plan = the order total, not 10,000 + 450').toBe(10_000);
  });

  it('billing exactly the order\'s amount deletes the generated step; the plan is the billing step alone and says nothing', async () => {
    const { order, project, sheet, auto } = await orderedProject(300);
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect((run.body.data ?? run.body).order_step).toEqual({ id: auto.id, amount: 0, deleted: true });
    expect(await row('crm_billing_milestone', auto.id), 'deleted at zero').toBeUndefined();
    expect(await byOrigin(order.id)).toEqual({ billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 300, total: 300, differs: null }));
  });

  it('billing past the order\'s amount deletes the generated step and keeps the whole bill: 450 on a 400 order reads Payment Plan Differs', async () => {
    const { order, project, sheet } = await orderedProject(400);
    await hours(sheet, '2026-03-02', 3);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ billing: [450] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 450, total: 400, differs: true }));
  });

  it('a generated step with money received on it is left as it is', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await verify.hooks.run('crm_payment', 'insert', { crm_billing_milestone: auto.id, payment_date: '2026-03-05', amount: 1_000 }, { as: finance.token });
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect((run.body.data ?? run.body).order_step ?? null).toBeNull();
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [10_000], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_300, total: 10_000, differs: true }));
  });

  it('a generated step an invoice names is left as it is', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await systemInsert(verify, 'crm_invoice', {
      crm_account: order.crm_account, crm_sales_order: order.id, crm_billing_milestone: auto.id,
      invoice_number: `INV-2934-${++k}`, issue_date: '2026-03-05', due_date: '2026-04-05', amount: 1_000, status: 'issued',
    });
    await hours(sheet, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [10_000], billing: [300] });
  });

  it('two generated steps (an import that wrote both) are both left as they are', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await systemInsert(verify, 'crm_billing_milestone', {
      name: `Second generated ${++k}`, crm_sales_order: order.id, origin: 'order_confirmation', planned_amount: 500, planned_date: '2026-04-01',
    });
    await hours(sheet, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [500, 10_000], billing: [300] });
  });

  it('another writer moves the generated step during the run: the run is refused and rolled back, and the retry reduces what is there', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    const e = await hours(sheet, '2026-03-02', 2);
    armed.nudge = { step: auto.id, to: [9_000] };
    let run;
    try {
      run = await prepare(project.id, '2026-03-08');
    } finally {
      armed.nudge = undefined;
    }
    expect([run.status, run.code], JSON.stringify(run.body)).toEqual([409, 'CONFLICT']);
    expect(await byOrigin(order.id), 'no billing step, the generated step as it was').toEqual({ order_confirmation: [10_000] });
    expect((await row('crm_time_entry', e.id))!.crm_billing_milestone ?? null).toBeNull();
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });
  });

  it('a project on a contract has no generated step: the run changes nothing else', async () => {
    const [contract] = await verify.rows('crm_contract', {});
    const before = await verify.rows('crm_billing_milestone', { crm_contract: contract!.id });
    const project = await verify.hooks.run('crm_project', 'insert', {
      name: `On contract ${++k}`, kind: 'delivery', billing_type: 'time_and_materials', crm_account: contract!.crm_account, crm_contract: contract!.id,
    }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
    const sheet = await systemInsert(verify, 'crm_timesheet', {
      owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
    });
    await systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: '2026-03-02', hours: 1, is_billable: true, owner_id: member.id });
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect((run.body.data ?? run.body).order_step ?? null).toBeNull();
    const after = await verify.rows('crm_billing_milestone', { crm_contract: contract!.id });
    for (const s of before) expect(after.find((a) => a.id === s.id)?.planned_amount, s.name).toBe(s.planned_amount);
  });
});

describe('deleting a billing step gives its amount back to the generated step (billing_step_give_back, hotcrm#2934)', () => {
  const billingStep = async (orderId: string): Promise<Rec> => (await stepsOfOrder(orderId)).find((st) => st.origin === 'billing')!;
  const remove = async (id: string): Promise<void> => {
    expect((await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${id}`)).status).toBe(200);
  };
  const amountOf = async (id: string): Promise<number> => Number((await row('crm_billing_milestone', id))!.planned_amount);

  it('a split plan (generated step 6,000 of a 10,000 order): 5,700 after billing 300, back to exactly 6,000 on delete, the cap not reached', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    // The rep split the plan: the generated step to 6,000, an advance of 4,000 by hand.
    await verify.hooks.run('crm_billing_milestone', 'update', { id: auto.id, planned_amount: 6_000 }, { as: admin });
    await verify.hooks.run('crm_billing_milestone', 'insert', { name: `Advance ${++k}`, crm_sales_order: order.id, planned_amount: 4_000, planned_date: '2026-03-15' }, { as: admin });
    await hours(sheet, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [5_700], manual: [4_000], billing: [300] });
    await remove((await billingStep(order.id)).id);
    expect(await amountOf(auto.id), '5,700 + 300, below the 10,000 cap').toBe(6_000);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [5_700], manual: [4_000], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
  });

  it('9,700 back to 10,000 on delete, and the rows billed again take it to 9,700 once more', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await remove((await billingStep(order.id)).id);
    expect(await amountOf(auto.id)).toBe(10_000);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
  });

  it('the generated step already deleted (300 order billed 300): nothing is recreated, the plan reads 0 until billed again, then 300', async () => {
    const { order, project, sheet } = await orderedProject(300);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    expect(await byOrigin(order.id)).toEqual({ billing: [300] });
    await remove((await billingStep(order.id)).id);
    expect(await stepsOfOrder(order.id), 'no generated step comes back').toEqual([]);
    await settle(async () => expect((await orderFigures(order.id)).differs, 'an empty plan draws no flag').toBeNull());
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 300, total: 300, differs: null }));
  });

  it('the generated step has money received after the run: nothing is given back (9,700 stays), and the order says the plan differs', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await verify.hooks.run('crm_payment', 'insert', { crm_billing_milestone: auto.id, payment_date: '2026-03-20', amount: 1_000 }, { as: finance.token });
    await remove((await billingStep(order.id)).id);
    expect(await amountOf(auto.id)).toBe(9_700);
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 9_700, total: 10_000, differs: true }));
  });

  it('another writer moves the generated step twice: the third attempt gives back on what is there (9,500 + 300 = 9,800)', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = await billingStep(order.id);
    armed.nudge = { step: auto.id, to: [9_600, 9_500] };
    try {
      await remove(billing.id);
    } finally {
      armed.nudge = undefined;
    }
    expect(await amountOf(auto.id)).toBe(9_800);
  });

  it('three misses in a row: the delete stands and nothing is given back (the step keeps the third writer\'s 9,400)', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = await billingStep(order.id);
    armed.nudge = { step: auto.id, to: [9_600, 9_500, 9_400] };
    try {
      await remove(billing.id);
    } finally {
      armed.nudge = undefined;
    }
    expect(await row('crm_billing_milestone', billing.id), 'the delete stands').toBeUndefined();
    expect(await amountOf(auto.id)).toBe(9_400);
  });

  it('…and the shipped body says so: three misses log one warning naming the order, the step and the 300 not given back', async () => {
    // The booted handle runs a hook's handler in-process, whose context has no
    // `ctx.log`; the artifact runs the lowered body, which `os build` grants
    // `log` for this call. So the warning is read off the shipped body, run in
    // the platform's sandbox against the same engine, with a host logger.
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = await billingStep(order.id);
    const warned: Array<[string, unknown]> = [];
    const logger = { debug: () => {}, info: () => {}, error: () => {}, warn: (m: string, d: unknown) => { warned.push([m, d]); } };
    const hook = (billingMilestoneHooks as Rec[]).find((h) => h.name === 'billing_step_give_back')!;
    armed.nudge = { step: auto.id, to: [9_600, 9_500, 9_400] };
    try {
      await runShippedHook(verify, hook, { event: 'afterDelete', previous: billing, as: admin, object: 'crm_billing_milestone' }, logger);
    } finally {
      armed.nudge = undefined;
    }
    expect(await amountOf(auto.id)).toBe(9_400);
    expect(warned).toEqual([[
      "[hook 'billing_step_give_back'] billing_step_give_back: the generated plan step kept changing; its amount was not given back",
      { order: order.id, step: auto.id, amount: 300 },
    ]]);
  });

  it('the generated step never grows past the order total: a step billed before the reduction gives nothing back', async () => {
    const { order, auto } = await orderedProject(10_000);
    // A billing step as one written before hotcrm#2934: the generated step was not reduced.
    const old = await systemInsert(verify, 'crm_billing_milestone', {
      name: `Old billing ${++k}`, crm_sales_order: order.id, origin: 'billing', planned_amount: 300, planned_date: '2026-03-10',
    });
    await remove(old.id);
    expect(await amountOf(auto.id)).toBe(10_000);
  });
});

describe('the order after a reduction (hotcrm#2934)', () => {
  it('its total raised from 10,000 to 12,000: the plan (9,700 + 300) is left alone, so the order says it differs', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'draft' }, { as: admin });
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, subtotal: 12_000 }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_amount_plan_step', order.id)).toHaveLength(1));
    expect(await byOrigin(order.id), 'several steps: the follow flow leaves them').toEqual({ order_confirmation: [9_700], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 12_000, differs: true }));
  });

  it('cancelled with 100 received on the 300 billing step: the generated 9,700 is deleted, the billing step lowered to 100, no flag', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = (await stepsOfOrder(order.id)).find((st) => st.origin === 'billing')!;
    await verify.hooks.run('crm_payment', 'insert', { crm_billing_milestone: billing.id, payment_date: '2026-03-20', amount: 100 }, { as: finance.token });
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id)).toHaveLength(1));
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ billing: [100] }));
    await settle(async () => expect((await orderFigures(order.id)).differs).toBeNull());
  });

  it('cancelled with nothing received: both steps are deleted, the billing step\'s give-back included, and nothing is left', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id)).toHaveLength(1));
    await settle(async () => expect(await stepsOfOrder(order.id)).toEqual([]));
    const [run] = await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id);
    expect(run!.status, JSON.stringify(run!.error ?? null)).toBe('completed');
  });
});
