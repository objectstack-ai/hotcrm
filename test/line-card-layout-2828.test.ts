// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';

import { SalesOrderLine } from '../src/sales/objects/sales_order_line.object';
import { QuoteLineItem } from '../src/revenue/objects/quote_line_item.object';
import { listColumns } from './helpers/list-columns';

/**
 * What a line's phone card says (hotcrm#2828).
 *
 * Since 19.0.0-next.3 a phone card follows its object's `highlightFields`
 * (objectstack#37891): the bottom-right amount is the first entry that draws as
 * money (a currency field, or a formula or summary returning currency —
 * objectstack#37890), and the subtitle is the entries after it, at most three,
 * each number drawn under its field label. Measured at 390 px on SO-0002's
 * "Admin Training Workshop" line (2 × 6,000 less 10%): amount 10,800.00,
 * subtitle "Quantity 2 · Sales Price 6,000.00 · Discount % 10.00%".
 *
 * The business fact pinned here: a line's card leads with what the line costs,
 * then the quantity, price and discount that make it up. Before this card the
 * amount slot took the sales price, because `unit_price` came first.
 *
 * The wide table is the parent's columns for the list (`relatedListColumns` on
 * the parent lookup before spec 19.1), which the card
 * order does not touch; it is pinned unchanged.
 */

type AnyRec = Record<string, any>;

const MONEY = (def: AnyRec | undefined): boolean =>
  def?.type === 'currency' ||
  ((def?.type === 'formula' || def?.type === 'summary') && def?.returnType === 'currency');

const cases: Array<{ name: string; obj: AnyRec; parent: string; table: string[] }> = [
  {
    name: 'crm_sales_order_line',
    obj: SalesOrderLine as AnyRec,
    parent: 'crm_sales_order',
    table: ['line_number', 'product_title', 'quantity', 'unit_price', 'discount', 'total_price'],
  },
  {
    // Same layout for consistency, as the card asks.
    name: 'crm_quote_line_item',
    obj: QuoteLineItem as AnyRec,
    parent: 'crm_quote',
    table: ['crm_product', 'quantity', 'unit_price', 'discount', 'total_price'],
  },
];

describe.each(cases)('$name phone card (hotcrm#2828)', ({ name, obj, parent, table }) => {
  const highlight: string[] = obj.highlightFields ?? [];
  const amountIdx = highlight.findIndex((f) => MONEY(obj.fields?.[f]));

  it('the card amount is the line total', () => {
    expect(amountIdx, 'no highlighted field draws as money').toBeGreaterThanOrEqual(0);
    expect(highlight[amountIdx]).toBe('total_price');
  });

  it('the subtitle is quantity, sales price and discount, in that order', () => {
    const subtitle = highlight.filter((_, i) => i !== amountIdx).slice(0, 3);
    expect(subtitle).toEqual(['quantity', 'unit_price', 'discount']);
  });

  it('the wide table keeps its columns', () => {
    expect(listColumns(parent, name, parent)).toEqual(table);
  });
});
