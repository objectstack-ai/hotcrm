// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { seedDataFor } from '../objectstack.composition';

type Rec = Record<string, any>;

/**
 * The sample expense standards (hotcrm#3037, decision card hotcrm#3036 D1 a):
 * each language story ships the same six, one of them a rule in words with no
 * limit and one retired, and every row says it is a sample in the two fields
 * the expense skills read and quote, its name and its details.
 *
 * That the twin keeps the amounts, that a boot in either language seeds the
 * story whole and that a restart adds no row are pinned for every dataset in
 * `test/seed-locale-twins.test.ts` and `test/seed-restart-idempotence.test.ts`.
 */
describe.each([
  { locale: 'en', name: /^Sample: /, notPolicy: /^A sample.*not company policy/ },
  { locale: 'zh-CN', name: /^示例：/, notPolicy: /示例，不是公司制度/ },
])('the $locale sample expense standards', ({ locale, name, notPolicy }) => {
  const families = (seedDataFor('default').expense as Rec[]).filter((f) => f.locale.includes(locale));
  const rows = families.flatMap((f) => f.records as Rec[]);

  it('are six rows of the one expense family, five of them active', () => {
    expect(families.map((f) => f.object)).toEqual(['crm_expense_standard']);
    expect(rows).toHaveLength(6);
    expect(rows.filter((r) => r.is_active)).toHaveLength(5);
  });

  it('include one rule in words with no limit; every limit says what it is counted per', () => {
    expect(rows.filter((r) => r.limit_amount === undefined).map((r) => [r.category, r.limit_per])).toEqual([['travel', undefined]]);
    expect(rows.filter((r) => r.limit_amount !== undefined && !r.limit_per)).toEqual([]);
  });

  it('each say they are a sample, not company policy', () => {
    for (const row of rows) {
      expect(row.name).toMatch(name);
      expect(row.details, row.name).toMatch(notPolicy);
    }
  });
});
