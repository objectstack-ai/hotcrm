// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { flowRuns, hotcrmStack, runShippedHook, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICE_KIND, voidOn } from './helpers/invoice-kind';
import billingMilestoneHooks from '../src/o2c/objects/billing_milestone.hook';

/**
 * The order's generated step is the plan's remainder (hotcrm#2939, replacing
 * the run-by-run reduction and give-back of hotcrm#2934): the step the order's
 * confirmation generated (`origin = order_confirmation`) is the order's Total
 * Price less every other step, set again by a billing run (in its own
 * transaction), by a deleted billing step (`billing_step_derive_remainder`)
 * and by a change of the order's total (`sales_order_amount_plan_step`). Never
 * below what is received on it, nor below what is invoiced against it (a
 * cancelled invoice counting for nothing; ruling 3A' on hotcrm#2942), nor
 * below 0; at 0 with nothing on it, it is deleted. So the plan adds up to the order, *Payment Plan Differs* stays
 * empty unless a floor binds, and the expected receipts are not counted twice.
 * On the shipped app booted by `@objectstack/verify`, the run clicked by the
 * project manager through the action door.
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
  // Approved before (hotcrm#3090), so the admin's Confirm confirms it directly.
  await systemUpdate(verify, 'crm_sales_order', { id: order.id, approved_amount: 1_000_000_000 });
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

const orderStepOf = (run: { body: Rec }): unknown => (run.body.data ?? run.body).order_step ?? null;
const payOn = (stepId: string, amount: number, date = '2026-03-05'): Promise<Rec> =>
  verify.hooks.run('crm_payment', 'insert', { crm_billing_milestone: stepId, payment_date: date, amount }, { as: finance.token });
const invoiceOn = async (order: Rec, stepId: string, amount: number, status: 'issued' | 'cancelled' = 'issued'): Promise<void> => {
  await systemInsert(verify, 'crm_invoice', {
    crm_account: order.crm_account, crm_sales_order: order.id, crm_billing_milestone: stepId,
    ...INVOICE_KIND, invoice_number: `INV-2939-${++k}`, issue_date: '2026-03-05', due_date: '2026-04-05', amount, status,
    ...(status === 'cancelled' ? voidOn('2026-03-05') : {}),
  });
};
/** A billing step as one written before hotcrm#2934: the generated step was not touched. */
const oldBillingStep = (orderId: string, amount: number): Promise<Rec> => systemInsert(verify, 'crm_billing_milestone', {
  name: `Old billing ${++k}`, crm_sales_order: orderId, origin: 'billing', planned_amount: amount, planned_date: '2026-03-10',
});
/** A rep's split: the generated step lowered by hand, and (optionally) a step of their own for the rest. */
const split = async (order: Rec, auto: Rec, generated: number, byHand?: number): Promise<void> => {
  await verify.hooks.run('crm_billing_milestone', 'update', { id: auto.id, planned_amount: generated }, { as: admin });
  if (byHand !== undefined) {
    await verify.hooks.run('crm_billing_milestone', 'insert', { name: `Advance ${++k}`, crm_sales_order: order.id, planned_amount: byHand, planned_date: '2026-03-15' }, { as: admin });
  }
};
/** Moves the order's total the way a rep does: back to Draft, the subtotal changed. */
const retotal = async (orderId: string, subtotal: number): Promise<void> => {
  await verify.hooks.run('crm_sales_order', 'update', { id: orderId, status: 'draft' }, { as: admin });
  await verify.hooks.run('crm_sales_order', 'update', { id: orderId, subtotal }, { as: admin });
  await settle(async () => expect(await flowRuns(verify, 'sales_order_amount_plan_step', orderId)).toHaveLength(1));
};

