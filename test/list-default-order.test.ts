// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack, { type AnyRec } from './helpers/composed-stack';
import { PSA_ON } from './helpers/psa-composition';

/**
 * The order seven lists open in (#3103; #3113 added Billing Info to Verify, which
 * went with Verified in #3144).
 *
 * They used to sort by a lookup, which the platform orders by the stored id:
 * the rows looked shuffled and the sort chip read "by ID". Each now sorts by
 * its own columns. The lists that hold several rows of one parent group by
 * that parent, whose heading the console orders by name; the lists that hold
 * one row per parent stay flat.
 */
const parentGroup = (field: string) => ({ fields: [{ field, order: 'asc', collapsed: false }] });

const AUTHORED: Record<string, { sort: AnyRec[]; grouping?: AnyRec }> = {
  // A project's versions side by side, the latest first.
  all_project_budgets: { grouping: parentGroup('crm_project'), sort: [{ field: 'version', order: 'desc' }] },
  // One version per project: flat, by the budget's name.
  baseline_budgets: { sort: [{ field: 'name', order: 'asc' }] },
  open_budgets: { sort: [{ field: 'name', order: 'asc' }] },
  // What a version plans to spend, month by month.
  all_project_budget_lines: {
    grouping: parentGroup('crm_project_budget'),
    sort: [{ field: 'period', order: 'asc' }, { field: 'description', order: 'asc' }],
  },
  // What each project has to do, in schedule order.
  all_project_tasks: { grouping: parentGroup('crm_project'), sort: [{ field: 'planned_start', order: 'asc' }] },
  // Who is on each project, by name.
  all_project_members: { grouping: parentGroup('crm_project'), sort: [{ field: 'person_name', order: 'asc' }] },
  // One person per account: flat, by the person's name.
  primary_contacts: { sort: [{ field: 'full_name', order: 'asc' }] },
};

/** Project Delivery's six lists, served only by a build carrying it (hotcrm#3214). */
const PSA_LISTS = ['all_project_budgets', 'baseline_budgets', 'open_budgets', 'all_project_budget_lines', 'all_project_tasks', 'all_project_members'];
const ORDER = Object.fromEntries(Object.entries(AUTHORED).filter(([name]) => PSA_ON || !PSA_LISTS.includes(name)));

const listNamed = (name: string): AnyRec => {
  const lists = ((stack.views ?? []) as AnyRec[]).flatMap((v) => [v.list, ...Object.values(v.listViews ?? {})] as AnyRec[]);
  const found = lists.find((l) => l?.name === name);
  if (!found) throw new Error(`list ${name} is not in the composed stack`);
  return found;
};

describe('seven lists open in an order a person can read (#3103, #3113)', () => {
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
