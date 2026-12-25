// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Quote line view (#3130): the lines of a quote read in line-number order.
 * Not in the navigation; the reasoning, and why these columns, is on
 * `opportunity_line_item.view.ts`.
 */
export const QuoteLineItemViews = defineView({
  list: {
    type: 'grid',
    name: 'all_quote_line_items',
    label: 'All Quote Line Items',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_quote_line_item' },
    columns: [
      'product_title',
      'total_price',
      'quantity',
      'unit_price',
      'discount',
    ],
    sort: [{ field: 'line_number', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