describe('Prepare Billing derives the order\'s generated step: the total less the other steps (hotcrm#2939)', () => {
  it('10,000 order: billing 300 then 150 leaves the generated step at 9,700 then 9,550, the plan at 10,000, and no Payment Plan Differs', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    const first = await prepare(project.id, '2026-03-03');
    expect(first.status, JSON.stringify(first.body)).toBe(200);
    expect(orderStepOf(first)).toEqual({ id: auto.id, amount: 9_700, deleted: false });
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));

    await hours(sheet, '2026-03-04', 1);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_550], billing: [150, 300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
    // The expected receipts: what is still open on the plan is the order once.
    const open = (await stepsOfOrder(order.id)).reduce((s, st) => s + Number(st.open_amount), 0);
    expect(open, 'open across the plan = the order total, not 10,000 + 450').toBe(10_000);
    // Own budget (hotcrm#2855): two runs and three settles on the booted app; 1.2 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('billing exactly the order\'s amount deletes the generated step; the plan is the billing step alone and says nothing', async () => {
    const { order, project, sheet, auto } = await orderedProject(300);
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(orderStepOf(run)).toEqual({ id: auto.id, amount: 0, deleted: true });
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

  it('money received on the generated step (1,000) is a floor, not a stop: billing 300 still takes it to 9,700', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await payOn(auto.id, 1_000);
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(orderStepOf(run)).toEqual({ id: auto.id, amount: 9_700, deleted: false });
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
  });

  it('the Received floor binds: a 1,000 order with 800 received, billed 300, keeps the generated step at 800 (not 700), and the order says the plan differs', async () => {
    const { order, project, sheet, auto } = await orderedProject(1_000);
    await payOn(auto.id, 800);
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(orderStepOf(run)).toEqual({ id: auto.id, amount: 800, deleted: false });
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [800], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 1_100, total: 1_000, differs: true }));
  });

  it('a generated step an invoice names is derived too (9,700, above the 1,000 invoiced), and with only a cancelled invoice on it, at a remainder of 0 it is kept at 0, not deleted', async () => {
    const big = await orderedProject(10_000);
    await invoiceOn(big.order, big.auto.id, 1_000);
    await hours(big.sheet, '2026-03-02', 2);
    expect((await prepare(big.project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(big.order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });

    // A cancelled invoice invoices nothing (floor 0), but it still names the
    // step, so the step is kept (ruling 4A: deleted only with no invoice).
    const small = await orderedProject(300);
    await invoiceOn(small.order, small.auto.id, 300, 'cancelled');
    await hours(small.sheet, '2026-03-02', 2);
    const run = await prepare(small.project.id, '2026-03-08');
    expect(orderStepOf(run)).toEqual({ id: small.auto.id, amount: 0, deleted: false });
    expect(await byOrigin(small.order.id)).toEqual({ order_confirmation: [0], billing: [300] });
    await settle(async () => expect(await orderFigures(small.order.id)).toEqual({ planned: 300, total: 300, differs: null }));
    // Own budget (hotcrm#2855): two orders, each confirmed and billed; 1.1 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('the invoiced floor binds (ruling 3A\u2032): a 10,000 order invoiced in full against the generated step, billed 300, keeps the step at 10,000, and the order says the plan differs', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await invoiceOn(order, auto.id, 10_000);
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(orderStepOf(run)).toEqual({ id: auto.id, amount: 10_000, deleted: false });
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [10_000], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_300, total: 10_000, differs: true }));
  });

  it('the invoiced floor is the issued invoices to the cent, a cancelled one aside: 700.25 issued + 900 cancelled on a 1,000 order billed 300 keeps 700.25 (not 700, not 1,600.25)', async () => {
    const { order, project, sheet, auto } = await orderedProject(1_000);
    await invoiceOn(order, auto.id, 700.25);
    await invoiceOn(order, auto.id, 900, 'cancelled');
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    expect(orderStepOf(run)).toEqual({ id: auto.id, amount: 700.25, deleted: false });
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [700.25], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 1_000.25, total: 1_000, differs: true }));
  });

  it('two generated steps (an import that wrote both) are both left as they are: there is no one remainder', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await systemInsert(verify, 'crm_billing_milestone', {
      name: `Second generated ${++k}`, crm_sales_order: order.id, origin: 'order_confirmation', planned_amount: 500, planned_date: '2026-04-01',
    });
    await hours(sheet, '2026-03-02', 2);
    const run = await prepare(project.id, '2026-03-08');
    expect(run.status).toBe(200);
    expect(orderStepOf(run)).toBeNull();
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [500, 10_000], billing: [300] });
  });

  it('another writer moves the generated step during the run: the run is refused and rolled back, and the retry derives it again', async () => {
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
    // The writer rode the run's own unit, so its 9,000 rolled back with the run.
    expect(await byOrigin(order.id), 'no billing step, the generated step as it was').toEqual({ order_confirmation: [10_000] });
    expect((await row('crm_time_entry', e.id))!.crm_billing_milestone ?? null).toBeNull();
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700], billing: [300] });
  });

  it('an order billed before hotcrm#2934 (generated 10,000 beside an old 300 billing step) is put right by its next run: 10,000 - 300 - 150 = 9,550', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await oldBillingStep(order.id, 300);
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_300, total: 10_000, differs: true }));
    await hours(sheet, '2026-03-02', 1);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_550], billing: [150, 300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
  });

  it('a generated step a rep lowered by hand to 6,000 with nothing beside it is the remainder again after a run: 10,000 - 300 = 9,700', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await split(order, auto, 6_000);
    await hours(sheet, '2026-03-02', 2);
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
    expect(orderStepOf(run)).toBeNull();
    const after = await verify.rows('crm_billing_milestone', { crm_contract: contract!.id });
    for (const s of before) expect(after.find((a) => a.id === s.id)?.planned_amount, s.name).toBe(s.planned_amount);
  });
});

