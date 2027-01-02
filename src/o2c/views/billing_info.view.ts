// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Billing Info Views (hotcrm#3052)
 *
 *   • grid — every billing info the reader can see, by invoice title.
 *
 * Billing Info to Verify (hotcrm#3060) is gone with Verified (hotcrm#3144):
 * the Accounts Receivable accountant confirms the details on each invoice
 * request by approving it.
 *
 * Sales and finance mostly work on the account's Billing Info tab, whose
 * columns are the module's list placement on the account. No form is authored:
 * the form and the record page derive from the object's `fieldGroups`.
 */
export const BillingInfoViews = defineView({
  list: {
    type: 'grid',
    name: 'all_billing_info',
    label: 'All Billing Info',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_billing_info' },
    columns: [
      { field: 'invoice_title', width: 220, link: true, pinned: 'left' },
      { field: 'crm_account', width: 200 },
      { field: 'tax_id', width: 180 },
      { field: 'default_invoice_type', width: 160 },
      { field: 'default_invoice_medium', width: 160 },
      { field: 'is_default', width: 90 },
      { field: 'disabled', width: 90 },
    ],
    sort: [{ field: 'invoice_title', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
