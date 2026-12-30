// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Red Reversal Request views (hotcrm#3059):
 *
 *   • All Red Reversal Requests — every request the reader can see, newest
 *     first. Each invoice's own requests are its page's Red Reversal Requests
 *     tab (columns: the invoice's `relatedLists` entry).
 *   • Reversals to Register — finance's queue (hotcrm#3075): the Approved
 *     requests, whose red invoice finance has still to register with
 *     Register Red Reversal on the invoice; registering one takes it off.
 *     Oldest approval first: the request has no approval stamp of its own,
 *     and nobody edits a request once it is made (the permission sets grant
 *     create and read; an administrator aside), so an Approved request's last
 *     change (`updated_at`) is the approval that made it Approved.
 *   • My Red Reversal Requests — the ones the reader requested (hotcrm#3142),
 *     as My Invoice Requests lists the reader's invoice requests; under My
 *     Work in the Sales app.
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

  listViews: {
    my_invoice_reversals: {
      name: 'my_invoice_reversals',
      type: 'grid',
      label: 'My Red Reversal Requests',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_invoice_reversal' },
      columns: ['reversal_number', 'crm_invoice', 'crm_account', 'amount', 'reason', 'status', 'submitted_at'],
      filter: [
        { field: 'requested_by', operator: 'equals', value: '{current_user_id}' },
      ],
      sort: [{ field: 'reversal_number', order: 'desc' }],
    },

    reversals_to_register: {
      name: 'reversals_to_register',
      type: 'grid',
      label: 'Reversals to Register',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_invoice_reversal' },
      columns: ['reversal_number', 'crm_invoice', 'crm_account', 'amount', 'reason', 'requested_by', 'submitted_at', 'updated_at'],
      filter: [
        { field: 'status', operator: 'equals', value: 'approved' },
      ],
      sort: [{ field: 'updated_at', order: 'asc' }],
    },
  },
});
