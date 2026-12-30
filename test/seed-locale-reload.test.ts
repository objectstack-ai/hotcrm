// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { CrmSeedData, CrmSeedDataZhCN } from '../objectstack.composition';
import artifact from '../objectstack.config';
import { bootOptions } from './helpers/verify-stack';
import { namesAsBuilt } from './helpers/psa-composition';

type Rec = Record<string, any>;

/**
 * What happens when an organization that already holds the English demo
 * switches its language to Simplified Chinese and loads the sample data again
 * (#2824). Maintainer ruling 7333272316 (「2824 选 B」): measure this before
 * the docs tell a Chinese user to do it. Measured on `@objectstack/*`
 * 19.0.0-next.3.
 *
 * On a local `pnpm dev` copy, neither way a user has to reload loads anything
 * new. The console's "Reload sample data" door (`POST /api/v1/marketplace/
 * install-local/app.objectstack.hotcrm/reseed-sample-data`) answers 404
 * `RESOURCE_NOT_FOUND`, because an app booted from its configuration is not a
 * marketplace install. A restart replays the boot seed, which reads the app's
 * `i18n.defaultLocale` (`en`) and never the organization's language. Both
 * results were measured end to end on a dev server. This boot cannot drive
 * either door, so they are recorded here and not asserted.
 *
 * What this file does assert is the platform's per-organization load: the
 * `seed-replayer` service called with `{ reseed: true }`. It makes the same
 * pick (the organization's Localization setting first) and runs the same
 * create-only loader as a marketplace install and its "Reload sample data".
 * The result is not clean. The Chinese story is written BESIDE the English
 * one, because each Chinese record has its own Chinese natural key. The
 * Chinese price book is refused, because there is only one Standard price
 * book, and its entries with it. Re-measured on the 19.1 snapshot
 * `0.0.0-next-20261228021641` (#3035): the Chinese products are no longer
 * refused but take the English rows that share their SKU, which keep their
 * English names, so the Chinese deals and quotes now get their line items,
 * naming the English products. (On 19.0.0-next.3 the products were refused
 * and every Chinese deal and quote was left without line items.) A clean
 * Chinese demo still needs a database whose first load is already Chinese; a
 * reload over the English story never gives one.
 */

const CJK = /[一-鿿]/;

const namesOf = (story: Rec[], object: string): string[] =>
  story.filter((f) => f.object === object).flatMap((f) => (f.records as Rec[]).map((r) => String(r.name)));

const countOf = (story: Rec[], object: string): number =>
  story.filter((f) => f.object === object).reduce((n, f) => n + (f.records as Rec[]).length, 0);

describe('reloading the demo after the organization switches to zh-CN (#2824)', () => {
  let stack: VerifyStack | undefined;
  let replay: { inserted: number; updated: number; skipped: number; errors: Rec[] };

  beforeAll(async () => {
    stack = await bootStack(artifact, bootOptions());
    const token = await stack.signIn();
    const set = await stack.raw('/api/settings/localization', {
      method: 'PUT',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ locale: 'zh-CN' }),
    });
    expect(set.status, await set.clone().text()).toBe(200);
    const [organization] = await stack.rows('sys_organization');
    const replayer = stack.kernel.getService<(id: string, o: Rec) => Promise<typeof replay>>('seed-replayer');
    replay = await replayer(String(organization!.id), { reseed: true });
  }, 300_000);

  afterAll(async () => {
    await stack?.stop();
  });

  it('the reload keeps every English row and writes the Chinese story beside it', async () => {
    expect(replay.inserted).toBeGreaterThan(0);
    for (const object of namesAsBuilt(['crm_account', 'crm_opportunity', 'crm_campaign', 'crm_project'])) {
      const names = (await stack!.rows(object)).map((r) => String(r.name));
      const english = namesOf(CrmSeedData as Rec[], object);
      const chinese = namesOf(CrmSeedDataZhCN as Rec[], object);
      expect(english.filter((n) => !names.includes(n)), `${object}: English rows gone`).toEqual([]);
      expect(chinese.filter((n) => !names.includes(n)), `${object}: Chinese rows missing`).toEqual([]);
      expect(names.filter((n) => CJK.test(n)).length, object).toBe(chinese.length);
      expect(names.length, object).toBe(english.length + chinese.length);
    }
  });

  it('the Chinese price book is refused, and the Chinese deals and quotes take the English products', async () => {
    const refused = new Set(replay.errors.map((e) => String(e.sourceObject ?? e.object)));
    expect([...refused].sort()).toEqual(['crm_price_book', 'crm_price_book_entry']);
    const products = await stack!.rows('crm_product');
    expect(products.map((r) => String(r.name)).sort()).toEqual(namesOf(CrmSeedData as Rec[], 'crm_product').sort());
    const productIds = new Set(products.map((r) => r.id));
    for (const [object, parent] of [['crm_opportunity_line_item', 'crm_opportunity'], ['crm_quote_line_item', 'crm_quote']] as const) {
      const lines = await stack!.rows(object);
      expect(lines.length, object).toBe(countOf(CrmSeedData as Rec[], object) + countOf(CrmSeedDataZhCN as Rec[], object));
      const parents = await stack!.rows(parent);
      const chinese = new Set(parents.filter((p) => CJK.test(String(p.name))).map((p) => p.id));
      const chineseLines = lines.filter((l) => chinese.has(l[parent]));
      expect(chineseLines.length, `${object}: the Chinese ${parent} rows' lines`).toBe(countOf(CrmSeedDataZhCN as Rec[], object));
      expect(chineseLines.filter((l) => !productIds.has(l.crm_product)), `${object}: a line naming no English product`).toEqual([]);
    }
  });
});
