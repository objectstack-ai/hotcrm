// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import {
  CrmSeedData, CrmSeedDataZhCN, SaasTenantSeedData, seedDataFor, appStack,
} from '../objectstack.composition';
import { SEED_EN_LOCALES, SEED_ZH_CN_LOCALES } from '../src/sales/data/index';
import artifact from '../objectstack.config';
import { bootOptions } from './helpers/verify-stack';
import { pauseGate } from './helpers/multitenant-pause-gate';
import { PSA_ON, namesAsBuilt } from './helpers/psa-composition';

// The #2700 pause (single-database multi-tenant): test/helpers/multitenant-pause.ts.
const pause = pauseGate(import.meta.url);

type Rec = Record<string, any>;

/**
 * The demo, once per language market (#2411).
 *
 * Maintainer ruling 2026-11-05, option A: a Chinese tenant gets Chinese demo
 * data. Every English seed dataset is declared for `SEED_EN_LOCALES`, and each
 * has a Simplified Chinese twin declared for `zh-CN`, built from it record by
 * record (`src/sales/data/_locale.ts`). The platform's `Seed.locale` filter
 * gives a load one of the two stories.
 *
 * Pinned here, without a boot: each twin is its English dataset in other words
 * (same count, codes, numbers, flags and dates), its words are Chinese, and
 * every registered dataset is scoped to exactly one of the two lists. Then the
 * selection is MEASURED on the boot seed, which reads the artifact's
 * `i18n.defaultLocale`: a zh-CN boot seeds the Chinese story whole, and an
 * `en` boot the English one. The install paths pick by the organization's
 * language since objectstack#30281 (18.6.0); what a reload over the other
 * story does is `test/seed-locale-reload.test.ts` (#2824).
 */

const pairs = (CrmSeedData as Rec[]).map((english, i) => [english, (CrmSeedDataZhCN as Rec[])[i]!] as const);

const CJK = /[一-鿿]/;
/** Three Latin words in a row reads as an English phrase; a product or protocol name (Okta, SAML, CSV) does not. */
const ENGLISH_PHRASE = /[A-Za-z][A-Za-z'’-]*(?:[ ,]+[A-Za-z][A-Za-z'’-]*){2,}/;
/** A picklist code, status or key: these never change between the two stories. */
const CODE = /^[a-z0-9_]+$/;

/** The columns a person reads as words. Each must be Chinese in a twin. */
const WORD_FIELDS = [
  'name', 'subject', 'title', 'description', 'summary', 'body', 'outcome_notes', 'notes', 'next_step',
  'loss_details', 'resolution', 'escalation_reason', 'company', 'internal_notes', 'first_name', 'last_name',
  'applies_to', 'details',
];

/** Brand and product names a Chinese description keeps in Latin script. */
const KEPT_NAMES = ['ObjectStack', 'Co-Pilot', 'SaaSCon 2026'];

