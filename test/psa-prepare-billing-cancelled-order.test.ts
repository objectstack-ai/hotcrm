// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { flowRuns, hotcrmStack, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';
import { packFor } from './helpers/composed-stack';
import { PrepareBillingAction } from '../src/psa/actions/billing.actions';

/**
 * Prepare Billing refuses a project whose order is Cancelled (hotcrm#2940,
 * the maintainer's rulings 1A, 2a, 3a). Measured before the fix on main
 * 3377e24: cancelling an order deletes its unreceived steps, which clears
 * Billed On on their rows, and the next run put a new step on the cancelled
 * order (scenario A/B); new time approved after the cancel did the same
 * with nothing deleted (C2). Relinking the project to an active order billed
 * correctly (E). On the shipped app booted by `@objectstack/verify`, the run
 * clicked by the project manager through the action door.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let pm: Person;
let member: Person;
let finance: Person;
let rate: Rec;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  pm = await signUpPerson(verify, 'pm@psa-cancelled-order.test', {
    name: 'Cancelled Order PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  member = await signUpPerson(verify, 'member@psa-cancelled-order.test', {
    name: 'Cancelled Order Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  finance = await signUpPerson(verify, 'ar@psa-cancelled-order.test', {
    name: 'Cancelled Order Receivables', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  rate = await verify.hooks.run('crm_rate_card', 'insert', {
    name: `Cancelled Order Consultant ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 60, bill_rate: 150,
  }, { as: admin });
}, 180_000);

const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];
const stepsOfOrder = (orderId: string): Promise<Rec[]> => verify.rows('crm_billing_milestone', { crm_sales_order: orderId });
const byOrigin = async (orderId: string): Promise<Record<string, number[]>> => {
  const out: Record<string, number[]> = {};
  for (const s of await stepsOfOrder(orderId)) (out[s.origin ?? 'manual'] ??= []).push(Number(s.planned_amount));
  for (const v of Object.values(out)) v.sort((a, b) => a - b);
  return out;
};

const prepare = async (projectId: string, through: string, locale = 'en') => {
  const res = await verify.raw('/api/v1/actions/crm_project/prepare_billing', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${pm.token}`, 'accept-language': locale },
    body: JSON.stringify({ recordId: projectId, params: { through_date: through } }),
  });
  const body = (await res.json()) as Rec;
  return { status: res.status, code: body.error?.code as string | undefined, message: body.error?.message as string | undefined, body };
};

/** The declared sentence (English) or the locale pack's. */
const cancelledReason = (locale?: string): string => String(locale
  ? (packFor(locale) as Rec).objects.crm_project._actions.prepare_billing.refusals.VALIDATION_FAILED.reasons.order_cancelled.message
  : (PrepareBillingAction.refusals as Rec).VALIDATION_FAILED.reasons.order_cancelled.message);

/** A Time & Materials order at `amount`, confirmed so its confirmation generates the full-amount step. */
const confirmedOrder = async (amount: number): Promise<Rec> => {
  const [account] = await verify.rows('crm_account', {});
  const order = await verify.hooks.run('crm_sales_order', 'insert', {
    name: `T&M order ${++k}`, crm_account: account!.id, status: 'draft', order_date: '2026-03-01', subtotal: amount, payment_terms: 'net_30',
  }, { as: admin });
  // Approved before (hotcrm#3090), so the admin's Confirm confirms it directly.
  await systemUpdate(verify, 'crm_sales_order', { id: order.id, approved_amount: 1_000_000_000 });
  await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'confirmed' }, { as: admin });
  await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [amount] }));
  return order;
};

/** A project of `pm`'s on a confirmed order, the consultant at 150 an hour, one approved timesheet for 2026-03-02..08. */
const orderedProject = async (amount: number) => {
  const order = await confirmedOrder(amount);
  const project = await verify.hooks.run('crm_project', 'insert', {
    name: `T&M project ${++k}`, kind: 'delivery', billing_type: 'time_and_materials', crm_account: order.crm_account, crm_sales_order: order.id,
  }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
  await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
  const sheet = await approvedSheet(project.id, '2026-03-02', '2026-03-08');
  return { order, project, sheet };
};
const approvedSheet = (projectId: string, start: string, end: string): Promise<Rec> => systemInsert(verify, 'crm_timesheet', {
  owner_id: member.id, crm_project: projectId, period_start: start, period_end: end, status: 'approved',
});
const hours = (sheet: Rec, date: string, h: number): Promise<Rec> =>
  systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: date, hours: h, is_billable: true });
