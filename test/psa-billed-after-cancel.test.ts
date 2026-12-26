// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { flowRuns, hotcrmStack, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * The project's Billed counts the work a billing run took, not what the
 * payment plans hold now (hotcrm#2949, ruling B). A run bills 900 on a Time &
 * Materials order, 400 of it is received, then the order is cancelled: the
 * cancel trim lowers the billing payment plan to the 400 received
 * (`sales-order-cancelled-plan-trim.flow.ts`, hotcrm#2829 ruling A), and the
 * project still reads Billed 900, with nothing left to bill. The help text of
 * Billed and the billed measures' descriptions say so on screen; this pins the
 * figure they describe. On the shipped app booted by `@objectstack/verify`.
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
  pm = await signUpPerson(verify, 'pm@psa-billed-after-cancel.test', {
    name: 'Billed After Cancel PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  member = await signUpPerson(verify, 'member@psa-billed-after-cancel.test', {
    name: 'Billed After Cancel Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  finance = await signUpPerson(verify, 'ar@psa-billed-after-cancel.test', {
    name: 'Billed After Cancel Receivables', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  rate = await verify.hooks.run('crm_rate_card', 'insert', {
    name: `Billed After Cancel Consultant ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 60, bill_rate: 150,
  }, { as: admin });
}, 180_000);

const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];
const byOrigin = async (orderId: string): Promise<Record<string, number[]>> => {
  const out: Record<string, number[]> = {};
  for (const s of await verify.rows('crm_billing_milestone', { crm_sales_order: orderId })) {
    (out[s.origin ?? 'manual'] ??= []).push(Number(s.planned_amount));
  }
  for (const v of Object.values(out)) v.sort((a, b) => a - b);
  return out;
};
/** Approved to Bill, Billed, Not Yet Billed. */
const figures = async (id: string): Promise<number[]> => {
  const p = (await row('crm_project', id))!;
  return [p.billable_amount, p.billed_amount, p.unbilled_amount].map((v) => Number(v ?? 0));
};

describe('Billed after a partial receipt and a cancelled order (hotcrm#2949)', () => {
  it('billed 900, 400 received, order cancelled: the payment plan reads 400 and the project still reads Billed 900', async () => {
    // A confirmed 10,000 Time & Materials order, its project, and 6 approved hours at 150.
    const [account] = await verify.rows('crm_account', {});
    const order = await verify.hooks.run('crm_sales_order', 'insert', {
      name: `T&M order ${++k}`, crm_account: account!.id, status: 'draft', order_date: '2026-03-01', subtotal: 10_000, payment_terms: 'net_30',
    }, { as: admin });
    // Approved before (hotcrm#3090), so the admin's Confirm confirms it directly.
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, approved_amount: 1_000_000_000 });
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'confirmed' }, { as: admin });
    await settle(async () => expect(await byOrigin(order.id)).toEqual({ order_confirmation: [10_000] }));
    const project = await verify.hooks.run('crm_project', 'insert', {
      name: `T&M project ${++k}`, kind: 'delivery', billing_type: 'time_and_materials', crm_account: order.crm_account, crm_sales_order: order.id,
    }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
    const sheet = await systemInsert(verify, 'crm_timesheet', {
      owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
    });
    const hours = await systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: '2026-03-02', hours: 6, is_billable: true });

    const res = await verify.raw('/api/v1/actions/crm_project/prepare_billing', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${pm.token}` },
      body: JSON.stringify({ recordId: project.id, params: { through_date: '2026-03-08' } }),
    });
    expect(res.status, JSON.stringify(await res.clone().json())).toBe(200);
    expect(await byOrigin(order.id)).toEqual({ order_confirmation: [9_100], billing: [900] });
    expect(await figures(project.id), 'control: before the cancel the run reads Billed 900').toEqual([900, 900, 0]);

    // 400 of the 900 is received, then the order is cancelled.
    const billing = (await verify.rows('crm_billing_milestone', { crm_sales_order: order.id })).find((s) => s.origin === 'billing')!;
    await verify.hooks.run('crm_payment', 'insert', { crm_billing_milestone: billing.id, payment_date: '2026-03-20', amount: 400 }, { as: finance.token });
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'cancelled' }, { as: admin });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', order.id)).toHaveLength(1));
    await settle(async () => expect(await byOrigin(order.id), 'the trim lowers the billing payment plan to the 400 received').toEqual({ billing: [400] }));

    // The project keeps the work the run took: Billed 900, nothing left to bill.
    expect((await row('crm_time_entry', hours.id))!.crm_billing_milestone, 'the hours stay billed on the lowered payment plan').toBe(billing.id);
    expect(await figures(project.id), 'Billed counts the work taken, not the 400 the plan holds now').toEqual([900, 900, 0]);
  }, 60_000);
});
