// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** English (en-US) — Order to Cash's notification templates (`invoice_request_approval`, `invoice_registered_notice`, `invoice_reversal_approval`, `invoice_reversal_registered_notice`). */
export const en: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: 'Invoice Request To Invoice',
    subject: 'Invoice request {{number}} is To Invoice',
    bodyHtml: '<p>Invoice request {{number}} was approved and is in the To Invoice queue. Issue the invoice in the tax platform, then register it on the request with Register Invoice.</p>',
  },
  'crm.invoice_request_rejected': {
    label: 'Invoice Request Rejected',
    subject: 'Invoice request {{number}} was rejected',
    bodyHtml: '<p>Your invoice request {{number}} was rejected. The approver\'s comment: {{comment}}</p><p>Correct the request and submit it again, or cancel it.</p>',
  },
  'crm.invoice_registered': {
    label: 'Invoice Registered',
    subject: 'Invoice {{invoice}} registered for request {{number}}',
    bodyHtml: '<p>Finance registered invoice {{invoice}} against your invoice request {{number}}. The invoice now counts in the order\'s and the contract\'s Invoiced.</p>',
  },
  'crm.invoice_reversal_approved': {
    label: 'Red Reversal Approved',
    subject: 'Red reversal {{number}} of invoice {{invoice}} approved',
    bodyHtml: '<p>Red reversal request {{number}} of invoice {{invoice}} was approved, for {{amount | number:2}}. Start the reversal in the tax platform, then register the red invoice on the invoice with Register Red Reversal. It is in Reversals to Register until you do.</p>',
  },
  'crm.invoice_reversal_rejected': {
    label: 'Red Reversal Rejected',
    subject: 'Red reversal {{number}} of invoice {{invoice}} was rejected',
    bodyHtml: '<p>Your red reversal request {{number}} of invoice {{invoice}} was rejected. The approver\'s comment: {{comment}}</p><p>The invoice is Issued again; make a new request on it if it still needs reversing.</p>',
  },
  'crm.invoice_reversal_registered': {
    label: 'Red Reversal Registered',
    subject: 'Invoice {{invoice}} red-reversed by {{red_invoice}}',
    bodyHtml: '<p>Finance registered red invoice {{red_invoice}} for your red reversal request {{number}}. Invoice {{invoice}} is Red Reversed and no longer counts as invoiced.</p>',
  },
  'crm.sales_order_cancelled': {
    label: 'Order Cancelled',
    subject: 'Order {{order}} of {{customer}} was cancelled',
    bodyHtml: '<p>{{canceller}} cancelled order {{order}} of {{customer}}.</p><p>Reason: {{reason}}</p><p>Received on it: {{received | number:2}}. Invoice requests still open: {{requests}}.</p>',
  },
  'crm.contract_plan_adjust': {
    label: 'Adjust the Contract Payment Plan',
    subject: 'Adjust the payment plan of {{contract}}',
    bodyHtml: '<p>The value of contract {{contract}} is now {{value | number:2}}. Its payment plan was not changed, because it has several steps, money received, a billing-run step, or a value of 0. Adjust the plan by hand so it matches the new value.</p>',
  },
};
