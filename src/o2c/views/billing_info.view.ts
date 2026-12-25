// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Billing Info Views (hotcrm#3052)
 *
 *   • grid — every billing info the reader can see, by invoice title.
 *   • Billing Info to Verify — finance's queue (hotcrm#3060, the parent's
 *     「子单 9」: 待核实开票信息): the enabled billing info finance has not
 *     ticked Verified yet, by invoice title. An invoice request on such details is
 *     marked Not Verified for finance (`billing_check`); ticking Verified
 *     takes the row off this list.
 *
 * Sales and finance mostly work on the account's Billing Info tab, whose
 * columns are the master-detail's `relatedListColumns`. No form is authored:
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
      { field: 'verified', width: 90 },
    ],
    sort: [{ field: 'invoice_title', order: 'asc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    billing_info_to_verify: {
      name: 'billing_info_to_verify',
      type: 'grid',
      label: 'Billing Info to Verify',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_billing_info' },
      columns: ['invoice_title', 'crm_account', 'tax_id', 'billing_address', 'bank_name', 'bank_account', 'default_invoice_type', 'default_invoice_medium', 'verified'],
      filter: [
        { field: 'verified', operator: 'equals', value: false },
        { field: 'disabled', operator: 'equals', value: false },
      ],
      // As All Billing Info. A sort on `crm_account` orders by its stored id (#3103).
      sort: [{ field: 'invoice_title', order: 'asc' }],
    },
  },
});
