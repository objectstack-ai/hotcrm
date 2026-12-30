// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { ALLOWED_WARNING, judgeLintReport } from '../scripts/lib/lint-verdict.mjs';

/** `pnpm lint` lets exactly one reviewed warning through (#3035); everything else still fails. */

type Issue = { severity: string; rule: string; message: string };
const allowed: Issue = { ...ALLOWED_WARNING };
const suggestion: Issue = { severity: 'suggestion', rule: 'rollup/missing-summary', message: 'consider a summary' };
const report = (...issues: Issue[]) => ({
  strict: true,
  failing: issues.filter((i) => i.severity !== 'suggestion').length,
  issues,
});

describe('the lint verdict', () => {
  it('lets the reviewed warning through', () => {
    expect(judgeLintReport(report(allowed, suggestion))).toEqual({ failures: [], allowanceUsed: true, suggestions: 1 });
  });

  it.each<[string, Issue]>([
    ['another rule', { ...allowed, rule: 'naming/namespace-prefix' }],
    ['another permission set', { ...allowed, message: allowed.message.replaceAll('project_member', 'sales_rep') }],
    ['another field', { ...allowed, message: allowed.message.replaceAll('crm_sales_order', 'budget') }],
    ['the same finding as an error', { ...allowed, severity: 'error' }],
    ['a second copy', allowed],
  ])('fails on %s beside it', (_, extra) => {
    expect(judgeLintReport(report(allowed, extra)).failures).toEqual([extra]);
  });

  it('says when the warning is gone', () => {
    expect(judgeLintReport(report(suggestion))).toEqual({ failures: [], allowanceUsed: false, suggestions: 1 });
  });

  it('never reads a broken report as a pass', () => {
    expect(() => judgeLintReport({ error: 'Build failed', conversions: [] })).toThrow('Build failed');
    expect(() => judgeLintReport({})).toThrow('expected');
    expect(() => judgeLintReport({ ...report(allowed), failing: 2 })).toThrow('counts 2');
  });
});
