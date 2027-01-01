// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression, tmpl } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * Request Invoice — a draft invoice request from one payment plan step
 * (hotcrm#3056, part of #3050, section 「子单 6」).
 *
 * The step's Request Invoice button (`request_invoice`,
 * `../actions/billing_milestone.actions.ts`) runs this flow with the tax rate
 * the person enters in its dialog. It creates a Draft invoice request with the
 * step's order, else its contract (the request's stamp gives the account, and the
 * order's contract), and one line: the item is the order's
 * name and the step's name (the contract's name when the step names no
 * order), quantity 1, unit price the step's Planned Amount, at the rate
 * entered. The button then opens the new request for editing; nothing is
 * submitted.
 *
 * ## Copied, never linked (maintainer, 2026-12-18; hotcrm#2806)
 *
 * The request names no step and keeps no source field: the step's figures
 * are copied once. Changing the step afterwards changes nothing on the
 * request, and the step's page lists no requests. No split by the order's
 * lines either: the order's lines are Copy from Order Lines on the request.
 *
 * ## As the person, nothing elevated (AGENTS.md rule 9)
 *
 * `runAs: 'user'`: the step is read and the request and its line are created
 * with the person's own grants, so the request's own rules judge them as on
 * the request list's New — the permission set, the order-or-contract rule
 * (`invoice_request_order_or_contract`), the account stamp and the
 * account-approval gate (`invoice_request_account_approval`), which refuses a
 * new request for an account Pending or Rejected in approval. None of them is
 * restated here. A refusal at the request's insert fails the run with nothing
 * written.
 *
 * ## The two refusals before any write
 *
 *  - the step is gone, or the person cannot read it (`refuse_missing`);
 *  - the tax rate is not a number from 0 to 100 (`refuse_rate`). Checked
 *    before the request is created, so a bad rate never leaves a request
 *    without its line (the line's own bounds would refuse it only after).
 *
 * ## The item name is text in the organization's language
 *
 * `create_line`'s `item_name` is a template, translated at
 * `flows.billing_milestone_request_invoice.records.create_line.fields.item_name`
 * and picked in the organization's language, as every stored text a flow
 * writes: English and Spanish join the two names with a dash, Chinese and
 * Japanese with a space. The source's name is cut to 170 characters so the item stays within
 * the line's 300 (a step's name is at most 120).
 */

const HAS_ORDER = 'has(vars.stepRecord) && vars.stepRecord != null && has(vars.stepRecord.crm_sales_order)'
  + ' && vars.stepRecord.crm_sales_order != null && vars.stepRecord.crm_sales_order != ""';

