// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, systemInsert, systemUpdate } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A deleted billing-run step derives the order's generated step again
 * (`billing_step_derive_remainder`, hotcrm#2939), on the shipped app booted by
 * `@objectstack/verify`.
 *
 * Billing-run steps (`origin = billing`) were written by Project Delivery's
 * Prepare Billing, which left the package (hotcrm#3214). An install upgraded
 * from one that billed keeps those steps, and the Order to Cash hook still
 * keeps the plan whole when one is deleted. The steps here are written the way
 * that install holds them: by the system, as stored rows. The run-side cases
 * are parked with the module (`parked/project-delivery/test/psa-prepare-billing-order-step.test.ts`).
 */

let verify: VerifyStack;
let admin: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
}, 180_000);

const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const row = async (object: string, id: string): Promise<Rec | undefined> => (await verify.rows(object, { id }))[0];
const stepsOfOrder = (orderId: string): Promise<Rec[]> => verify.rows('crm_billing_milestone', { crm_sales_order: orderId });

/** A confirmed order at `amount`; its confirmation generates the full-amount step. */
const confirmedOrder = async (amount: number): Promise<{ order: Rec; auto: Rec }> => {
  const [account] = await verify.rows('crm_account', {});
  const order = await verify.hooks.run('crm_sales_order', 'insert', {
    name: `Billed order ${++k}`, crm_account: account!.id, status: 'draft', order_date: '2026-03-01', subtotal: amount, payment_terms: 'net_30',
  }, { as: admin });
  await systemUpdate(verify, 'crm_sales_order', { id: order.id, approved_amount: 1_000_000_000 });
  await verify.hooks.run('crm_sales_order', 'update', { id: order.id, status: 'confirmed' }, { as: admin });
  await settle(async () => expect((await stepsOfOrder(order.id)).map((s) => s.origin)).toEqual(['order_confirmation']));
  const [auto] = await stepsOfOrder(order.id);
  return { order, auto: auto! };
};

describe('a deleted billing-run step gives its amount back to the generated step (billing_step_derive_remainder)', () => {
  it('10,000 order billed 300 (generated at 9,700): deleting the billing step sets the generated step to 10,000', async () => {
    const { order, auto } = await confirmedOrder(10_000);
    const billed = await systemInsert(verify, 'crm_billing_milestone', {
      name: `Billing run ${++k}`, crm_sales_order: order.id, origin: 'billing', planned_amount: 300, planned_date: '2026-03-10',
    });
    await systemUpdate(verify, 'crm_billing_milestone', { id: auto.id, planned_amount: 9_700 });
    expect((await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${billed.id}`)).status).toBe(200);
    await settle(async () => expect(Number((await row('crm_billing_milestone', auto.id))!.planned_amount), '10,000 less no other step').toBe(10_000));
  }, 30_000);

  it('a step typed by hand is not a billing run: deleting it leaves the generated step as it is', async () => {
    const { order, auto } = await confirmedOrder(10_000);
    await verify.hooks.run('crm_billing_milestone', 'update', { id: auto.id, planned_amount: 6_000 }, { as: admin });
    const byHand = await verify.hooks.run('crm_billing_milestone', 'insert', {
      name: `Advance ${++k}`, crm_sales_order: order.id, planned_amount: 4_000, planned_date: '2026-03-15',
    }, { as: admin });
    expect((await verify.apiAs(admin, 'DELETE', `/data/crm_billing_milestone/${byHand.id}`)).status).toBe(200);
    // Give an after-delete hook the time it would take, then read.
    await new Promise((r) => setTimeout(r, 500));
    expect(Number((await row('crm_billing_milestone', auto.id))!.planned_amount)).toBe(6_000);
  }, 30_000);
});
