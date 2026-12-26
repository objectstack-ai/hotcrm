// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Order line view (#3130): the lines of an order read in line-number order.
 * Not in the navigation; the reasoning, and why these columns, is on
 * `src/revenue/views/opportunity_line_item.view.ts`.
 */
export const SalesOrderLineViews = defineView({
  list: {
    type: 'grid',
    name: 'all_sales_order_lines',
    label: 'All Order Lines',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_sales_order_line' },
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
