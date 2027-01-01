// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Opportunity line view (#3130). Not in the navigation: a line is read on its
 * deal. A related list takes its row order from the child's default view, so
 * this sort is what makes a deal's lines read 1, 2, 3; with no view the rows
 * came back by their random id. The related list takes nothing else from here:
 * its columns are the parent's (`tableColumns` / `relatedLists`).
 *
 * The columns are the ones the object's own page derived while it had no view
 * (the title, then `highlightFields`), so that page shows what it showed.
 */
export const OpportunityLineItemViews = defineView({
  list: {
    type: 'grid',
    name: 'all_opportunity_line_items',
    label: 'All Opportunity Line Items',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_opportunity_line_item' },
    columns: [
      'product_title',
      'crm_product',
      'quantity',
      'unit_price',
      'total_price',
    ],
    sort: [{ field: 'line_number', order: 'asc' }],
    pagination: { pageSize: 50 },
  },
});
