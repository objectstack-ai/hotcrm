// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { namesAsBuilt, PSA_ON } from './helpers/psa-composition';
import { describe, it, expect } from 'vitest';
import { isTenantCurrencyAmount, percentScaleOf } from '@objectstack/spec/data';
import stack from './helpers/composed-stack';

type AnyRec = Record<string, any>;

/**
 * Which figures read as money and which as a percentage (hotcrm#2569).
 *
 * A total of amounts is money in the tenant currency, the same currency as the
 * amounts it adds up: it declares `currencyConfig: { currencyMode: 'dynamic' }`,
 * which names no code (`docs/developers/number-formats.md`). Before it did, a
 * timesheet's Total Cost read `2,400.00` beside its entry's `¥2,400.00`.
 *
 * The totals are read off the app itself, not listed by hand, so a new total
 * of amounts that forgets the declaration turns this red. "An amount in the
 * tenant currency" is the platform's own predicate, `isTenantCurrencyAmount`,
 * the one `defineStack` admits a `dynamic` roll-up by.
 *
 * A total of totals cannot declare it yet (objectstack#39070): those are the
 * known exceptions below, and they read as bare numbers until the pin carries
 * the change. A dataset measure over a total gets no currency either
 * (objectstack#39069); nothing here can pin that.
 *
 * Budget Used % and Gross Margin % are `percent` formulas in percentage points
 * (maintainer ruling B on hotcrm#2910): the expression keeps `* 100`, and a
 * `max` above 1 is the platform's statement that the value is points, so the
 * API reads 14.5 and the console `14.5%`.
 */

const s = stack as AnyRec;

/** Each object's fields, its own and those its extensions add. */
const fieldsByObject = (() => {
  const map = new Map<string, AnyRec>();
  const add = (name: string, fields: AnyRec | undefined) =>
    map.set(name, { ...(map.get(name) ?? {}), ...(fields ?? {}) });
  for (const o of s.objects ?? []) add(o.name, o.fields);
  for (const e of s.objectExtensions ?? []) add(e.extend, e.fields);
  return map;
})();

const field = (path: string): AnyRec => {
  const [object, name] = path.split('.');
  const def = fieldsByObject.get(object!)?.[name!];
  expect(def, `${path} is declared`).toBeTruthy();
  return def;
};

type Rollup = { path: string; def: AnyRec; child: AnyRec | undefined };

const rollups: Rollup[] = [...fieldsByObject].flatMap(([object, fields]) =>
  Object.entries(fields)
    .filter(([, def]) => def?.type === 'summary')
    .map(([name, def]) => {
      const ops = def.summaryOperations ?? {};
      const child = ops.function !== 'count' && ops.field ? fieldsByObject.get(ops.object)?.[ops.field] : undefined;
      return { path: `${object}.${name}`, def, child };
    }),
);

/** Totals of amounts: every row of the child is in the tenant currency. */
const MONEY = rollups.filter((r) => isTenantCurrencyAmount(r.child));

/** A total of a total of amounts. */
const TOTAL_OF_MONEY = (r: Rollup): boolean =>
  r.child?.type === 'summary' && r.child.currencyConfig?.currencyMode === 'dynamic';

/** Known platform exceptions: totals of totals, refused `dynamic` until objectstack#39070 ships. */
const AWAITING_PLATFORM = namesAsBuilt([
  'crm_expense_request.reported_amount',
  'crm_project.actual_labor_cost',
  'crm_project.approved_budget',
  'crm_project.billable_labor_amount',
]);

