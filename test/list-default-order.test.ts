// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * The order the lists open in (#3103; #3113 added Billing Info to Verify, which
 * went with Verified in #3144; the six Project Delivery lists left with that
 * module, hotcrm#3214).
 *
 * They used to sort by a lookup, which the platform orders by the stored id:
 * the rows looked shuffled and the sort chip read "by ID". Each now sorts by
 * its own columns. The lists that hold several rows of one parent group by
 * that parent, whose heading the console orders by name; the lists that hold
 * one row per parent stay flat.
 */
const parentGroup = (field: string) => ({ fields: [{ field, order: 'asc', collapsed: false }] });

const ORDER: Record<string, { sort: AnyRec[]; grouping?: AnyRec }> = {
  // One person per account: flat, by the person's name.
  primary_contacts: { sort: [{ field: 'full_name', order: 'asc' }] },
};

const listNamed = (name: string): AnyRec => {
  const lists = ((stack.views ?? []) as AnyRec[]).flatMap((v) => [v.list, ...Object.values(v.listViews ?? {})] as AnyRec[]);
  const found = lists.find((l) => l?.name === name);
  if (!found) throw new Error(`list ${name} is not in the composed stack`);
  return found;
};

describe('the lists open in an order a person can read (#3103, #3113)', () => {
  it.each(Object.entries(ORDER))('%s', (name, { sort, grouping }) => {
    const list = listNamed(name);
    expect(list.sort).toEqual(sort);
    expect(list.grouping).toEqual(grouping);
  });
});

/**
 * A deal's, a quote's and an order's lines read 1, 2, 3 (#3130). The related
 * list on the parent's page takes its row order from the child object's DEFAULT
 * list view, so the sort has to sit on that view, not on a named one.
 */
describe('the lines of a deal, a quote and an order stand in line-number order (#3130)', () => {
  it.each(['crm_opportunity_line_item', 'crm_quote_line_item', 'crm_sales_order_line'])('%s', (object) => {
    const defaults = ((stack.views ?? []) as AnyRec[]).map((v) => v.list as AnyRec | undefined).filter((l) => l?.data?.object === object);
    expect(defaults.map((l) => l!.sort)).toEqual([[{ field: 'line_number', order: 'asc' }]]);
  });
});
