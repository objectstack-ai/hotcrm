// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { ProjectBudget } from '../src/psa/objects/project_budget.object';

type Rec = Record<string, any>;

/**
 * The amount an approver decides on is the one beside the request (hotcrm#3044).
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

  it('a budget version still highlights its number, status and baseline mark', () => {
    expect(ProjectBudget.highlightFields).toEqual(expect.arrayContaining(['version', 'status', 'is_baseline']));
  });
});
