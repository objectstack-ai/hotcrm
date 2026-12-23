// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Red Reversal Request views (hotcrm#3059):
 *
 *   • All Red Reversal Requests — every request the reader can see, newest
 *     first. Each invoice's own requests are its page's Red Reversal Requests
 *     tab (the master-detail's `relatedListColumns`).
 *
 * The approvers decide from their Inbox, as for an invoice request. No form
 * is authored: a request is made with Request Red Reversal on the invoice,
 * and its record page derives from the object's `fieldGroups`.
 */
export const InvoiceReversalViews = defineView({
  list: {
    type: 'grid',
    name: 'all_invoice_reversals',
    label: 'All Red Reversal Requests',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_invoice_reversal' },
    columns: [
      { field: 'reversal_number', width: 130, link: true, pinned: 'left' },
      { field: 'crm_invoice', width: 160 },
      { field: 'crm_account', width: 200 },
      { field: 'amount', width: 140, align: 'right' },
      { field: 'reason', width: 150 },
      { field: 'status', width: 130 },
      { field: 'requested_by', width: 150 },
      { field: 'submitted_at', width: 170 },
    ],
    sort: [{ field: 'reversal_number', order: 'desc' }],
    pagination: { pageSize: 50 },
  },
});
