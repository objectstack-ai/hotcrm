// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * The payment plan follows the order's amount, as far as it safely can (the
 * 2026-11-26 ruling, hotcrm#2806, item 5): when an order's Total Price
 * changes,
 *
 * - and the order has exactly one plan step and nothing has been received on
 *   it, that step's Planned Amount becomes the new total (the generated step,
 *   `./sales-order-confirmed-plan-step.flow.ts`, is the usual case),
 *   unless that step was written by a billing run (its Created From is
 *   `billing`; the maintainer's ruling B1 on hotcrm#2926): its amount is the
 *   total of the time and expenses billed on it, so it is left as it is;
 * - and the order has several steps, exactly one of them generated
 *   (`order_confirmation`) and at least one written by a billing run, the
 *   generated step is derived again as the plan's remainder (hotcrm#2939):
 *   the new total less every other step, the same rule Prepare Billing
 *   (`parked/project-delivery/src/psa/actions/billing.actions.ts`) and a deleted billing step
 *   (`../objects/billing_milestone.hook.ts`) apply. Never below what is
 *   received on it, nor below what is invoiced against it (the invoices
 *   naming it, a cancelled one counting for nothing; ruling 3A' on
 *   hotcrm#2942); at 0 or below with nothing received and no invoice naming
 *   it, it is deleted. The billing steps keep their amounts. The order's
 *   Planned (`../extensions/sales-order.extension.ts`) is every step, so the
 *   other steps are its Planned less the generated step's own amount;
 *   A cancelled order is never derived: the cancel flow
 *   (`./sales-order-cancelled-plan-trim.flow.ts`) took its plan off the books
 *   and its Total Price stays, so a remainder would rebuild what it took off;
 * - otherwise the plan is the rep's and is left alone: the order shows
 *   *Payment Plan Differs* while the plan's total is not the order's
 *   (`../extensions/sales-order.extension.ts`), the notice the ruling asks
 *   for. A plan with no billing-run step is that case, generated step or
 *   not: the derivation follows billing, and a plan the rep split by hand
 *   stays the rep's.
 *
 * Shaped like the confirmation flow (see its header): a flow on the app
 * package's order, kept in this module; the order read back as stored;
 * `runAs: 'system'` with the organization pin (AGENTS.md rules 9 and 10),
 * because the person whose edit moves the total may not write plans. The
 * writes are `planned_amount` on the order's lone step, and `planned_amount`
 * on, or the delete of, its one generated step, by id. The flow runs once the
 * order's write has committed, outside its transaction. The delete is a
 * compare-and-set (`multi: true` over the step's id AND the amount read), so a
 * step another writer moved in between is not deleted. The write is not: a
 * `multi` update that sets an input of the stored Open is the warning
 * `flow-multi-update-moves-stored-input`, which `os lint --strict` refuses,
 * though the id pins one row. So a billing run that derives the same step
 * between this flow's read and its write is overwritten with a remainder read
 * before that run's step existed: the plan then exceeds the order by that
 * step, *Payment Plan Differs* shows it, and the next derivation (a run, a
 * deleted billing step, a total change) puts it right. An order's total
 * changes only while it is Draft (hotcrm#2826), so the window is narrow.
 */

/**
 * The derivation's terms, as CEL over the stored order (`orderNow`) and the
 * generated step read on its own (`genStep`), each read guarded (AGENTS.md,
 * TOTAL predicates). Built from parts, so spelled as the expression object `P`
 * compiles to (`P` would quote an interpolated string as a CEL string literal).
 */
const TOTAL = '(has(vars.orderNow.total_price) && vars.orderNow.total_price != null ? double(vars.orderNow.total_price) : 0.0)';
const PLANNED = '(has(vars.orderNow.planned_amount) && vars.orderNow.planned_amount != null ? double(vars.orderNow.planned_amount) : 0.0)';
const GEN = '(has(vars.genStep.planned_amount) && vars.genStep.planned_amount != null ? double(vars.genStep.planned_amount) : 0.0)';
const RECEIVED = '(has(vars.genStep.received_amount) && vars.genStep.received_amount != null ? double(vars.genStep.received_amount) : 0.0)';
/** What is invoiced against the step, to whole cents: the loop's sum of the invoices naming it, a cancelled one counting for nothing. */
const INVOICED = 'double(round((has(vars.invoiced) && vars.invoiced != null ? double(vars.invoiced) : 0.0) * 100.0)) / 100.0';
/** One invoice's part of that sum (`expression()`, not `P`, for the same reason as the terms above). */
const INVOICE_PART = '(has(genInvoice.status) && genInvoice.status == "cancelled") || !has(genInvoice.amount) || isBlank(genInvoice.amount) ? 0.0 : double(genInvoice.amount)';
/** The remainder, to whole cents: `round()` returns an int, so the divisor is a double (#1984). */
const REMAINDER = `double(round((${TOTAL} - (${PLANNED} - ${GEN})) * 100.0)) / 100.0`;
/** Nothing on the step: no money received, no invoice naming it (a cancelled one included, ruling 4A). */
const BARE = `${RECEIVED} == 0.0 && (!has(vars.genInvoices) || vars.genInvoices == null || size(vars.genInvoices) == 0)`;
/** The floor (ruling 3A' on hotcrm#2942): the larger of Received and Invoiced, each never below 0. */
const FLOOR = `${RECEIVED} > (${INVOICED}) ? ${RECEIVED} : (${INVOICED})`;
/** What the step is set to: the remainder, never below the floor (which is never below 0). */
const DERIVED = 'vars.remainder > vars.floor ? vars.remainder : vars.floor';
/** What to do: delete (the remainder is gone and nothing is on the step), write (it moved), or nothing. */
const OUTCOME = `vars.remainder <= 0.0 && vars.bare ? "delete" : ((${DERIVED}) != vars.held ? "write" : "none")`;

export const SalesOrderAmountPlanStepFlow: Flow = {
  name: 'sales_order_amount_plan_step',
  label: 'Payment Plan Follows the Order Amount',
  description: 'When an order\'s total changes: a lone payment plan step with nothing received takes the new total; with billing-run steps, the generated step becomes the total less the other steps.',
  type: 'record_change',
  status: 'active',
  // Elevated on purpose (see the header): the person whose edit moves the
  // order's total may not write payment plans, and the plan must still follow.
  // The writes are the lone step's Planned Amount, or the generated step's
  // (or its delete), each found under the organization pin.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (the order\'s total changed)',
      config: {
        objectName: 'crm_sales_order',
        triggerType: 'record-after-update',
        condition: P`(has(record.total_price) && record.total_price != null ? double(record.total_price) : 0.0) != (has(previous.total_price) && previous.total_price != null ? double(previous.total_price) : 0.0)`,
      },
    },
    {
      id: 'find_steps',
      type: 'get_record',
      label: 'Find the Order\'s Payment Plan',
      config: {
        objectName: 'crm_billing_milestone',
        // The organization pin (rule 10): the order's own organization. Two
        // are enough to tell "one" from "more than one".
        filter: { crm_sales_order: cel`record.id`, organization_id: cel`record.organization_id` },
        limit: 2,
        outputVariable: 'orderSteps',
      },
    },
    {
      // The lone step read on its own, so its Received can be tested with a
      // `has()` guard (a guard cannot name a list element).
      id: 'get_step',
      type: 'get_record',
      label: 'Get the Lone Step',
      config: { objectName: 'crm_billing_milestone', filter: { id: cel`vars.orderSteps[0].id` }, outputVariable: 'loneStep' },
    },
    {
      id: 'get_order',
      type: 'get_record',
      label: 'Get the Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`record.id` }, outputVariable: 'storedOrder' },
    },
    {
      id: 'update_step',
      type: 'update_record',
      label: 'Set the Step to the Order Total',
      config: {
        objectName: 'crm_billing_milestone',
        // By id, so the row stamp reads the step as it stands.
        filter: { id: cel`vars.loneStep.id` },
        // ⛔ One column, written with the elevated context.
        fields: {
          planned_amount: cel`has(vars.storedOrder.total_price) && vars.storedOrder.total_price != null ? double(vars.storedOrder.total_price) : 0.0`,
        },
      },
    },
    // The derivation (hotcrm#2939): an order with several steps.
    {
      id: 'find_generated',
      type: 'get_record',
      label: 'Find the Generated Steps',
      config: {
        objectName: 'crm_billing_milestone',
        // Two are enough to tell "one" from "more than one" (ruling 3A on hotcrm#2938).
        filter: { crm_sales_order: cel`record.id`, origin: 'order_confirmation', organization_id: cel`record.organization_id` },
        limit: 2,
        outputVariable: 'genSteps',
      },
    },
    {
      id: 'find_billing',
      type: 'get_record',
      label: 'Find a Billing-Run Step',
      config: {
        objectName: 'crm_billing_milestone',
        filter: { crm_sales_order: cel`record.id`, origin: 'billing', organization_id: cel`record.organization_id` },
        outputVariable: 'billingStep',
      },
    },
    {
      // Read on its own, so its fields can be tested with a `has()` guard.
      id: 'get_generated',
      type: 'get_record',
      label: 'Get the Generated Step',
      config: { objectName: 'crm_billing_milestone', filter: { id: cel`vars.genSteps[0].id`, organization_id: cel`record.organization_id` }, outputVariable: 'genStep' },
    },
    {
      // The invoices naming the step (the hidden `crm_invoice.crm_billing_milestone`):
      // any one keeps it from being deleted, and what they invoice is a floor.
      // Every status is read, and a cancelled one summed as 0 below (a filter
      // on status would also drop a row with no status).
      id: 'find_invoices',
      type: 'get_record',
      label: 'Find the Invoices Naming It',
      config: { objectName: 'crm_invoice', filter: { crm_billing_milestone: cel`vars.genStep.id`, organization_id: cel`record.organization_id` }, limit: 500, outputVariable: 'genInvoices' },
    },
    {
      id: 'zero_invoiced',
      type: 'assignment',
      label: 'Start the Invoiced Sum',
      config: { assignments: { invoiced: expression('0.0', 'cel') } },
    },
    {
      id: 'sum_invoiced',
      type: 'loop',
      label: 'Sum What Is Invoiced Against It',
      config: {
        collection: expression('has(vars.genInvoices) && vars.genInvoices != null ? vars.genInvoices : []', 'cel'),
        iteratorVariable: 'genInvoice',
        body: {
          nodes: [
            {
              id: 'add_invoice',
              type: 'assignment',
              label: 'Add the Invoice',
              config: { assignments: { invoiced: expression(`invoiced + (${INVOICE_PART})`, 'cel') } },
            },
          ],
          edges: [],
        },
      },
    },
    {
      // Read after the steps, so its Planned (every step) is the plan they make.
      id: 'read_order',
      type: 'get_record',
      label: 'Read the Order and Its Planned',
      config: { objectName: 'crm_sales_order', filter: { id: cel`record.id` }, outputVariable: 'orderNow' },
    },
    {
      // The derivation's terms, computed once (one predicate over all of them
      // exceeds the CEL size budget).
      id: 'compute',
      type: 'assignment',
      label: 'Compute the Remainder',
      config: {
        assignments: {
          remainder: expression(REMAINDER, 'cel'),
          floor: expression(FLOOR, 'cel'),
          held: expression(GEN, 'cel'),
          bare: expression(BARE, 'cel'),
        },
      },
    },
    {
      // Decided in a node, not in the edges: the edges below compare one
      // bound string, which answers on every shape the variable can take.
      id: 'decide',
      type: 'assignment',
      label: 'Decide What the Remainder Means',
      config: {
        assignments: {
          derived: expression(DERIVED, 'cel'),
          outcome: expression(OUTCOME, 'cel'),
        },
      },
    },
    {
      id: 'derive_step',
      type: 'update_record',
      label: 'Set the Generated Step to the Remainder',
      config: {
        objectName: 'crm_billing_milestone',
        // By id, so the row stamp reads the step as it stands; not a
        // compare-and-set (the header says why, and what that leaves).
        filter: { id: cel`vars.genStep.id` },
        // ⛔ One column, written with the elevated context.
        fields: { planned_amount: cel`vars.derived` },
      },
    },
    {
      id: 'delete_generated',
      type: 'delete_record',
      label: 'Delete the Generated Step',
      // The same compare-and-set as the write above.
      config: { objectName: 'crm_billing_milestone', filter: { id: cel`vars.genStep.id`, planned_amount: cel`vars.genStep.planned_amount` }, multi: true },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'find_steps', type: 'default' },
    { id: 'e2', source: 'find_steps', target: 'get_step', type: 'conditional', condition: P`has(vars.orderSteps) && vars.orderSteps != null && size(vars.orderSteps) == 1`, label: 'One step' },
    { id: 'e3', source: 'find_steps', target: 'end', type: 'conditional', condition: P`!has(vars.orderSteps) || vars.orderSteps == null || size(vars.orderSteps) == 0 || (size(vars.orderSteps) > 1 && has(record.status) && record.status == "cancelled")`, label: 'None, or several on a cancelled order' },
    // A cancelled order's plan is the cancel flow's (hotcrm#2829): its total stays as it was, so a remainder would rebuild what the trim took off.
    { id: 'e8', source: 'find_steps', target: 'find_generated', type: 'conditional', condition: P`has(vars.orderSteps) && vars.orderSteps != null && size(vars.orderSteps) > 1 && !(has(record.status) && record.status == "cancelled")`, label: 'Several, not cancelled' },
    {
      id: 'e6', source: 'get_step', target: 'get_order', type: 'conditional', label: 'Nothing received, not a billing run',
      condition: P`has(vars.loneStep) && vars.loneStep != null && (!has(vars.loneStep.received_amount) || vars.loneStep.received_amount == null || double(vars.loneStep.received_amount) == 0.0)
        && !(has(vars.loneStep.origin) && vars.loneStep.origin == "billing")`,
    },
    {
      id: 'e7', source: 'get_step', target: 'end', type: 'conditional', label: 'Something received, or a billing run',
      condition: P`!has(vars.loneStep) || vars.loneStep == null || (has(vars.loneStep.received_amount) && vars.loneStep.received_amount != null && double(vars.loneStep.received_amount) != 0.0)
        || (has(vars.loneStep.origin) && vars.loneStep.origin == "billing")`,
    },
    { id: 'e4', source: 'get_order', target: 'update_step', type: 'default' },
    { id: 'e5', source: 'update_step', target: 'end', type: 'default' },
    { id: 'e9', source: 'find_generated', target: 'find_billing', type: 'default' },
    {
      id: 'e10', source: 'find_billing', target: 'get_generated', type: 'conditional', label: 'One generated step, and billing',
      condition: P`has(vars.genSteps) && vars.genSteps != null && size(vars.genSteps) == 1 && has(vars.billingStep) && vars.billingStep != null`,
    },
    {
      id: 'e11', source: 'find_billing', target: 'end', type: 'conditional', label: 'No generated step, several, or no billing',
      condition: P`!has(vars.genSteps) || vars.genSteps == null || size(vars.genSteps) != 1 || !has(vars.billingStep) || vars.billingStep == null`,
    },
    { id: 'e12', source: 'get_generated', target: 'find_invoices', type: 'default' },
    { id: 'e13', source: 'find_invoices', target: 'zero_invoiced', type: 'default' },
    { id: 'e21', source: 'zero_invoiced', target: 'sum_invoiced', type: 'default' },
    { id: 'e22', source: 'sum_invoiced', target: 'read_order', type: 'default' },
    { id: 'e19', source: 'read_order', target: 'compute', type: 'default' },
    { id: 'e20', source: 'compute', target: 'decide', type: 'default' },
    { id: 'e14', source: 'decide', target: 'delete_generated', type: 'conditional', label: 'The remainder is gone', condition: P`vars.outcome == "delete"` },
    { id: 'e15', source: 'decide', target: 'derive_step', type: 'conditional', label: 'The remainder moved', condition: P`vars.outcome == "write"` },
    { id: 'e16', source: 'decide', target: 'end', type: 'conditional', label: 'Already the remainder', condition: P`vars.outcome != "delete" && vars.outcome != "write"` },
    { id: 'e17', source: 'derive_step', target: 'end', type: 'default' },
    { id: 'e18', source: 'delete_generated', target: 'end', type: 'default' },
  ],
};
