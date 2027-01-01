// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { Project } from '../src/psa/objects/project.object';
import { ProjectBudget } from '../src/psa/objects/project_budget.object';

type Rec = Record<string, any>;

/**
 * The figure beside a request is the one its approver should read (hotcrm#3044).
 *
 * The approval inbox shows one figure per request: the first numeric entry of
 * the requested object's `highlightFields` (objectstack#36698). So the order of
 * that list decides what an approver reads before opening the request.
 */
const NUMERIC = ['number', 'currency', 'percent', 'summary'];
const isNumeric = (field: Rec): boolean =>
  NUMERIC.includes(field.type) || (field.type === 'formula' && NUMERIC.includes(field.returnType));
const inboxFigure = (object: Rec): string | undefined =>
  (object.highlightFields as string[]).find((name) => isNumeric(object.fields[name]));

describe('the figure beside a request in the approval inbox', () => {
  it('a budget top-up shows its Total Cost: approving it makes that total the project\'s Approved Budget', () => {
    expect(inboxFigure(ProjectBudget)).toBe('total_cost');
  });

  it('a project shows its Planned Revenue, not the Gross Margin that equals it before any cost', () => {
    expect(inboxFigure(Project)).toBe('planned_revenue');
    expect(Project.highlightFields, 'the margin stays on the hover card').toContain('gross_margin');
  });

  it('a budget version still highlights its number, status and baseline mark', () => {
    expect(ProjectBudget.highlightFields).toEqual(expect.arrayContaining(['version', 'status', 'is_baseline']));
  });
});
