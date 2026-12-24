// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack from './helpers/composed-stack';

/**
 * The numbers where a FALL is good news (#3101).
 *
 * A dashboard colours a change against the previous period by the measure's
 * `polarity`, and a measure that declares none draws a rise in green. So each
 * measure below must say `lower`, or a growing backlog reads as good news.
 */
const LOWER_IS_BETTER: Record<string, string[]> = {
  case_metrics: ['case_count', 'avg_resolution', 'avg_sla_violated', 'past_sla_count', 'past_sla_rate'],
  opportunity_metrics: ['lost_count', 'lost_amount'],
  project_financials: ['labor_cost_sum', 'expense_cost_sum', 'actual_cost_sum', 'budget_used', 'unbilled_sum'],
};

type AnyRec = Record<string, any>;
const datasets: AnyRec[] = (stack as any).datasets ?? [];

describe('measures where lower is better (#3101)', () => {
  for (const [dataset, measures] of Object.entries(LOWER_IS_BETTER)) {
    it.each(measures)(`${dataset}.%s`, (name) => {
      const measure = datasets
        .find((d) => d.name === dataset)
        ?.measures.find((m: AnyRec) => m.name === name);
      expect(measure?.polarity).toBe('lower');
    });
  }
});
