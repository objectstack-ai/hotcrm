// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { Payment } from '../objects/payment.object';
type Flow = Automation.Flow;

/**
 * Record Payment — enter a payment from the payment plan step it collects
 * (hotcrm#2947 ruling 5A).
 *
 * Finance reads the payment plan and writes payments (`ar_accountant`); until
 * this flow, a payment against a step was entered from the Payments list and
 * the step picked by hand. The step's Record Payment button
 * (`record_payment`, `../actions/billing_milestone.actions.ts`) opens this
 * form with the step, its order and its contract already shown, and the
 * amount still open on the step.
 *
 * ## As the person, nothing elevated (AGENTS.md rule 9)
 *
 * `runAs: 'user'`: the step is read and the payment created with the
 * person's own grants, so a person who may not create payments is refused at
 * the insert exactly as on the Payments list's New. No permission changes:
 * the button is drawn only for a person who may create payments, and the
 * insert is still judged by the permission set, `payment_plan_step_stamp`
 * and the payment's rules.
 *
 * ## Invoices stay out (hotcrm#2803, hotcrm#2806)
 *
 * The payment names no invoice: invoices and payments run in parallel, and
 * the plan step carries no Invoiced figure. The step's Request Invoice
 * (hotcrm#3056, `billing-milestone-request-invoice.flow.ts`) copies the step
 * into an invoice request and ties nothing to the step either.
 *
 * ## Shape
 *
 * `get_step` reads the step as the person. `check_step`, `check_order` and
 * `check_received` are `decision`s, not complementary conditionals off the
 * reads: the form, a screen that parks the run, is among `check_received`'s
 * targets (the objectstack#38970 parse rule, see
 * `src/revenue/flows/quote-generation.flow.ts` `check_copied`), and the
 * other two route to it. A step the person cannot read (or that was deleted
 * after the page was opened) ends refused, with nothing written.
 *
 * ## Closed steps are refused (hotcrm#2966)
 *
 * Two more refusals, before the form, each with nothing written, as Draft
 * Contract refuses a cancelled order (`sales_order_draft_contract`
 * `refuse_cancelled`):
 *
 *  - the step's ORDER is Cancelled (`refuse_cancelled`). `get_order` reads
 *    it as the person, and only when the step names one: a filter on an
 *    empty id refuses the read itself, so a step with no order skips it and
 *    is never refused as cancelled;
 *  - the step is already RECEIVED IN FULL (`refuse_received`): its Received
 *    reaches its Planned Amount, which is its Open at 0 or below. Read from
 *    the two figures, not the stored Open, so a step whose Open was never
 *    materialised is still judged.
 *
 * The button stays drawn on such steps: whether the order is cancelled is
 * not on the step, and the refusal says why. The Payments list's New is not
 * part of this (hotcrm#2966).
 */

// The step and its order as read, every field read led by `has()` on the
// variable and on the field (a raw row is sparse). `orderRecord` is read only
// by `check_order`, which only `get_order` leads to; an order the person
// cannot read binds `null` and is not judged cancelled.
const HAS_ORDER = 'has(vars.stepRecord) && has(vars.stepRecord.crm_sales_order) && vars.stepRecord.crm_sales_order != null && vars.stepRecord.crm_sales_order != ""';
const CANCELLED = 'has(vars.orderRecord) && vars.orderRecord != null && has(vars.orderRecord.status) && vars.orderRecord.status == "cancelled"';
const RECEIVED = 'has(vars.stepRecord) && has(vars.stepRecord.planned_amount) && vars.stepRecord.planned_amount != null'
  + ' && (has(vars.stepRecord.received_amount) && vars.stepRecord.received_amount != null ? double(vars.stepRecord.received_amount) : 0.0)'
  + ' >= double(vars.stepRecord.planned_amount)';
