// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';
import { sellerNotOwningCompanyView } from '../../sales/views/_seller-not-owning-company';

/**
 * Quote Views
 *
 *   • grid     — quote register with totals
 *   • kanban   — quote workflow grouped by status
 *   • calendar — quote-date calendar
 *   • grid     — quotes whose seller is not their owning company
 */
export const QuoteViews = defineView({
  list: {
    type: 'grid',
    name: 'all_quotes',
    label: 'All Quotes',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_quote' },
    // Eight columns sized to fit a 1440 px screen with the sidebar open
    // (#2292): eleven ran 1580 px wide and cut the discount at the edge.
    // `quote_date` still orders the list and opens the calendar; it, the
    // subtotal and the tax are on the record page, and the total carries them.
    columns: [
      { field: 'quote_number', width: 120, link: true, pinned: 'left' },
      { field: 'crm_account', width: 200 },
      { field: 'crm_opportunity', width: 190 },
      { field: 'status', width: 100, sortable: true },
      { field: 'expiration_date', width: 110, sortable: true },
      { field: 'discount', width: 100, align: 'right' },
      { field: 'total_price', width: 130, align: 'right', summary: 'sum' },
      { field: 'owner_id', width: 120 },
    ],
    sort: [{ field: 'quote_date', order: 'desc' }],
    pagination: { pageSize: 25 },
    selection: { type: 'multiple' },
    appearance: {
      allowedVisualizations: ['grid', 'kanban', 'calendar'],
    },
    // Binds the 'calendar' entry above: the same span the dedicated
    // `quote_calendar` view shows. `quote_date` and `expiration_date` are both
    // required + notNull on crm_quote, so every quote lands on a real window.
    calendar: {
      startDateField: 'quote_date',
      endDateField: 'expiration_date',
      titleField: 'quote_number',
      colorField: 'status',
    },
  },

  listViews: {
    /** Quote workflow board */
    quote_pipeline: {
      name: 'quote_pipeline',
      type: 'kanban',
      label: 'Quote Pipeline',
      data: { provider: 'object', object: 'crm_quote' },
      columns: ['quote_number', 'crm_account', 'total_price', 'expiration_date'],
      kanban: {
        groupByField: 'status',
        summarizeField: 'total_price',
        columns: ['quote_number', 'crm_account', 'total_price', 'expiration_date'],
      },
    },

    /** Quote-date calendar */
    quote_calendar: {
      name: 'quote_calendar',
      type: 'calendar',
      label: 'Quote Calendar',
      data: { provider: 'object', object: 'crm_quote' },
      columns: ['quote_number', 'crm_account', 'total_price'],
      calendar: {
        startDateField: 'quote_date',
        endDateField: 'expiration_date',
        titleField: 'quote_number',
        colorField: 'status',
      },
    },

    /** Documents to check in a group of companies (hotcrm#3068) */
    seller_not_owning_company: sellerNotOwningCompanyView('crm_quote', { number: 'quote_number', amount: 'total_price' }),
  },
});
