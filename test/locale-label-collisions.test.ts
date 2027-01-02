// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { type AnyRec, localePacks, packFor } from './helpers/composed-stack';
import { Forecast } from '../src/sales/objects/forecast.object';

/**
 * Two things a user reads side by side carry two labels, in every locale
 * (#2060 item 13, findings C-16 and the forecast fold).
 *
 * The Activity group and its Events item were the first pair (zh-CN read
 * 活动 › 活动); both left the Sales menu in #3260, and their checks with them.
 *
 * - **The two period fields of the New Forecast form.** en, es-ES and ja-JP gave
 *   `period` (the Month / Quarter picklist) and `period_label` (the free-text
 *   name) one label, so the form showed "Period" twice, while the field itself
 *   declares "Period Label".
 *
 * Only these pairs are asserted. ⛔ This is not a rule that no two labels may
 * collide anywhere: that would be a lint, and lint is the platform's.
 */

type Locale = string;
const LOCALES: Locale[] = localePacks.map(([locale]) => locale);
const pack = (locale: Locale): AnyRec => packFor(locale) ?? {};

const forecastLabel = (locale: Locale, field: 'period' | 'period_label'): string =>
  pack(locale).objects?.crm_forecast?.fields?.[field]?.label ?? (Forecast as AnyRec).fields[field].label;

describe('locale label collisions (#2060 item 13)', () => {
  it('reads the four shipped packs', () => {
    expect(LOCALES).toEqual(expect.arrayContaining(['en', 'zh-CN', 'ja-JP', 'es-ES']));
  });

  it.each(LOCALES)('%s: the forecast form labels Period and Period Label apart', (locale) => {
    expect(forecastLabel(locale, 'period_label')).not.toBe(forecastLabel(locale, 'period'));
  });

  it('en: the two period fields read as they are declared', () => {
    for (const field of ['period', 'period_label'] as const) {
      expect(forecastLabel('en', field)).toBe((Forecast as AnyRec).fields[field].label);
    }
  });
});