export const BillingMilestoneRecordPaymentFlow: Flow = {
  name: 'billing_milestone_record_payment',
  label: 'Record Payment from Payment Plan',
  description: "Record a payment against a payment plan step, with the step, its order and its contract filled in.",
  type: 'screen',
  status: 'active',
  runAs: 'user',
  variables: [
    // MUST be `recordId` — the console's flow-action trigger seeds only that
    // name ({ recordId, objectName }).
    { name: 'recordId', type: 'text', isInput: true, isOutput: false },
    { name: 'paymentDate', type: 'date', isInput: true, isOutput: false },
    { name: 'amount', type: 'number', isInput: true, isOutput: false },
    { name: 'method', type: 'text', isInput: true, isOutput: false },
  ],
  nodes: [
    { id: 'start', type: 'start', label: 'Start', config: { objectName: 'crm_billing_milestone' } },
    {
      // As the person: a step they cannot read binds `null`.
      id: 'get_step', type: 'get_record', label: 'Get Payment Plan Step',
      config: { objectName: 'crm_billing_milestone', filter: { id: cel`recordId` }, outputVariable: 'stepRecord' },
    },
    { id: 'check_step', type: 'decision', label: 'Step Found?' },
    {
      id: 'refuse_missing', type: 'end', label: 'Step Not Found',
      config: { outcome: 'refused', message: 'This payment plan step no longer exists, or you cannot open it. No payment was recorded.' },
    },
    {
      // As the person, and only for a step that names an order (see "Closed
      // steps are refused").
      id: 'get_order', type: 'get_record', label: 'Get Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`stepRecord.crm_sales_order` }, outputVariable: 'orderRecord' },
    },
    { id: 'check_order', type: 'decision', label: 'Order Cancelled?' },
    { id: 'check_received', type: 'decision', label: 'Step Received in Full?' },
    {
      id: 'refuse_cancelled', type: 'end', label: 'Order Is Cancelled',
      config: { outcome: 'refused', message: "This payment plan step's order is cancelled. No payment was recorded." },
    },
    {
      id: 'refuse_received', type: 'end', label: 'Step Received in Full',
      config: { outcome: 'refused', message: 'This payment plan step is already received in full. No payment was recorded.' },
    },
    {
      id: 'payment_form', type: 'screen', label: 'Payment Details',
      config: {
        title: 'Record Payment',
        description: 'The payment is recorded against this payment plan step, and against its order and its contract when the step names them.',
        fields: [
          // The three sources, filled from the step and shown as links: a
          // `record_link` takes no input, so they are not retyped here. The
          // insert below writes the step and the order, else the contract.
          { name: 'stepLink', label: 'Payment Plan', type: 'record_link', reference: 'crm_billing_milestone', defaultValue: cel`recordId` },
          {
            name: 'orderLink', label: 'Order', type: 'record_link', reference: 'crm_sales_order',
            defaultValue: cel`has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null ? stepRecord.crm_sales_order : null`,
          },
          {
            name: 'contractLink', label: 'Contract', type: 'record_link', reference: 'crm_contract',
            defaultValue: cel`has(stepRecord.crm_contract) && stepRecord.crm_contract != null ? stepRecord.crm_contract : null`,
          },
          { name: 'paymentDate', label: 'Payment Date', type: 'date', required: true, defaultValue: cel`isoDate(today())` },
          // What is still open on the step, as a suggestion; finance types
          // what was actually received. A step already received in full
          // suggests nothing. `min: 0` is the payment's own floor; 0 itself is
          // refused by `payment_amount_above_zero` on the insert.
          {
            name: 'amount', label: 'Amount', type: 'currency', required: true, min: 0,
            defaultValue: cel`has(stepRecord.open_amount) && stepRecord.open_amount != null && double(stepRecord.open_amount) > 0.0 ? stepRecord.open_amount : null`,
          },
          {
            name: 'method', label: 'Method', type: 'select', required: true, defaultValue: 'bank_transfer',
            // crm_payment.method's OWN options, read off the object (#490):
            // never a hand-copied subset.
            options: Payment.fields.method.options!.map(({ label, value }) => ({ label, value })),
          },
        ],
      },
    },
    {
      id: 'create_payment', type: 'create_record', label: 'Create Payment',
      config: {
        objectName: 'crm_payment',
        fields: {
          crm_billing_milestone: cel`recordId`,
          // The order alone, or the contract of a step that names no order: the
          // stamp (`payment_row_stamp`) gives the rest. The person who sold may
          // not be able to open the customer, or a colleague's framework
          // agreement over the order, and a record that names what its writer
          // cannot open is refused (hotcrm#3069).
          crm_account: cel`(has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null && stepRecord.crm_sales_order != "") || (has(stepRecord.crm_contract) && stepRecord.crm_contract != null && stepRecord.crm_contract != "") ? null : stepRecord.crm_account`,
          crm_sales_order: cel`has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null ? stepRecord.crm_sales_order : null`,
          crm_contract: cel`!(has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null && stepRecord.crm_sales_order != "") && has(stepRecord.crm_contract) && stepRecord.crm_contract != null && stepRecord.crm_contract != "" ? stepRecord.crm_contract : null`,
          payment_date: cel`paymentDate`,
          amount: cel`amount`,
          method: cel`method`,
          source: 'manual',
        },
        outputVariable: 'createdPayment',
      },
    },
    {
      // The run pauses on a result naming the payment, as Draft Contract's
      // does. Translated as `screens.result` in the packs.
      id: 'result', type: 'screen', label: 'Payment Recorded',
      config: {
        title: 'Payment Recorded',
        description: 'The payment was recorded against this payment plan step. Its Received and Open figures now count it.',
        fields: [
          { name: 'paymentLink', label: 'Open Payment', type: 'record_link', reference: 'crm_payment', defaultValue: cel`createdPayment.id` },
        ],
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_step', type: 'default' },
    { id: 'e2', source: 'get_step', target: 'check_step', type: 'default' },
    // `get_step` dominates every edge below and binds `stepRecord` on every
    // path (the row or `null`), so `vars.stepRecord` takes no `has()` guard.
    { id: 'e3', source: 'check_step', target: 'refuse_missing', type: 'conditional', condition: P`vars.stepRecord == null`, label: 'Not found' },
    { id: 'e4', source: 'check_step', target: 'get_order', type: 'conditional', label: 'Found, with an order', condition: expression(`vars.stepRecord != null && ${HAS_ORDER}`, 'cel') },
    { id: 'e4b', source: 'check_step', target: 'check_received', type: 'conditional', label: 'Found, no order', condition: expression(`vars.stepRecord != null && !(${HAS_ORDER})`, 'cel') },
    { id: 'e4c', source: 'get_order', target: 'check_order', type: 'default' },
    { id: 'e4d', source: 'check_order', target: 'refuse_cancelled', type: 'conditional', label: 'Cancelled', condition: expression(CANCELLED, 'cel') },
    { id: 'e4e', source: 'check_order', target: 'check_received', type: 'conditional', label: 'Not cancelled', condition: expression(`!(${CANCELLED})`, 'cel') },
    { id: 'e4f', source: 'check_received', target: 'refuse_received', type: 'conditional', label: 'Received in full', condition: expression(RECEIVED, 'cel') },
    { id: 'e4g', source: 'check_received', target: 'payment_form', type: 'conditional', label: 'Open', condition: expression(`!(${RECEIVED})`, 'cel') },
    { id: 'e5', source: 'payment_form', target: 'create_payment', type: 'default' },
    { id: 'e6', source: 'create_payment', target: 'result', type: 'default' },
    { id: 'e7', source: 'result', target: 'end', type: 'default' },
  ],
};
