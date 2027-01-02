// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';
import { sellerNotOwningCompanyView } from '../../sales/views/_seller-not-owning-company';

/**
 * Invoice Request views (hotcrm#3054):
 *
 *   • All Invoice Requests — every request the reader can see, newest first.
 *   • My Invoice Requests — the ones the reader requested.
 *   • Awaiting My Approval — In Approval with the reader as Approver. The
 *     approval stamps the Approver with the manager before their step
 *     (hotcrm#3057, two levels since hotcrm#3144); while Accounts Receivable
 *     decides the Approver is empty and finance works from its Inbox.
 *     It shows each request's Available to Request and Quota Check, and a row
 *     that is Over Available is red (hotcrm#3055): the approver decides.
 *   • To Invoice — finance's queue: To Invoice and Partly Invoiced, oldest
 *     submission first.
 *   • Seller Is Not the Owning Company — the requests to check in a group of
 *     companies, before an invoice is issued from them (hotcrm#3068).
 *
 * Both queues, and All Invoice Requests, show the Billing Details Reminder
 * (hotcrm#3144): empty when there is nothing to check. It replaces the Billing
 * Check, and its row colour, of hotcrm#3054.
 *
 * The lines are the request page's Lines tab, whose columns are the
 * request's `relatedLists` entry for them. No form is authored: the form and the
 * record page derive from the object's `fieldGroups`.
 */
export const InvoiceRequestViews = defineView({
  list: {
    type: 'grid',
    name: 'all_invoice_requests',
    label: 'All Invoice Requests',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_invoice_request' },
    columns: [
      { field: 'request_number', width: 130, link: true, pinned: 'left' },
      { field: 'crm_account', width: 200 },
      { field: 'crm_sales_order', width: 180 },
      { field: 'crm_contract', width: 150 },
      { field: 'total_amount', width: 140, align: 'right' },
      { field: 'total_tax', width: 120, align: 'right' },
      { field: 'status', width: 130 },
      { field: 'billing_reminder', width: 220 },
      { field: 'requested_by', width: 150 },
    ],
    sort: [{ field: 'request_number', order: 'desc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_invoice_requests: {
      name: 'my_invoice_requests',
      type: 'grid',
      label: 'My Invoice Requests',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_invoice_request' },
      columns: ['request_number', 'crm_account', 'crm_sales_order', 'crm_contract', 'total_amount', 'status', 'submitted_at'],
      filter: [
        { field: 'requested_by', operator: 'equals', value: '{current_user_id}' },
      ],
      sort: [{ field: 'request_number', order: 'desc' }],
    },

    invoice_requests_to_approve: {
      name: 'invoice_requests_to_approve',
      type: 'grid',
      label: 'Awaiting My Approval',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_invoice_request' },
      columns: ['request_number', 'crm_account', 'crm_sales_order', 'crm_contract', 'total_amount', 'available_to_request', 'quota_check', 'billing_reminder', 'requested_by', 'submitted_at'],
      filter: [
        { field: 'approver', operator: 'equals', value: '{current_user_id}' },
        { field: 'status', operator: 'equals', value: 'in_approval' },
      ],
      rowColor: { field: 'quota_check', colors: { over: 'red' } },
      sort: [{ field: 'submitted_at', order: 'asc' }],
      // The approval centre can hold a decision this list does not, so the text never says all is decided.
      emptyState: {
        title: 'Nothing waiting for your approval here',
        message: 'Some approvals appear only under Approvals on the home page. Look there too.',
      },
    },

    invoice_requests_to_invoice: {
      name: 'invoice_requests_to_invoice',
      type: 'grid',
      label: 'To Invoice',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_invoice_request' },
      columns: ['request_number', 'crm_account', 'crm_sales_order', 'crm_contract', 'total_amount', 'total_tax', 'invoice_type', 'invoice_medium', 'billing_reminder', 'status', 'submitted_at'],
      filter: [
        { field: 'status', operator: 'in', value: ['to_invoice', 'partly_invoiced'] },
      ],
      sort: [{ field: 'submitted_at', order: 'asc' }],
    },

    /** Documents to check in a group of companies (hotcrm#3068) */
    seller_not_owning_company: sellerNotOwningCompanyView('crm_invoice_request', { number: 'request_number', amount: 'total_amount' }),
  },
});
