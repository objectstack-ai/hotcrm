// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi, HookLogContext } from '../../sales/objects/_hook-api';
import { createOwnerFromSource } from './_owner-from-source';
import { createO2cRowStamp } from './_row-stamp';

/** The account stamp, from the step's contract — see `_row-stamp.ts`. */
const billingMilestoneRowStamp: Hook = createO2cRowStamp('crm_billing_milestone', 'billing_milestone_row_stamp');

/** Whose the step is: the owner of its order or contract — see `_owner-from-source.ts`. */
const billingMilestoneOwnerFromSource: Hook = createOwnerFromSource('crm_billing_milestone', 'billing_milestone_owner_from_source');

/**
 * A deleted billing step re-derives the order's generated step (hotcrm#2939).
 * The step the order's confirmation generated (`origin = order_confirmation`)
 * is the plan's remainder: the order's Total Price less every other step of
 * the order. A billing run (Prepare Billing, `parked/project-delivery/src/psa/actions/billing.actions.ts`)
 * sets it so in its own transaction; deleting the billing step takes that
 * step out of the sum, so the remainder grows back by it. It replaces the
 * give-back of hotcrm#2934, which added the deleted step's amount back and
 * had to trust the Total Price cap for a step that had taken less or nothing:
 * the derivation reads what is there, so the amount every run once took no
 * longer matters, and a plan left wrong by an earlier miss, or by billing
 * before hotcrm#2934, is put right the next time any derivation runs.
 *
 * The same rules as the run's: exactly one generated step on the order (with
 * several there is no one remainder, and they are left as they are); never
 * below what is received on it, nor below what is invoiced against it (the
 * invoices naming it, a cancelled one counting for nothing; ruling 3A' on
 * hotcrm#2942), nor below 0; a cancelled order's plan is the cancel flow's
 * (`../flows/sales-order-cancelled-plan-trim.flow.ts` deletes the steps one by
 * one, and this hook leaves them to it). The step is SET to the remainder,
 * not raised by the deleted amount: a delete takes a step out of the sum, so
 * the remainder is usually above what the step holds, but a generated step a
 * person raised by hand above the remainder is lowered to it, as a billing run
 * would. The hook never deletes the generated step: a remainder at 0 or below
 * with nothing received or invoiced on it is left to the next run. When the
 * generated step is gone (a run billed the order's amount), nothing is
 * recreated: the plan reads short until the next run bills the rows again.
 *
 * `runAs: 'system'` (AGENTS.md rule 9): the person deleting may not write the
 * generated step. Every read is keyed to the deleted step's order (rule 10).
 *
 * **Where it runs, and why that is safe.** An `afterDelete` hook runs once the
 * delete has committed, outside its transaction, so it reads the plan without
 * the deleted step. Its write is a compare-and-set on the amount read
 * (`HookCompareAndSetOptions`, the one rostered predicate write in
 * `src/sales/objects/_hook-api.ts`, AGENTS.md rule 11), so a billing run
 * deriving the step at the same time is never overwritten: a miss reads the
 * whole plan again, up to three attempts. After the third miss it logs a
 * warning and writes nothing. Because the value is derived from the plan as it
 * stands, not added to what is there, a miss is not lost: the next run, delete
 * or change of the order's total derives the same step from the same plan.
 */
const billingStepDeriveRemainder: Hook = {
  name: 'billing_step_derive_remainder',
  object: 'crm_billing_milestone',
  events: ['afterDelete'],
  priority: 100,
  runAs: 'system',
  description: 'When a billing-run step is deleted, set the order\'s generated step to the order total less the other steps.',
  handler: async (ctx: HookContext & HookLogContext) => {
    const refOf = (v: unknown): string => (v && typeof v === 'object' ? String((v as Record<string, unknown>).id ?? '') : String(v ?? ''));
    const num = (v: unknown): number => (typeof v === 'number' && isFinite(v) ? v : 0);
    const round2 = (v: number): number => Math.round(v * 100) / 100;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const gone = (ctx.previous ?? {}) as Record<string, unknown>;
    const orderId = refOf(gone.crm_sales_order);
    if (gone.origin !== 'billing' || !orderId) return;
    const org = gone.organization_id;
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    // A plan is a handful of steps; at the cap the hook cannot know it read
    // them all, and leaves the step as it is rather than derive from part.
    const TOP = 1000;
    const M = api.object('crm_billing_milestone');
    let autoId = '';
    let target = 0;
    for (let attempt = 0; attempt < 3; attempt++) {
      const order = await api.object('crm_sales_order').findOne({ where: { id: orderId, ...inOrg }, fields: ['id', 'status', 'total_price'] });
      if (!order || order.status === 'cancelled') return;
      const plan = await M.find({ where: { crm_sales_order: orderId, ...inOrg }, fields: ['id', 'origin', 'planned_amount', 'received_amount'], top: TOP });
      if (plan.length >= TOP) return;
      const autos = plan.filter((st) => st.origin === 'order_confirmation');
      if (autos.length !== 1) return;
      const auto = autos[0]!;
      autoId = refOf(auto.id);
      const before = num(auto.planned_amount);
      const received = num(auto.received_amount);
      const others = plan.filter((st) => refOf(st.id) !== autoId).reduce((sum, st) => sum + num(st.planned_amount), 0);
      target = round2(num(order.total_price) - others);
      const invoices = await api.object('crm_invoice').find({ where: { crm_billing_milestone: autoId, ...inOrg }, fields: ['id', 'amount', 'status'], top: TOP });
      if (invoices.length >= TOP) return;
      const invoiced = round2(invoices.filter((v) => v.status !== 'cancelled').reduce((sum, v) => sum + num(v.amount), 0));
      if (!(target > 0) && received === 0 && invoiced === 0) return;
      const after = round2(Math.max(target, received, invoiced, 0));
      if (after === before) return;
      // The compare-and-set: 1 row written while the step still held `before`.
      const written = await M.update({ planned_amount: after }, { where: { id: autoId, planned_amount: before }, multi: true });
      if (written === 1) return;
    }
    ctx.log?.warn('billing_step_derive_remainder: the generated plan step kept changing; it was not derived', { order: orderId, step: autoId, remainder: target });
  },
};

export default [billingMilestoneRowStamp, billingMilestoneOwnerFromSource, billingStepDeriveRemainder];