describe('every zh-CN twin is its English dataset in other words', () => {
  it('one twin per English dataset, same object, mode, identity and record count', () => {
    expect(CrmSeedDataZhCN).toHaveLength(CrmSeedData.length);
    for (const [en, zh] of pairs) {
      expect(zh.object).toBe(en.object);
      expect(zh.mode).toBe(en.mode);
      expect(zh.externalId).toEqual(en.externalId);
      expect(zh.records, String(en.object)).toHaveLength(en.records.length);
    }
  });

  it('every code, number, flag and date is the English record\'s', () => {
    for (const [en, zh] of pairs) {
      for (const [i, english] of (en.records as Rec[]).entries()) {
        const twin = (zh.records as Rec[])[i]!;
        const where = `${String(en.object)}[${i}]`;
        expect(Object.keys(twin).sort(), where).toEqual(Object.keys(english).sort());
        for (const [key, value] of Object.entries(english)) {
          if (typeof value === 'string' && !CODE.test(value)) continue; // words and natural keys
          if (Array.isArray(value) && value.length > 0 && value.every((v) => typeof v === 'string' && !CODE.test(v))) {
            // A list of natural keys (a task's predecessors, #2545): each said in the twin's words.
            expect((twin[key] as unknown[]).length, `${where}.${key}`).toBe(value.length);
            continue;
          }
          if (key === 'language') {
            // A knowledge article says which language it is written in.
            expect(twin[key], `${where}.${key}`).toBe('zh_cn');
            continue;
          }
          if (key === 'signed_copy') {
            // A signed-copy sample (#2317): the same file, its name said in Chinese.
            const { name: _n, ...kept } = value as Rec;
            const { name: zhName, ...zhKept } = twin[key] as Rec;
            expect(zhKept, `${where}.${key}`).toEqual(kept);
            expect(String(zhName), `${where}.${key}.name`).toMatch(/[\u4e00-\u9fff]/);
            continue;
          }
          if (key === 'billing_address') {
            // The street and city are said in Chinese; what the territory rules read is kept.
            const { street: _s, city: _c, ...kept } = value as Rec;
            const { street: _zs, city: _zc, ...zhKept } = twin[key] as Rec;
            expect(zhKept, `${where}.${key}`).toEqual(kept);
            continue;
          }
          expect(twin[key], `${where}.${key}`).toEqual(value);
        }
      }
    }
  });

  it('every word a person reads is Chinese, with no English phrase left in it', () => {
    for (const [, zh] of pairs) {
      for (const [i, twin] of (zh.records as Rec[]).entries()) {
        for (const field of WORD_FIELDS) {
          const value = twin[field];
          if (typeof value !== 'string' || value === '') continue;
          const where = `${String(zh.object)}[${i}].${field}: ${value.slice(0, 60)}`;
          expect(value, where).toMatch(CJK);
          const stripped = KEPT_NAMES.reduce((text, name) => text.split(name).join(''), value);
          expect(stripped, where).not.toMatch(ENGLISH_PHRASE);
        }
      }
    }
  });

  it('no Chinese natural key reuses an English one, except the SKU-keyed catalogue and the coded forecast keys', () => {
    for (const [en, zh] of pairs) {
      if (typeof en.externalId !== 'string' || en.externalId === 'seed_key') continue;
      const field = en.externalId as string;
      const english = new Set((en.records as Rec[]).map((r) => r[field]));
      const chinese = (zh.records as Rec[]).map((r) => r[field]);
      expect(new Set(chinese).size, `${String(en.object)} keys are unique`).toBe(chinese.length);
      expect(chinese.filter((k) => english.has(k)), String(en.object)).toEqual([]);
    }
  });
});

describe('every registered dataset belongs to exactly one language market', () => {
  it('the two locale lists cover the app\'s supported locales, each exactly once', () => {
    const supported = [...(appStack as Rec).i18n.supportedLocales].sort();
    expect([...SEED_EN_LOCALES, ...SEED_ZH_CN_LOCALES].sort()).toEqual(supported);
  });

  it('the default composition registers every English dataset and its twin, each scoped', () => {
    const registered = Object.values(seedDataFor('default')).flat() as Rec[];
    expect(registered).toHaveLength(CrmSeedData.length * 2);
    for (const family of CrmSeedData as Rec[]) {
      expect(family.locale, String(family.object)).toEqual(SEED_EN_LOCALES);
      expect(registered.includes(family)).toBe(true);
    }
    for (const family of CrmSeedDataZhCN as Rec[]) {
      expect(family.locale, String(family.object)).toEqual(SEED_ZH_CN_LOCALES);
      expect(registered.includes(family)).toBe(true);
    }
  });

  pause.it('the SaaS shape registers the catalogue in both languages, each scoped', () => {
    const locales = (SaasTenantSeedData as Rec[]).map((family) => family.locale);
    expect(locales).toEqual([
      SEED_EN_LOCALES, SEED_EN_LOCALES, SEED_EN_LOCALES,
      SEED_ZH_CN_LOCALES, SEED_ZH_CN_LOCALES, SEED_ZH_CN_LOCALES,
    ]);
  });
});

/** The shipped artifact, booting in `locale` — the boot seed reads `i18n.defaultLocale`. */
const artifactIn = (locale: string): Rec => {
  const a = artifact as unknown as Rec;
  return { ...a, i18n: { ...a.i18n, defaultLocale: locale } };
};

/**
 * Records a story seeds per object, summed over its datasets. A `mode:
 * 'update'` dataset writes onto rows another dataset seeded and inserts none
 * (the accepted quote's link onto its order, #2668), so it adds no row.
 */
const expectedCounts = (story: Rec[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const family of story) {
    if (family.mode === 'update') continue;
    const object = String(family.object);
    counts.set(object, (counts.get(object) ?? 0) + (family.records as Rec[]).length);
  }
  return counts;
};

