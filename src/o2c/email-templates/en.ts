// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from '../../sales/email-templates/_bundle';

/** English (en-US) — Order to Cash's notification templates (`invoice_request_approval`, `invoice_registered_notice`). */
export const en: EmailTemplatePack = {
  'crm.invoice_request_to_invoice': {
    label: 'Invoice Request To Invoice',
    subject: 'Invoice request {{number}} is To Invoice',
    bodyHtml: '<p>Invoice request {{number}} was approved and is in the To Invoice queue. Issue the invoice in the tax platform, then register it on the request with Register Invoice.</p>',
  },
  'crm.invoice_request_rejected': {
    label: 'Invoice Request Rejected',
    subject: 'Invoice request {{number}} was rejected',
    bodyHtml: '<p>Your invoice request {{number}} was rejected. Read the approver\'s comment on the request, then correct it and submit it again, or cancel it.</p>',
  },
  'crm.invoice_registered': {
    label: 'Invoice Registered',
    subject: 'Invoice {{invoice}} registered for request {{number}}',
    bodyHtml: '<p>Finance registered invoice {{invoice}} against your invoice request {{number}}. The invoice now counts in the order\'s and the contract\'s Invoiced.</p>',
  },
};
