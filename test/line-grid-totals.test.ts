// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * The total under each line grid adds up the lines' total (hotcrm#3035).
 *
 * Spec 19.1 no longer guesses which column a line grid's total sums: the
 * placing field group names it (`amountField`). 19.0's guess summed the unit
 * price on quote, deal and invoice request lines and the unit cost on budget
 * lines, a figure nobody reads. Each grid names its line total instead, the
 * figure the parent's own amount is built from. The budget's grid is pinned
 * with its form factor in `project-budget-lines-group.test.ts`.
 */

const objects = (stack.objects ?? []) as AnyRec[];
const group = (object: string, key: string): AnyRec => {
  const o = objects.find((x) => x.name === object);
  expect(o, object).toBeDefined();
  const g = ((o!.fieldGroups ?? []) as AnyRec[]).find((x) => x.key === key);
  expect(g, `${object}.${key}`).toBeDefined();
  return g!;
};

describe('a line grid totals its lines (hotcrm#3035)', () => {
  it.each([
    ['crm_quote', 'line_items', 'crm_quote_line_item', 'total_price'],
    ['crm_opportunity', 'line_items', 'crm_opportunity_line_item', 'total_price'],
    ['crm_invoice_request', 'lines', 'crm_invoice_request_line', 'amount'],
    ['crm_invoice', 'lines', 'crm_invoice_line', 'amount'],
  ])('%s: the %s grid adds up %s.%s', (parent, key, child, field) => {
    expect(group(parent, key)).toMatchObject({ relatedList: child, amountField: field });
    const line = objects.find((x) => x.name === child);
    expect((line?.fields as AnyRec | undefined)?.[field], `${child}.${field} exists`).toBeDefined();
  });
});
