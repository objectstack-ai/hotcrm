// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import { OpportunityViews } from '../src/sales/views/opportunity.view';
import { Opportunity } from '../src/sales/objects/opportunity.object';

/**
 * The close reason is asked for where the close happens (#2238, #2194 T1-U02).
 *
 * `win_reason` / `loss_reason` carry a `requiredWhen` on their closed stage.
 * While the Edit form kept them on its last tab ("Win / Loss", collapsed),
 * picking Closed Won and pressing Update failed once ("Please check the
 * highlighted fields: Win Reason") and jumped to that tab — every win cost one
 * failed save. The form now offers each reason in the Overview section, in the
 * cell beside Stage, shown only on its own closed stage; the object files both
 * in `sales_process`, the group that holds `stage`, so the derived Details tab
 * agrees.
 *
 * This suite pins: the placement, the visibility on every stage value (and on
 * a record with no stage at all — an unevaluable `visibleWhen` fails OPEN, see
 * `test/view-predicate-dialect.test.ts`), that the `requiredWhen` gates are
 * unchanged, and that the Win / Loss section keeps `loss_details`.
 */

type AnyRec = Record<string, any>;

const sourceOf = (pred: unknown): string =>
  typeof pred === 'string' ? pred : (pred as AnyRec).source;

const evaluate = (pred: unknown, record: AnyRec) =>
  ExpressionEngine.evaluate({ dialect: 'cel', source: sourceOf(pred) }, { record });

const STAGES = ((Opportunity.fields as AnyRec).stage.options as AnyRec[]).map((o) => o.value);

const REASONS = [
  { field: 'win_reason', stage: 'closed_won' },
  { field: 'loss_reason', stage: 'closed_lost' },
] as const;

/**
 * On 19 the New and Edit dialogs load no internal form (#2820,
 * objectstack#36425): they stack the field groups, so the reasons sit in the
 * Sales Process section with Stage, and follow the fields' own `visibleWhen`.
 * The cell-beside-Stage placement the old form gave them has no field-group
 * home short of re-ordering the group, which the record page reads too.
 */
describe('opportunity dialogs — the close reason shows where the close happens (#2238)', () => {
  const fields = Opportunity.fields as AnyRec;

  it('declares no internal form', () => {
    expect((OpportunityViews as AnyRec).form, 'an internal opportunity form steers nothing on 19').toBeUndefined();
  });

  it.each(REASONS)('shows $field on its own closed stage only, absent a status-change request', ({ field, stage }) => {
    const pred = fields[field].visibleWhen;
    expect(pred, `${field} has no visibleWhen`).toBeDefined();
    expect(STAGES).toContain(stage);
    for (const value of STAGES) {
      const r = evaluate(pred, { stage: value });
      expect(r.ok, `${field} @ ${value}`).toBe(true);
      expect((r as AnyRec).value, `${field} @ ${value}`).toBe(value === stage);
    }
    // A new record has no stage key yet: the predicate must still answer, hidden.
    const blank = evaluate(pred, {});
    expect(blank.ok).toBe(true);
    expect((blank as AnyRec).value).toBe(false);
  });

  it('keeps Loss/Win Details in the Classification group', () => {
    expect(fields.loss_details.group).toBe('classification');
  });
});

describe('opportunity object — the reasons are filed with Stage (#2238)', () => {
  const fields = Opportunity.fields as AnyRec;

  it.each(REASONS)('$field is in the sales_process group, beside stage', ({ field }) => {
    expect(fields.stage.group).toBe('sales_process');
    expect(fields[field].group).toBe('sales_process');
  });

  it.each(REASONS)('$field keeps its requiredWhen on $stage unchanged', ({ field, stage }) => {
    expect(sourceOf(fields[field].requiredWhen)).toBe(
      `has(record.stage) && record.stage == "${stage}"`,
    );
  });
});