describe('a total of amounts reads as money in the tenant currency (hotcrm#2569)', () => {
  it('finds the totals of amounts across the packages', () => {
    const paths = MONEY.map((r) => r.path);
    for (const anchor of namesAsBuilt([
      'crm_timesheet.total_cost',
      'crm_project.actual_expense_cost',
      'crm_billing_milestone.received_amount',
      'crm_expense_report.total_amount',
      'crm_account.invoiced_amount',
      'crm_contract.order_amount',
    ])) expect(paths, anchor).toContain(anchor);
  });

  it.each(MONEY.map((r) => [r.path, r] as const))('%s declares the tenant currency', (_path, r) => {
    expect(r.def.currencyConfig, 'the tenant currency, never a code').toEqual({ currencyMode: 'dynamic' });
  });

  it('a total of totals of amounts is a known platform exception, and declares nothing', () => {
    const totals = rollups.filter(TOTAL_OF_MONEY);
    expect(totals.map((r) => r.path).sort()).toEqual(AWAITING_PLATFORM);
    for (const r of totals) expect(r.def.currencyConfig, r.path).toBeUndefined();
  });

  it('a total of hours, of a percentage or a count of rows stays a number', () => {
    const others = rollups.filter((r) => !MONEY.includes(r) && !TOTAL_OF_MONEY(r));
    if (PSA_ON) expect(others.map((r) => r.path)).toContain('crm_timesheet.total_hours');
    expect(others.map((r) => r.path)).toContain('crm_contract.order_count');
    for (const r of others) expect(r.def.currencyConfig, r.path).toBeUndefined();
  });
});

describe.runIf(PSA_ON)('a project\'s two shares read as percentages, in percentage points (hotcrm#2569)', () => {
  it.each(['crm_project.budget_consumed_percent', 'crm_project.gross_margin_percent'])('%s', (path) => {
    const def = field(path);
    expect(def.returnType).toBe('percent');
    expect(percentScaleOf({ type: 'percent', max: def.max }), 'points, not a fraction').toBe('whole');
    expect(String(def.expression?.source)).toMatch(/\*\s*100\s*\//);
  });

  it('Gross Margin % is a rate, shown without a progress bar', () => {
    expect(field('crm_project.gross_margin_percent').percentDisplay).toBe('plain');
  });
});

describe('the campaign and forecast shares read as percentages, in percentage points (hotcrm#2919)', () => {
  it.each([
    ['crm_campaign.response_rate', 'plain'],
    ['crm_campaign.roi', 'plain'],
    ['crm_forecast.attainment_pct', undefined],
  ] as const)('%s', (path, display) => {
    const def = field(path);
    expect(def.returnType).toBe('percent');
    expect(percentScaleOf({ type: 'percent', max: def.max }), 'points, not a fraction').toBe('whole');
    expect(String(def.expression?.source), 'the expression stays in points').toMatch(/\*\s*100(\.0)?\)?\s*\//);
    expect(def.percentDisplay, 'a rate is plain; attainment is progress and keeps the bar').toBe(display);
  });

  it('every percent formula in the app is in percentage points', () => {
    const percents = [...fieldsByObject].flatMap(([object, fields]) =>
      Object.entries(fields)
        .filter(([, def]) => def?.type === 'formula' && def.returnType === 'percent')
        .map(([name, def]) => [`${object}.${name}`, def] as const),
    );
    expect(percents.map(([p]) => p)).toEqual(expect.arrayContaining(namesAsBuilt([
      'crm_project.budget_consumed_percent',
      'crm_campaign.response_rate',
      'crm_forecast.attainment_pct',
    ])));
    for (const [p, def] of percents) expect(percentScaleOf({ type: 'percent', max: def.max }), p).toBe('whole');
  });
});

describe('a quote\'s approved discount reads in percentage points, as the discounts it is compared with (hotcrm#2920)', () => {
  // `discount_approval_before_presented` compares Approved Discount % with the
  // quote's Discount % and its lines' Discount % number for number, so all
  // three are on one scale. Before `max: 100` an approved 35 drew as
  // `3,500.00%` on the record page beside Discount % `35.00%`.
  it.each(['crm_quote.approved_discount', 'crm_quote.discount', 'crm_quote_line_item.discount'])('%s', (path) => {
    expect(percentScaleOf(field(path)), 'points, not a fraction').toBe('whole');
  });
});
