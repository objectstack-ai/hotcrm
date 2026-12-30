// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { fieldGroupsPlaceRelationship, isBodyTableRelationship } from '@objectstack/spec/data';
import stack, { type AnyRec } from './helpers/composed-stack';

/**
 * A project budget's lines sit in a group of the budget (objectstack#35889).
 *
 * After that platform change, a master-detail child is inlined in its
 * parent's form, and drawn in the record page's body, only where a field
 * group of the parent names it. The form factor is the group's too: since spec
 * 19.1 `inlineEdit: 'grid'` sits on the `lines` group, not on the line's link
 * (conversion `field-inline-grid-keys-to-placing-group`, hotcrm#3035). The budget therefore names its lines in a `lines`
 * group between the version (`basic`) and its `totals`, so the New / Edit
 * Budget form keeps its line grid and the record page keeps the lines' table
 * where a planner reads it: under the version, above what it adds up to.
 */

const objects = (stack.objects ?? []) as AnyRec[];
const object = (name: string): AnyRec => {
  const found = objects.find((o) => o.name === name);
  if (!found) throw new Error(`object ${name} is not in the composed stack`);
  return found;
};

describe('crm_project_budget places its lines between the version and the totals', () => {
  const budget = object('crm_project_budget');
  const groups = budget.fieldGroups as AnyRec[];

  it('the lines group sits right after basic and right before totals', () => {
    expect(groups.map((g) => g.key)).toEqual(['basic', 'lines', 'totals']);
    expect(groups[1]).toMatchObject({ key: 'lines', relatedList: 'crm_project_budget_line' });
  });

  it('the link it names is a body table', () => {
    // A group places a table only if the link it names is a body table;
    // a side card would draw nothing there. From 19.0 the group naming it is
    // what makes it one (`placedByGroup`), as the record page reads it.
    const link = (object('crm_project_budget_line').fields as AnyRec).crm_project_budget;
    const placedByGroup = fieldGroupsPlaceRelationship(groups, 'crm_project_budget_line', 'crm_project_budget');
    expect(placedByGroup).toBe(true);
    expect(isBodyTableRelationship(link as never, { placedByGroup })).toBe(true);
  });

  it('the group holds no fields', () => {
    const members = Object.entries(budget.fields as AnyRec)
      .filter(([, f]) => (f as AnyRec).group === 'lines')
      .map(([name]) => name);
    expect(members).toEqual([]);
  });
});

describe('the New / Edit Budget form edits its lines in a grid (hotcrm#3035)', () => {
  const budget = object('crm_project_budget');
  const lines = (budget.fieldGroups as AnyRec[]).find((g) => g.key === 'lines')!;
  const link = (object('crm_project_budget_line').fields as AnyRec).crm_project_budget as AnyRec;

  it('the lines group picks the grid, and its total adds up the lines\' Amount', () => {
    expect(lines).toMatchObject({ relatedList: 'crm_project_budget_line', inlineEdit: 'grid', amountField: 'amount' });
  });

  it('the line link carries none of the three grid keys spec 19.1 removed from a field', () => {
    for (const key of ['inlineEdit', 'inlineColumns', 'inlineAmountField', 'relatedListColumns']) {
      expect(link, key).not.toHaveProperty(key);
    }
  });

  it('the budget record page lists the lines with the columns the link named before 19.1', () => {
    const entry = (budget.relatedLists as unknown[]).find(
      (e) => typeof e === 'object' && (e as AnyRec).list === 'crm_project_budget_line',
    ) as AnyRec | undefined;
    expect(entry?.columns).toEqual(['category', 'description', 'period', 'rate_card', 'hours', 'quantity', 'unit_cost', 'amount']);
  });
});