const cancel = async (orderId: string): Promise<void> => {
  await verify.hooks.run('crm_sales_order', 'update', { id: orderId, status: 'cancelled' }, { as: admin });
  await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', orderId)).toHaveLength(1));
};

describe('Prepare Billing on a project whose order is Cancelled (hotcrm#2940)', () => {
  it('A/B: billed 900, cancelled, billed again: the trim clears the stamps, and the run is refused with the way out, in English and in Chinese; no step on the cancelled order', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    const e = await hours(sheet, '2026-03-02', 6);
    expect((await prepare(project.id, '2026-03-08')).status, 'control: the confirmed order bills').toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_100], billing: [900] });

    await cancel(order.id);
    await settle(async () => expect(await stepsOfOrder(order.id)).toEqual([]));
    expect((await row('crm_time_entry', e.id))!.crm_billing_milestone ?? null, 'the trim freed the row (objectstack#34899)').toBeNull();

    const refused = await prepare(project.id, '2026-03-08');
    expect({ status: refused.status, code: refused.code }, JSON.stringify(refused.body)).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(refused.message).toBe(cancelledReason());
    const zh = await prepare(project.id, '2026-03-08', 'zh-CN');
    expect({ status: zh.status, code: zh.code }, JSON.stringify(zh.body)).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(zh.message).toBe(cancelledReason('zh-CN'));
    expect(await stepsOfOrder(order.id), 'no new step on the cancelled order').toEqual([]);
    expect((await row('crm_time_entry', e.id))!.crm_billing_milestone ?? null, 'nothing stamped').toBeNull();
  }, 60_000);

  it('C2: 900 received in full, cancelled, then new time approved: the run is refused and the plan stays the one received step', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 6);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    const billing = (await stepsOfOrder(order.id)).find((s) => s.origin === 'billing')!;
    await verify.hooks.run('crm_payment', 'insert', { crm_billing_milestone: billing.id, payment_date: '2026-03-20', amount: 900 }, { as: finance.token });
    await cancel(order.id);
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ billing: [900] }));

    const later = await approvedSheet(project.id, '2026-03-09', '2026-03-15');
    const fresh = await hours(later, '2026-03-09', 3);
    const refused = await prepare(project.id, '2026-03-15');
    expect({ status: refused.status, code: refused.code }, JSON.stringify(refused.body)).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(refused.message).toBe(cancelledReason());
    expect(await byOrigin(order.id), 'no 450 step on the cancelled order').toEqual({ billing: [900] });
    expect((await row('crm_time_entry', fresh.id))!.crm_billing_milestone ?? null).toBeNull();
  }, 60_000);

  it('E: cancelled, then relinked to an active 5,000 order: the run bills 900 onto the active order and its generated step reads 4,100', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 6);
    expect((await prepare(project.id, '2026-03-08')).status).toBe(200);
    await cancel(order.id);
    await settle(async () => expect(await stepsOfOrder(order.id)).toEqual([]));

    const active = await confirmedOrder(5_000);
    await verify.hooks.run('crm_project', 'update', { id: project.id, crm_sales_order: active.id }, { as: admin });
    const res = await prepare(project.id, '2026-03-08');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await byOrigin(active.id)).toEqual({ order_confirmation: [4_100], billing: [900] });
    expect(await stepsOfOrder(order.id), 'the cancelled order gets nothing').toEqual([]);
  }, 60_000);

  it('control (ruling 2a): a Completed order is not refused; the run bills onto it', async () => {
    const { order, project, sheet } = await orderedProject(10_000);
    await hours(sheet, '2026-03-02', 2);
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'completed' }, { as: admin });
    const res = await prepare(project.id, '2026-03-08');
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await byOrigin(order.id)).billing).toEqual([300]);
  }, 60_000);
});