export const BillingMilestoneRequestInvoiceFlow: Flow = {
  name: 'billing_milestone_request_invoice',
  label: 'Request Invoice from Payment Plan',
  description: "Create a draft invoice request from a payment plan step: its account, order and contract, and one line for the step's planned amount at the tax rate entered.",
  type: 'autolaunched',
  status: 'active',
  runAs: 'user',
  variables: [
    // The console's flow-action door seeds `recordId`; `taxRate` is the
    // action's param.
    { name: 'recordId', type: 'text', isInput: true, isOutput: false },
    // A caller that sends no rate binds -1, which `judge_rate` refuses.
    { name: 'taxRate', type: 'number', isInput: true, isOutput: false, defaultValue: -1 },
    // `judge_rate`'s verdict: the edges branch on this boolean, never on the
    // number itself.
    { name: 'rateOk', type: 'boolean', isInput: false, isOutput: false, defaultValue: false },
    { name: 'sourceName', type: 'text', isInput: false, isOutput: false, defaultValue: '' },
    // What the button opens: `onSuccess.navigate` reads `result.output.requestId`.
    { name: 'requestId', type: 'text', isInput: false, isOutput: true },
    { name: 'requestNumber', type: 'text', isInput: false, isOutput: true },
  ],
  nodes: [
    // `config: {}`: the step is read below, as the person, rather than
    // flattened into the run as a trigger record.
    { id: 'start', type: 'start', label: 'Start', config: {} },
    {
      id: 'get_step', type: 'get_record', label: 'Get Payment Plan Step',
      config: { objectName: 'crm_billing_milestone', filter: { id: cel`recordId` }, outputVariable: 'stepRecord' },
    },
    { id: 'check_step', type: 'decision', label: 'Step Found?' },
    {
      id: 'refuse_missing', type: 'end', label: 'Step Not Found',
      config: { outcome: 'refused', message: 'This payment plan step no longer exists, or you cannot open it. No invoice was requested.' },
    },
    {
      id: 'judge_rate', type: 'assignment', label: 'Judge the Tax Rate',
      config: { assignments: { rateOk: cel`taxRate != null && double(taxRate) >= 0.0 && double(taxRate) <= 100.0` } },
    },
    { id: 'check_rate', type: 'decision', label: 'Tax Rate Valid?' },
    {
      id: 'refuse_rate', type: 'end', label: 'Tax Rate Not Valid',
      config: { outcome: 'refused', message: 'Enter the tax rate, from 0 to 100. No invoice was requested.' },
    },
    {
      id: 'get_order', type: 'get_record', label: 'Get Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`stepRecord.crm_sales_order` }, outputVariable: 'orderRecord' },
    },
    {
      // A step names an order or a contract (`billing_milestone_source`).
      id: 'get_contract', type: 'get_record', label: 'Get Contract',
      config: { objectName: 'crm_contract', filter: { id: cel`stepRecord.crm_contract` }, outputVariable: 'contractRecord' },
    },
    {
      id: 'name_from_order', type: 'assignment', label: "Item from the Order's Name",
      config: { assignments: { sourceName: cel`orderRecord != null && has(orderRecord.name) && orderRecord.name != null ? string(orderRecord.name) : ""` } },
    },
    {
      id: 'name_from_contract', type: 'assignment', label: "Item from the Contract's Name",
      config: { assignments: { sourceName: cel`contractRecord != null && has(contractRecord.name) && contractRecord.name != null ? string(contractRecord.name) : ""` } },
    },
    {
      // A draft: the person corrects it on the page the button opens, then
      // submits it. The account, the order's contract and the Default Billing
      // Info are filled by the request's own hooks on this insert.
      id: 'create_request', type: 'create_record', label: 'Create Invoice Request',
      config: {
        objectName: 'crm_invoice_request',
        fields: {
          // The order alone, or the contract of a step that names no order: the
          // stamp (`invoice_request_row_stamp`) gives the rest. The person who sold may
          // not be able to open the customer, or a colleague's framework
          // agreement over the order, and a record that names what its writer
          // cannot open is refused (hotcrm#3069).
          crm_account: cel`(has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null && stepRecord.crm_sales_order != "") || (has(stepRecord.crm_contract) && stepRecord.crm_contract != null && stepRecord.crm_contract != "") ? null : stepRecord.crm_account`,
          crm_sales_order: cel`has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null && stepRecord.crm_sales_order != "" ? stepRecord.crm_sales_order : null`,
          crm_contract: cel`!(has(stepRecord.crm_sales_order) && stepRecord.crm_sales_order != null && stepRecord.crm_sales_order != "") && has(stepRecord.crm_contract) && stepRecord.crm_contract != null && stepRecord.crm_contract != "" ? stepRecord.crm_contract : null`,
          status: 'draft',
        },
        outputVariable: 'createdRequest',
      },
    },
    {
      id: 'create_line', type: 'create_record', label: 'Create Invoice Request Line',
      config: {
        objectName: 'crm_invoice_request_line',
        fields: {
          crm_invoice_request: cel`createdRequest.id`,
          item_name: tmpl`{{ sourceName | truncate:170 }} – {{ stepRecord.name }}`,
          quantity: 1,
          unit_price: cel`stepRecord.planned_amount`,
          tax_rate: cel`double(taxRate)`,
        },
      },
    },
    {
      id: 'answer', type: 'assignment', label: 'Name the Request',
      config: {
        assignments: {
          requestId: cel`createdRequest.id`,
          requestNumber: cel`has(createdRequest.request_number) && createdRequest.request_number != null ? string(createdRequest.request_number) : ""`,
        },
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_step', type: 'default' },
    { id: 'e2', source: 'get_step', target: 'check_step', type: 'default' },
    // `get_step` binds `stepRecord` on every path (the row or `null`).
    { id: 'e3', source: 'check_step', target: 'refuse_missing', type: 'conditional', condition: P`vars.stepRecord == null`, label: 'Not found' },
    { id: 'e4', source: 'check_step', target: 'judge_rate', type: 'conditional', condition: P`vars.stepRecord != null`, label: 'Found' },
    { id: 'e4b', source: 'judge_rate', target: 'check_rate', type: 'default' },
    { id: 'e5', source: 'check_rate', target: 'refuse_rate', type: 'conditional', condition: P`vars.rateOk != true`, label: 'Not valid' },
    { id: 'e6', source: 'check_rate', target: 'get_order', type: 'conditional', condition: expression(`vars.rateOk == true && (${HAS_ORDER})`, 'cel'), label: 'Valid, with an order' },
    { id: 'e7', source: 'check_rate', target: 'get_contract', type: 'conditional', condition: expression(`vars.rateOk == true && !(${HAS_ORDER})`, 'cel'), label: 'Valid, no order' },
    { id: 'e8', source: 'get_order', target: 'name_from_order', type: 'default' },
    { id: 'e9', source: 'get_contract', target: 'name_from_contract', type: 'default' },
    { id: 'e10', source: 'name_from_order', target: 'create_request', type: 'default' },
    { id: 'e11', source: 'name_from_contract', target: 'create_request', type: 'default' },
    { id: 'e12', source: 'create_request', target: 'create_line', type: 'default' },
    { id: 'e13', source: 'create_line', target: 'answer', type: 'default' },
    { id: 'e14', source: 'answer', target: 'end', type: 'default' },
  ],
};