/** Every column of a story's rows that names another of its rows, and must resolve. */
const AUTHORED_LOOKUPS: Array<[object: string, field: string]> = [
  ['crm_contact', 'crm_account'],
  ['crm_opportunity', 'crm_account'],
  ['crm_opportunity_line_item', 'crm_opportunity'],
  ['crm_opportunity_line_item', 'crm_product'],
  ['crm_price_book_entry', 'crm_product'],
  ['crm_case', 'crm_account'],
  ['crm_event_attendee', 'crm_event'],
  ['crm_campaign_member', 'crm_campaign'],
  ['crm_contract', 'crm_account'],
  ['crm_quote', 'crm_account'],
  ['crm_quote_line_item', 'crm_quote'],
  ['crm_quote_line_item', 'crm_product'],
  // Order to Cash (#2529). The invoice's and the payment's sources are
  // optional since hotcrm#2557: the test below expects the story's
  // account-only rows to leave them empty. An invoice names no plan step and
  // a payment no invoice since hotcrm#2806 (they run in parallel), so neither
  // column is a reference the story resolves.
  ['crm_billing_milestone', 'crm_contract'],
  ['crm_billing_milestone', 'crm_account'],
  ['crm_invoice', 'crm_contract'],
  ['crm_invoice', 'crm_account'],
  ['crm_payment', 'crm_contract'],
  ['crm_payment', 'crm_billing_milestone'],
  ['crm_payment', 'crm_account'],
  // Project Delivery's plans (#2545).
  ['crm_project_task', 'crm_project'],
];
/** As the build seeds them: Project Delivery's only with `HOTCRM_PSA=on` (hotcrm#3214). */
const LOOKUPS = AUTHORED_LOOKUPS.filter(([object]) => namesAsBuilt([object]).length > 0);

