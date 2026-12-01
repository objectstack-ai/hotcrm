// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;

/**
 * A cancelled order takes its payment plan off the books (hotcrm#2829, ruled
 * A on 2026-12-01, comment 7308570254). Cancel is the explicit path by which
 * an order's money leaves the books, and it is final; before this flow the
 * account dropped the order while its plan steps stayed open, so they kept
 * showing in Overdue Payment Plans and Planned This Month, and the contract's
 * Planned kept counting them. When the order's Status becomes Cancelled, each
 * of its plan steps is
 *
 * - **deleted** when nothing has been received on it;
 * - **lowered** to what was received when part of it was received, so its
 *   Open reads 0 and the received money stays a payment on the order;
 * - **left as it is** when it is received in full (or above its plan).
 *
 * So the data itself is right, and every reader of the plan (both follow-up
 * views, the order's and the contract's Planned, any later report) needs no
 * filter on the order's status. The order's own Unpaid and Uninvoiced read 0
 * once it is cancelled (`../extensions/sales-order.extension.ts`). Nothing is
 * restored: a cancelled order is never reopened (`sales_order_status_progression`).
 *
 * The mirror of `./sales-order-confirmed-plan-step.flow.ts` (confirm adds the
 * step, cancel takes it away), and shaped like it:
 *
 * - A flow on `crm_sales_order`, kept in this module: the order is the app
 *   package's object, which a module may not hook (ADR-0130 R4), and what it
 *   writes is this module's. With the module disabled it is not served, and
 *   the order still cancels.
 * - `runAs: 'system'` (AGENTS.md rule 9): the person who cancels an order may
 *   not write its plan, and the plan must still follow. It reads the order's
 *   steps inside the order's organization (rule 10) and writes nothing else:
 *   a delete or one column, `planned_amount`, on each step, by id, so the row
 *   stamp reads the step as it stands.
 * - Each step is guarded (`guarded`): a step the engine refuses keeps its
 *   amount and the others are still trimmed; the run history names the step
 *   that was skipped.
 */
export const SalesOrderCancelledPlanTrimFlow: Flow = {
  name: 'sales_order_cancelled_plan_trim',
  label: 'Cancelled Order Trims Its Payment Plan',
  description: 'When an order is cancelled, delete its payment plan steps that have received nothing, and lower a partly received step to what was received.',
  type: 'record_change',
  status: 'active',
  // Elevated on purpose (see the header): the person cancelling may not write
  // payment plans. The writes are a delete or `planned_amount`, on the steps
  // of this order, found under the organization pin.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (the order became Cancelled)',
      config: {
        objectName: 'crm_sales_order',
        triggerType: 'record-after-update',
        condition: P`has(record.status) && record.status == "cancelled" && (!has(previous.status) || previous.status != "cancelled")`,
      },
    },
    {
      id: 'find_steps',
      type: 'get_record',
      label: 'Find the Order\'s Payment Plan',
      config: {
        objectName: 'crm_billing_milestone',
        // The organization pin (rule 10): the order's own organization.
        filter: { crm_sales_order: cel`record.id`, organization_id: cel`record.organization_id` },
        limit: 500,
        outputVariable: 'orderSteps',
      },
    },
    {
      id: 'loop_steps',
      type: 'loop',
      label: 'For Each Plan Step',
      config: {
        collection: cel`orderSteps`,
        iteratorVariable: 'orderStep',
        body: guarded('step', {
          nodes: [
            // Gateway only: the predicates live on the out-edges. A step
            // received in full matches neither, and the iteration ends.
            { id: 'check_received', type: 'decision', label: 'Anything Received?' },
            {
              id: 'delete_step',
              type: 'delete_record',
              label: 'Delete the Step',
              // By id: one row, no bulk intent.
              config: { objectName: 'crm_billing_milestone', filter: { id: cel`orderStep.id` } },
            },
            {
              id: 'trim_step',
              type: 'update_record',
              label: 'Lower the Step to What Was Received',
              config: {
                objectName: 'crm_billing_milestone',
                filter: { id: cel`orderStep.id` },
                // ⛔ One column, written with the elevated context. The edge
                // into this node holds Received as a number above 0.
                fields: { planned_amount: cel`double(orderStep.received_amount)` },
              },
            },
            // The region's one exit (a loop body is single-exit): sets nothing.
            { id: 'step_done', type: 'assignment', label: 'Next Step' },
          ],
          edges: [
            // TOTALITY: the loop item is a raw driver row; Received is a
            // summary, absent or empty on a step no payment has named. Both
            // edges lead with `has(vars.orderStep)` and guard every field they
            // read. A step received in full satisfies neither, so its
            // iteration ends here, untouched.
            {
              id: 'b1', source: 'check_received', target: 'delete_step', type: 'conditional', label: 'Nothing received',
              condition: P`has(vars.orderStep) && (!has(vars.orderStep.received_amount) || vars.orderStep.received_amount == null || double(vars.orderStep.received_amount) == 0.0)`,
            },
            {
              id: 'b2', source: 'check_received', target: 'trim_step', type: 'conditional', label: 'Part received',
              condition: P`has(vars.orderStep) && has(vars.orderStep.received_amount) && vars.orderStep.received_amount != null && double(vars.orderStep.received_amount) > 0.0
                && double(vars.orderStep.received_amount) < (has(vars.orderStep.planned_amount) && vars.orderStep.planned_amount != null ? double(vars.orderStep.planned_amount) : 0.0)`,
            },
            { id: 'b3', source: 'delete_step', target: 'step_done', type: 'default' },
            { id: 'b4', source: 'trim_step', target: 'step_done', type: 'default' },
          ],
        }),
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'find_steps', type: 'default' },
    { id: 'e2', source: 'find_steps', target: 'loop_steps', type: 'default' },
    { id: 'e3', source: 'loop_steps', target: 'end', type: 'default' },
  ],
};