describe('a deleted billing step derives the generated step again (billing_step_derive_remainder, hotcrm#2939)', () => {
  const billingStep = async (orderId: string): Promise<Rec> => (await stepsOfOrder(orderId)).find((st) => st.origin === 'billing')!;
  const remove = async (id: string): Promise<void> => {
    expect((await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${id}`)).status).toBe(200);
  };
  const amountOf = async (id: string): Promise<number> => Number((await row('crm_billing_milestone', id))!.planned_amount);

  it('a split plan (generated 6,000 + 4,000 by hand on a 10,000 order): 5,700 after billing 300, exactly 6,000 on delete, 5,700 when billed again', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await split(order, auto, 6_000, 4_000);
    await hours(sheet, '2026-03-02', 2);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [5_700], manual: [4_000], billing: [300] });
    await remove((await billingStep(order.id)).id);
    expect(await amountOf(auto.id), '10,000 - 4,000').toBe(6_000);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [5_700], manual: [4_000], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
    // Own budget (hotcrm#2855): a split, two runs, a delete and a settle; 0.9 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('a split plan, a step deleted and not billed again: an old 300 step that took nothing leaves 6,000, where the give-back drifted to 6,300', async () => {
    const { order, auto } = await orderedProject(10_000);
    await split(order, auto, 6_000, 4_000);
    const old = await oldBillingStep(order.id, 300);
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_300, total: 10_000, differs: true }));
    await remove(old.id);
    expect(await amountOf(auto.id), '10,000 - 4,000, not 6,000 + 300').toBe(6_000);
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

  it('the generated step has 1,000 received after the run: the delete still takes it to 10,000 (the floor is below), and the plan adds up', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await payOn(auto.id, 1_000, '2026-03-20');
    await remove((await billingStep(order.id)).id);
    expect(await amountOf(auto.id)).toBe(10_000);
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
  });

  it('another writer moves the generated step twice: the third attempt derives from the plan (10,000), not from what the writer left', async () => {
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
    expect(await amountOf(auto.id)).toBe(10_000);
  });

  it('three misses in a row: the delete stands, the step keeps the third writer\'s 9,400, and the next run puts it right (10,000 - 450 = 9,550)', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-03');
    const billing = await billingStep(order.id);
    armed.nudge = { step: auto.id, to: [9_600, 9_500, 9_400] };
    try {
      await remove(billing.id);
    } finally {
      armed.nudge = undefined;
    }
    expect(await row('crm_billing_milestone', billing.id), 'the delete stands').toBeUndefined();
    expect(await amountOf(auto.id)).toBe(9_400);
    // The time billed on the deleted step is free again (objectstack#34899),
    // so the next run bills it with a new day: 300 + 150.
    await hours(sheet, '2026-03-05', 1);
    await prepare(project.id, '2026-03-08');
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_550], billing: [450] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 10_000, differs: null }));
    // Own budget (hotcrm#2855): two runs, a delete retried three times and a settle; 1.0 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('…and the shipped body says so: three misses log one warning naming the order, the step and the remainder it could not write', async () => {
    // The booted handle runs a hook's handler in-process, whose context has no
    // `ctx.log`; the artifact runs the lowered body, which `os build` grants
    // `log` for this call. So the warning is read off the shipped body, run in
    // the platform's sandbox against the same engine, with a host logger.
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = await billingStep(order.id);
    // Deleted first (the in-process hook derives 10,000), then the generated
    // step put back to 9,700, so the shipped body reads a plan to derive.
    await remove(billing.id);
    const warned: Array<[string, unknown]> = [];
    const logger = { debug: () => {}, info: () => {}, error: () => {}, warn: (m: string, d: unknown) => { warned.push([m, d]); } };
    const hook = (billingMilestoneHooks as Rec[]).find((h) => h.name === 'billing_step_derive_remainder')!;
    await verify.hooks.run('crm_billing_milestone', 'update', { id: auto.id, planned_amount: 9_700 }, { as: admin });
    armed.nudge = { step: auto.id, to: [9_600, 9_500, 9_400] };
    try {
      await runShippedHook(verify, hook, { event: 'afterDelete', previous: billing, as: admin, object: 'crm_billing_milestone' }, logger);
    } finally {
      armed.nudge = undefined;
    }
    expect(await amountOf(auto.id)).toBe(9_400);
    expect(warned).toEqual([[
      "[hook 'billing_step_derive_remainder'] billing_step_derive_remainder: the generated plan step kept changing; it was not derived",
      { order: order.id, step: auto.id, remainder: 10_000 },
    ]]);
    // Own budget (hotcrm#2855): a run, a delete and the lowered body run in the sandbox; 1.0 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('a generated step a rep raised by hand above the remainder (12,000 beside 300) is SET to the remainder on delete, so lowered to 10,000', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await verify.hooks.run('crm_billing_milestone', 'update', { id: auto.id, planned_amount: 12_000 }, { as: admin });
    await remove((await billingStep(order.id)).id);
    expect(await amountOf(auto.id), 'not 12,000 + 300').toBe(10_000);
  });

  it('the invoiced floor binds on delete (ruling 3A\u2032): 9,999.99 invoiced against the generated step, billed 300 then 150, the 150 step deleted: the step stays 9,999.99 (the remainder is 9,700)', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-03');
    expect(await amountOf(auto.id)).toBe(9_700);
    await invoiceOn(order, auto.id, 9_999.99);
    await hours(sheet, '2026-03-04', 1);
    const second = await prepare(project.id, '2026-03-08');
    expect(orderStepOf(second), 'the run keeps the floor too').toEqual({ id: auto.id, amount: 9_999.99, deleted: false });
    const step150 = (await stepsOfOrder(order.id)).find((st) => st.origin === 'billing' && Number(st.planned_amount) === 150)!;
    await remove(step150.id);
    expect(await amountOf(auto.id), 'not the 9,700 remainder').toBe(9_999.99);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_999.99], billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_299.99, total: 10_000, differs: true }));
    // Own budget (hotcrm#2855): two runs, an invoice, a delete and a settle.
  }, 15_000);

  it('an old billing step (written before hotcrm#2934, generated step still 10,000) deleted: the generated step stays 10,000', async () => {
    const { order, auto } = await orderedProject(10_000);
    const old = await oldBillingStep(order.id, 300);
    await remove(old.id);
    expect(await amountOf(auto.id)).toBe(10_000);
  });
});

describe('the order\'s total changes after billing (hotcrm#2939, the amount-follow flow)', () => {
  it('raised from 10,000 to 12,000 with 300 billed: the generated step becomes 11,700, and the plan adds up', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await retotal(order.id, 12_000);
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [11_700], billing: [300] }));
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 12_000, total: 12_000, differs: null }));
  });

  it('lowered from 10,000 to 5,000 with 300 billed: the generated step becomes 4,700', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await retotal(order.id, 5_000);
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [4_700], billing: [300] }));
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 5_000, total: 5_000, differs: null }));
  });

  it('lowered to 200, below the 300 billed: the generated step is deleted, and the order says the plan (300) differs', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await retotal(order.id, 200);
    await settle(async () => expect(await row('crm_billing_milestone', auto.id)).toBeUndefined());
    expect(await byOrigin(order.id)).toEqual({ billing: [300] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 300, total: 200, differs: true }));
  });

  it('lowered to 1,200 with 1,000 received on the generated step: the floor keeps it at 1,000 (not 900), and the order says so', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await payOn(auto.id, 1_000, '2026-03-20');
    await retotal(order.id, 1_200);
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [1_000], billing: [300] }));
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 1_300, total: 1_200, differs: true }));
  });

  it('the invoiced floor binds on a total change (ruling 3A\u2032): 9,700.40 issued and 20,000 cancelled against the generated step, the total lowered to 5,000: the step becomes 9,700.40 (not 4,700)', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await invoiceOn(order, auto.id, 9_700.40);
    await invoiceOn(order, auto.id, 20_000, 'cancelled');
    await retotal(order.id, 5_000);
    const [run] = await flowRuns(verify, 'sales_order_amount_plan_step', order.id);
    expect(run!.status, JSON.stringify(run!.error ?? null)).toBe('completed');
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_700.40], billing: [300] }));
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000.40, total: 5_000, differs: true }));
    // Own budget (hotcrm#2855): a run, two invoices and the follow flow's run polled.
  }, 15_000);

  it('a plan the rep split by hand, with no billing step (6,000 + 4,000), is left alone when the total is raised to 12,000', async () => {
    const { order, auto } = await orderedProject(10_000);
    await split(order, auto, 6_000, 4_000);
    await retotal(order.id, 12_000);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [6_000], manual: [4_000] });
    await settle(async () => expect(await orderFigures(order.id)).toEqual({ planned: 10_000, total: 12_000, differs: true }));
  });

  it('cancelled with 100 received on the 300 billing step: the generated 9,700 is deleted, the billing step lowered to 100, no flag', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = (await stepsOfOrder(order.id)).find((st) => st.origin === 'billing')!;
    await payOn(billing.id, 100, '2026-03-20');
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id)).toHaveLength(1));
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ billing: [100] }));
    await settle(async () => expect((await orderFigures(order.id)).differs).toBeNull());
    // Own budget (hotcrm#2855): a run, a payment and the cancel flow's run polled; 0.9 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('cancelled with nothing received on the generated step: it is deleted, and deleting the surviving billing step (100 received) does not bring it back', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    const billing = (await stepsOfOrder(order.id)).find((st) => st.origin === 'billing')!;
    await payOn(billing.id, 100, '2026-03-20');
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ billing: [100] }));
    expect((await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${billing.id}`)).status).toBe(200);
    // This pins that nothing is RECREATED; it does not tell the cancelled
    // guard apart (the hook never recreates a deleted step, guard or not). The
    // guard on a delete is pinned by the next case, where a generated step
    // survives the cancel, and by the trim case after it.
    expect(await row('crm_billing_milestone', auto.id), 'no generated step is recreated').toBeUndefined();
    expect(await stepsOfOrder(order.id)).toEqual([]);
    expect(Number((await row('crm_sales_order', order.id))!.total_price), 'the total stays: total less steps would be 10,000').toBe(10_000);
    // Own budget (hotcrm#2855): a run, a payment, the cancel flow and a delete; about 1 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  /** A 10,000 order billed 300, 1,000 received on the generated step and 100 on the billing step, then cancelled: the trim leaves 1,000 + 100. */
  const cancelledWithSurvivors = async () => {
    const o = await orderedProject(10_000);
    await hours(o.sheet, '2026-03-02', 2);
    await prepare(o.project.id, '2026-03-08');
    const billing = (await stepsOfOrder(o.order.id)).find((st) => st.origin === 'billing')!;
    await payOn(o.auto.id, 1_000, '2026-03-20');
    await payOn(billing.id, 100, '2026-03-20');
    await verify.hooks.run('crm_sales_order', 'update', { id: o.order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', o.order.id)).toHaveLength(1));
    await settle(async () => expect(await byOrigin(o.order.id)).toEqual({ order_confirmation: [1_000], billing: [100] }));
    return { ...o, billing };
  };

  it('cancelled, a generated step at 1,000 received survives: deleting the billing step leaves it at 1,000 (the remainder would be 10,000)', async () => {
    const { order, auto, billing } = await cancelledWithSurvivors();
    expect((await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${billing.id}`)).status).toBe(200);
    expect(Number((await row('crm_billing_milestone', auto.id))!.planned_amount)).toBe(1_000);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [1_000] });
    // Own budget (hotcrm#2855): a run, two payments, the cancel flow and a delete; about 1.3 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('cancelled, a generated step at 1,000 survives: a Prepare Billing run on the cancelled order (still served until hotcrm#2940) does not derive it (the remainder would be 9,550)', async () => {
    const { order, project, sheet, auto } = await cancelledWithSurvivors();
    await hours(sheet, '2026-03-04', 3);
    const run = await prepare(project.id, '2026-03-08');
    // hotcrm#2940 may refuse a run on a cancelled order; either way the generated step stays.
    expect([200, 400], JSON.stringify(run.body)).toContain(run.status);
    if (run.status === 200) {
      expect(orderStepOf(run)).toBeNull();
      expect(await byOrigin(order.id)).toEqual({ order_confirmation: [1_000], billing: [100, 450] });
    }
    expect(Number((await row('crm_billing_milestone', auto.id))!.planned_amount)).toBe(1_000);
    // Own budget (hotcrm#2855): two runs, two payments and the cancel flow; about 1.3 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('cancelled, a generated step at 1,000 survives: a system write moving the cancelled order\'s total to 12,000 runs the follow flow, which does not derive it (the remainder would be 11,900)', async () => {
    const { order, auto } = await cancelledWithSurvivors();
    // A person cannot move a cancelled order's amount (#2826); an import or integration (no user) can.
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, subtotal: 12_000 });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_amount_plan_step', order.id)).toHaveLength(1));
    expect(Number((await row('crm_sales_order', order.id))!.total_price)).toBe(12_000);
    expect(Number((await row('crm_billing_milestone', auto.id))!.planned_amount)).toBe(1_000);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [1_000], billing: [100] });
    // Own budget (hotcrm#2855): a run, two payments, the cancel flow and the follow flow's run polled; about 1.3 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('cancelled with 1,000 received on the generated step: the trim lowers it to 1,000 and deletes the billing step, and the derivation does not raise it again', async () => {
    const { order, project, sheet, auto } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await payOn(auto.id, 1_000, '2026-03-20');
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id)).toHaveLength(1));
    // The trim deletes the 300 billing step (nothing received) while the
    // delete's derivation runs; it stands aside, so 10,000 - 0 is never written.
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [1_000] }));
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [1_000] });
    await settle(async () => expect((await orderFigures(order.id)).differs).toBeNull());
    // Own budget (hotcrm#2855): a run, a payment and the cancel flow's run polled; about 1 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);

  it('cancelled with nothing received: both steps are deleted, the derivation stands aside for a cancelled order, and nothing is left', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await prepare(project.id, '2026-03-08');
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id)).toHaveLength(1));
    await settle(async () => expect(await stepsOfOrder(order.id)).toEqual([]));
    const [run] = await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id);
    expect(run!.status, JSON.stringify(run!.error ?? null)).toBe('completed');
    // Own budget (hotcrm#2855): a run and the cancel flow's run polled; 1.0 s locally, under the 5 s default with no room for a loaded CI shard.
  }, 15_000);
});
