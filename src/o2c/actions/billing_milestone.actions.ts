// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Record Payment on a payment plan step (hotcrm#2947 ruling 5A).
 *
 * Opens `billing_milestone_record_payment`
 * (`../flows/billing-milestone-record-payment.flow.ts`): a payment form with
 * the step, its order and its contract filled in. Drawn only for a person who
 * may create payments (`current_user.can("crm_payment", "create")`): finance
 * (`ar_accountant`) and administrators today, never sales, who do not record
 * payments. That is display, not the gate: the flow runs as the person, so
 * the insert is judged by their permission set like any other New. No
 * permission changes with it, and the payment names no invoice: invoices and
 * payments stay unlinked (hotcrm#2803, hotcrm#2806). Request Invoice below
 * copies the step into an invoice request and links nothing either.
 */
export const RecordPaymentAction: Action = {
  name: 'record_payment',
  label: 'Record Payment',
  objectName: 'crm_billing_milestone',
  icon: 'banknote',
  type: 'flow',
  target: 'billing_milestone_record_payment',
  locations: ['record_page'],
  variant: 'primary',
  visible: P`current_user.can("crm_payment", "create")`,
  refreshAfter: true,
};

/**
 * Request Invoice on a payment plan step (hotcrm#3056, part of #3050).
 *
 * Runs `billing_milestone_request_invoice`
 * (`../flows/billing-milestone-request-invoice.flow.ts`) with the tax rate
 * entered in its dialog: a Draft invoice request with the step's account,
 * order and contract and one line — the order's name and the step's name,
 * the step's Planned Amount — then opens the request's edit form. The rate is
 * asked here because a line carries one (the line's Tax Rate is required);
 * each line's rate can be changed on the request, as after Copy from Order
 * Lines. Copied, never linked: the request names no step (maintainer
 * 2026-12-18, hotcrm#2806).
 *
 * Drawn for a person who may create invoice requests
 * (`current_user.can("crm_invoice_request", "create")`): sales reps and
 * managers, and administrators. That is display, not the gate: the flow runs
 * as the person, so the request is judged by their permission set and by the
 * request's own rules (order or contract, account approval) like any New.
 *
 * Not pinned: Record Payment stays the step's one header button
 * (`test/record-primary-action.test.ts`); this one is in the ⋯ menu.
 *
 * `onSuccess` reads the run's `requestId` output. The path names the Sales
 * app, where sales open their invoice requests; there is no app-relative
 * navigate (see `clone_opportunity`, `src/sales/actions/opportunity.actions.ts`).
 * A refused run (the step gone, a bad rate) hands off and does not navigate.
 */
export const RequestInvoiceAction: Action = {
  name: 'request_invoice',
  label: 'Request Invoice',
  objectName: 'crm_billing_milestone',
  icon: 'file-text',
  type: 'flow',
  target: 'billing_milestone_request_invoice',
  description: "Create a draft invoice request for this step's planned amount, with its account, order and contract, at the tax rate you enter.",
  submitText: 'Request Invoice',
  params: [
    // The dialog's own number, as on Copy from Order Lines
    // (`invoice_request.actions.ts`), never a field borrowed from
    // `crm_invoice_request_line` (hotcrm#3136). The line's Tax Rate is a
    // percent field, which the dialog took as a fraction (13 sent as 0.13),
    // and an app that does not load the line, the Sales app, could not draw
    // a borrowed field at all. The person types 13 for 13%; the flow's
    // `judge_rate` holds it to 0 to 100.
    { name: 'taxRate', label: 'Tax Rate / Levy Rate', type: 'number', required: true, helpText: 'The VAT rate of the invoice line, for example 13, 9, 6 or 3. You can change it on the request.' },
  ],
  locations: ['record_page'],
  visible: P`current_user.can("crm_invoice_request", "create")`,
  successMessage: 'Invoice request {{ result.output.requestNumber }} created as a draft. Check it and submit it.',
  onSuccess: { navigate: '/apps/app.objectstack.hotcrm/crm_invoice_request/record/${result.output.requestId}/edit' },
};