describe.each([
  { locale: 'zh-CN', story: CrmSeedDataZhCN as Rec[], other: CrmSeedData as Rec[], chinese: true },
  { locale: 'en', story: CrmSeedData as Rec[], other: CrmSeedDataZhCN as Rec[], chinese: false },
])('a boot in $locale seeds that story whole, and nothing of the other', ({ locale, story, other, chinese }) => {
  const inLanguage = (text: string) => CJK.test(text) === chinese;

  let stack: VerifyStack | undefined;

  beforeAll(async () => {
    stack = await bootStack(artifactIn(locale) as typeof artifact, bootOptions());
  }, 300_000);

  afterAll(async () => {
    await stack?.stop();
  });

  it('every object holds exactly that story\'s rows', async () => {
    for (const [object, count] of expectedCounts(story)) {
      // sys_activity also holds the audit trail the boot itself writes; its
      // seeded pointers are counted by their source below.
      if (object === 'sys_activity') continue;
      const rows = await stack!.rows(object);
      expect(rows.length, `${object} in a ${locale} boot`).toBe(count);
    }
    const pointers = await stack!.rows('sys_activity', { source_object: 'crm_event' });
    expect(pointers.length).toBe(expectedCounts(story).get('sys_activity'));
  });

  it('the names are that language\'s, and none is the other story\'s', async () => {
    for (const object of ['crm_account', 'crm_opportunity', 'crm_product', 'crm_campaign', 'crm_price_book']) {
      const names = (await stack!.rows(object)).map((r) => String(r.name));
      for (const name of names) expect(inLanguage(name), `${object} ${name}`).toBe(true);
      const otherNames = new Set(other.filter((f) => f.object === object).flatMap((f) => (f.records as Rec[]).map((r) => r.name)));
      expect(names.filter((n) => otherNames.has(n)), object).toEqual([]);
    }
    for (const subject of (await stack!.rows('crm_case')).map((r) => String(r.subject))) {
      expect(inLanguage(subject), `crm_case ${subject}`).toBe(true);
    }
  });

  it('the Order to Cash story reads its figures (#2529)', async () => {
    const num = (v: unknown) => Number(v ?? 0);
    const invoices = await stack!.rows('crm_invoice');
    // Invoices and payments run in parallel (hotcrm#2806): each invoice names
    // its contract or order, no payment names an invoice, so none is paid.
    expect(invoices.map((i) => num(i.amount)).sort((a, b) => a - b)).toEqual([11232, 15000, 15000, 15000, 15000, 220000]);
    expect(invoices.every((i) => num(i.paid_amount) === 0 && (i.crm_billing_milestone ?? null) === null)).toBe(true);
    const today = new Date().toISOString().slice(0, 10);
    const steps = await stack!.rows('crm_billing_milestone');
    // Overdue is measured on the plan: Initech's Q3 (9,000 of 15,000 paid)
    // and Q4 (unpaid), both past their planned date.
    const overdue = steps.filter((m) => num(m.open_amount) > 0 && String(m.planned_date).slice(0, 10) < today);
    expect(overdue.map((m) => num(m.open_amount)).sort((a, b) => a - b), 'Overdue Payment Plans').toEqual([6000, 15000]);
    expect(steps.map((m) => num(m.received_amount)).sort((a, b) => a - b)).toEqual([0, 0, 0, 9000, 11232, 15000, 15000]);
    // The accounts: Initech through its expired contract (no order names it;
    // its draft order is not owed yet), Acme through its completed order
    // (238,700 with tax, 220,000 invoiced), Globex through its confirmed order.
    const accounts = await stack!.rows('crm_account');
    expect(accounts.map((a) => num(a.unpaid_amount)).filter((v) => v > 0).sort((a, b) => a - b), 'Unpaid').toEqual([11232, 21000, 238700]);
    expect(accounts.map((a) => num(a.uninvoiced_amount)).filter((v) => v > 0).sort((a, b) => a - b), 'Uninvoiced').toEqual([11232, 18700]);
    // The orders read their own plan, invoices and payments (hotcrm#2560).
    const billed = (await stack!.rows('crm_sales_order')).filter((o) => num(o.planned_amount) > 0);
    expect(billed.map((o) => [num(o.planned_amount), num(o.invoiced_amount), num(o.received_amount), num(o.unpaid_amount), o.crm_contract ? 'contract' : null])
      .sort((a, b) => Number(a[0]) - Number(b[0]))).toEqual([[22464, 11232, 11232, 11232, null], [220000, 220000, 0, 238700, 'contract']]);
  });

  it('the accepted quote is the Source Quote of exactly its seeded order (#2668)', async () => {
    // The story's accepted quote and the order it names, read off its own datasets.
    const recordsOf = (object: string): Rec[] => story.filter((f) => f.object === object && f.mode !== 'update').flatMap((f) => f.records as Rec[]);
    const links = story.filter((f) => f.object === 'crm_sales_order' && f.mode === 'update').flatMap((f) => f.records as Rec[]);
    const accepted = recordsOf('crm_quote').filter((q) => q.status === 'accepted');
    expect(accepted.map((q) => q.name), 'fixture: the story has one accepted quote').toHaveLength(1);
    expect(links.map((l) => l.crm_quote), 'fixture: the link names it').toEqual([accepted[0]!.name]);
    expect(recordsOf('crm_sales_order').map((o) => o.name), 'fixture: the link names a seeded order').toContain(links[0]!.name);

    const [quote] = await stack!.rows('crm_quote', { name: accepted[0]!.name });
    expect(quote, `${String(accepted[0]!.name)} seeded`).toBeDefined();
    // The column holds the quote's id, not its name: the lookup resolved.
    const naming = await stack!.rows('crm_sales_order', { crm_quote: quote!.id });
    expect(naming.map((o) => o.name), 'orders naming the accepted quote').toEqual([links[0]!.name]);
    const linked = (await stack!.rows('crm_sales_order')).filter((o) => o.crm_quote);
    expect(linked.map((o) => [o.name, o.crm_quote]), 'every order with a Source Quote').toEqual([[links[0]!.name, quote!.id]]);
  });

  it.runIf(PSA_ON)('the projects\' Percent Complete is told by their tasks (#2545)', async () => {
    const tasks = await stack!.rows('crm_project_task');
    const ids = new Set(tasks.map((t) => t.id));
    // The tree and the links reference rows of the same story.
    const children = tasks.filter((t) => t.parent_task);
    expect(children.length, 'subtasks under a summary').toBe(7);
    expect(children.every((t) => ids.has(t.parent_task)), 'every parent resolved').toBe(true);
    const linked = tasks.filter((t) => Array.isArray(t.predecessors) && t.predecessors.length > 0);
    expect(linked.length, 'tasks waiting on a predecessor').toBe(16);
    expect(linked.every((t) => (t.predecessors as string[]).every((id) => ids.has(id))), 'every predecessor resolved').toBe(true);
    expect(tasks.filter((t) => t.schedule_type === 'milestone').length, 'milestones').toBe(4);
    // Weighted by planned hours, summaries counted through their subtasks.
    const figures = (await stack!.rows('crm_project'))
      .map((p) => (p.percent_complete == null ? null : Number(p.percent_complete)))
      .sort((a, b) => (a ?? -1) - (b ?? -1));
    expect(figures).toEqual([null, 0, 36.2, 44.3, 57.5, 100]);
  });

  it('every natural-key reference resolved to a row of the same story', async () => {
    // A row the story records against the account alone names none of the
    // optional sources (hotcrm#2557: Wayne's deposit), so it leaves those
    // columns empty on purpose; a row of an order with no contract (hotcrm#2560:
    // Globex's plan, its invoice, and the payment that names that plan step)
    // leaves the contract empty on purpose; a row naming an order under a
    // contract takes the contract from it; every other row resolves them all.
    const SOURCES = ['crm_contract', 'crm_billing_milestone', 'crm_sales_order'];
    // The seeded rows themselves: an update dataset (#2668) restates no column but the one it sets.
    const recordsOf = (object: string): Rec[] => story.filter((f) => f.object === object && f.mode !== 'update').flatMap((f) => f.records as Rec[]);
    const accountOnly = (object: string): number => recordsOf(object)
      .filter((r) => SOURCES.every((field) => r[field] === undefined)).length;
    const orderContract = new Map(recordsOf('crm_sales_order').map((o) => [o.name, o.crm_contract !== undefined]));
    const steps = new Map(recordsOf('crm_billing_milestone').map((m) => [m.name, m]));
    /** The order a row names, directly or through the plan step it names. */
    const orderOf = (r: Rec): unknown => r.crm_sales_order ?? steps.get(r.crm_billing_milestone)?.crm_sales_order;
    const citesOrder = (object: string): number => recordsOf(object).filter((r) => orderOf(r) !== undefined).length;
    const orderOnly = (object: string): number => recordsOf(object)
      .filter((r) => r.crm_contract === undefined && orderOf(r) !== undefined && orderContract.get(orderOf(r)) === false).length;
    expect(orderOnly('crm_billing_milestone') + orderOnly('crm_invoice') + orderOnly('crm_payment'), 'fixture: the story bills an order with no contract').toBeGreaterThan(0);
    for (const [object, field] of LOOKUPS) {
      const rows = await stack!.rows(object);
      const unresolved = rows.filter((r) => r[field] === null || r[field] === undefined || r[field] === '');
      const expected = (object.startsWith('crm_') && SOURCES.includes(field) && ['crm_invoice', 'crm_payment'].includes(object) ? accountOnly(object) : 0)
        + (field === 'crm_contract' && ['crm_billing_milestone', 'crm_invoice', 'crm_payment'].includes(object) ? orderOnly(object) : 0);
      expect(unresolved.length, `${object}.${field} unresolved in a ${locale} boot`).toBe(expected);
    }
    // The order rows resolve their order, in both stories.
    for (const object of ['crm_billing_milestone', 'crm_invoice', 'crm_payment']) {
      const cite = (await stack!.rows(object)).filter((r) => r.crm_sales_order);
      expect(cite.length, `${object} rows citing an order in a ${locale} boot`).toBe(citesOrder(object));
    }
  });

  it('the deposit recorded against the account alone counts on the account and on no contract (hotcrm#2557)', async () => {
    const num = (v: unknown) => Number(v ?? 0);
    const deposits = (await stack!.rows('crm_payment')).filter((p) => !p.crm_contract && !p.crm_invoice && !p.crm_billing_milestone);
    expect(deposits.map((p) => num(p.amount))).toEqual([10000]);
    const [account] = await stack!.rows('crm_account', { id: deposits[0]!.crm_account });
    expect(num(account!.received_amount)).toBe(10000);
    expect(num(account!.receivable_balance)).toBe(0);
    const contracts = await stack!.rows('crm_contract', { crm_account: deposits[0]!.crm_account });
    expect(contracts.map((c) => num(c.received_amount))).toEqual(contracts.map(() => 0));
  });
});
