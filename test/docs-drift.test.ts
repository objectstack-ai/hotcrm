// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';
import { resolveMetadataFile } from './helpers/src-roster';
import stack, { packFor } from './helpers/composed-stack';

/*
 * ─── SPLIT BY FAMILY (#1196) ─────────────────────────────────────────────────
 *
 * This file held thirteen independent `describe` families and had grown to
 * 99,746 bytes against the 102,400-byte ceiling in
 * `scripts/check-source-hygiene.mjs` — 97.4% full, with room for no rule at
 * all. That was not hypothetical: #1187 appended one, took the file to 107KB,
 * and shipped its rule as a sibling instead.
 *
 * The families moved out along the seams they already had — each `describe`
 * whole, header comment included, not one assertion rewritten. What stayed is
 * the family this file is named for and was written for: the published
 * business-rule values, EXTRACTED from the flow source and asserted against
 * the package docs.
 *
 * Where the others went. Add a new rule to the file whose subject it shares —
 * this one only if it reads a value out of a flow:
 *
 *   docs-src-tree-paths.test.ts     `src/<dir>/` paths a doc names or draws
 *   docs-runnable-samples.test.ts   samples a reader runs: documented agent
 *                                   names (#606), the action example (#813)
 *   docs-dashboard-tiles.test.ts    the dashboards page lists tiles that exist,
 *                                   and no docs page names one that does not (#949)
 *   docs-locale-callouts.test.ts    translated pages keep the English callouts
 *   docs-locale-structure.test.ts   translated pages keep the English outline,
 *                                   heading ids, tables and code blocks (#2610)
 *   docs-retired-personas.test.ts   product prose does not re-personify the
 *                                   retired copilots (#612)
 *   docs-metadata-counts.test.ts    docs state the counts the stack registers
 *   docs-declared-versions.test.ts  app version (#612), protocol (#728) and the
 *                                   `docs/STATUS.md` transcript (#1011)
 *
 * #814 split `test/metadata-references.test.ts` the same way and left a table
 * like this one, which was right — and left four comments elsewhere still
 * pointing at families that had moved, which became #931. So the pointers into
 * this file were swept and updated in the same PR as this split.
 */

/**
 * Docs ↔ source drift guard (the AI-era safety net).
 *
 * The package docs under `src/docs/*.md` and the modules' `src/<dir>/docs/*.md`
 * (and their `.zh.md` siblings, #2327) deliberately state the business-rule
 * thresholds that live in the flows (approval amounts, the stale-deal window,
 * sweep schedules, …). That is their whole value — and their whole risk: if a
 * flow changes and the prose doesn't, the doc silently starts lying.
 *
 * This test pins both halves. Each rule's value is EXTRACTED from the flow
 * source (single source of truth), turned into the string the doc is expected
 * to show, and every listed doc is asserted to contain it. Change a flow value
 * without updating the doc → this test goes red at PR time. It catches a human
 * editor AND an AI regeneration that drifted.
 *
 * Since #2706 the manuals a seller reads no longer state these numbers at all:
 * an administrator can change a flow in Studio, and a manual cannot follow. Those
 * pages name the flow that holds the value (and embed it, where it is an
 * approval), and each rule lists them under `pointsToFlow`, asserted to carry
 * NONE of the value's spellings, so a regeneration that writes the number back
 * is as red as one that drifts. The administrator's automation page
 * (`crm_admin_automation`) is the one in-app page that still states the shipped
 * values, as the defaults it documents, and stays pinned under `docs`.
 *
 * It is intentionally low-tech (regex over source text, substring over the
 * markdown) so it stays readable and has no runtime/server dependency.
 *
 * Since #1135 it also pins the two `content/docs/**` pages that quote a CEL
 * condition VERBATIM — see the second `describe` at the bottom of this file.
 * Same subject (a value read out of a flow), same extractor, a different
 * publication surface.
 */

// Resolved from this file's own location, not `process.cwd()`. The previous
// `join('src/flows', f)` only worked when vitest happened to be launched from
// the repo root — from a subdirectory, or an editor runner with a different
// working directory, this drift guard died with ENOENT instead of checking
// anything.
type AnyRec = Record<string, any>;

const FLOWS = (f: string) => readFileSync(join(REPO_ROOT, resolveMetadataFile('flows', f)), 'utf8');
// Paths under `src/`: the app package's pages are `docs/…`, a module's are
// `<dir>/docs/…` (ADR-0046 per-package docs, #2327). Each English page and its
// `.zh.md` sibling are listed side by side — the numbers, amounts and times
// are spelled the same in both, so one display list serves both.
const DOC = (f: string) => readFileSync(join(REPO_ROOT, 'src', f), 'utf8');

/** A page and its Chinese sibling. */
const withZh = (...pages: string[]): string[] => pages.flatMap((p) => [p, p.replace(/\.md$/, '.zh.md')]);

const SALES_OPPS = 'docs/crm_sales_opportunities.md';
const SALES_LEADS = 'docs/crm_sales_leads.md';
const SALES_CONTRACTS = 'docs/crm_sales_contracts.md';
const SALES_ORDERS = 'docs/crm_sales_orders.md';
const ADMIN_KNOBS = 'docs/crm_admin_automation.md';
const QUOTES = 'revenue/docs/crm_revenue_quotes.md';
const CASES = 'service/docs/crm_service_cases.md';
const BILLING = 'revenue/docs/crm_revenue_billing_handoff.md';
const CAMPAIGN_FLOWS = 'marketing/docs/crm_marketing_automation.md';
const PSA_APPROVALS = 'psa/docs/crm_psa_approvals_budget.md';
const COLLECTION_PLAN = 'o2c/docs/crm_o2c_collection_plan.md';
const INVOICES = 'o2c/docs/crm_o2c_invoices_payments.md';

/** cron → the human label the docs use. Unknown cron ⇒ deliberate failure. */
const CRON_LABEL: Record<string, string[]> = {
  '30 7 * * *': ['07:30'],
  '0 1 * * *': ['01:00'],
  '0 * * * *': ['hourly', '每小时'],
  '0 8 * * *': ['08:00'],
  '0 0 * * *': ['00:00'],
  '0 2 * * *': ['02:00'],
  // Monday to Friday only (`account_approval_reminder`, #2980).
  '0 1 * * 1-5': ['weekdays **01:00**', '工作日 **01:00**'],
};

type Rule = {
  label: string;
  /** Pull the raw value out of the flow source (capture group 1). */
  extract: () => string;
  /** Strings the doc may use to render that value — at least one must match. */
  display: (raw: string) => string[];
  /** Doc files that must each surface the value. */
  docs: string[];
  /**
   * Doc files that name the flow instead of stating its value (#2706): each
   * must carry none of `absent(raw)`, which defaults to the `display` spellings.
   */
  pointsToFlow?: string[];
  absent?: (raw: string) => string[];
};

const cap = (file: string, re: RegExp): string => {
  const m = FLOWS(file).match(re);
  if (!m) throw new Error(`drift test out of date: pattern ${re} not found in ${file}`);
  return m[1];
};

/**
 * The same capture, taken from the COMPILED flow instead of the file text.
 *
 * The approval and won-alert amounts stopped being source literals in #599 —
 * they are interpolated from `src/objects/_thresholds.ts`, so the file now
 * reads `record.amount >= ${LARGE_DEAL_AMOUNT}` and a regex over the text finds
 * no digits to capture. Reading the compiled condition is not a workaround for
 * that, it is strictly better: `P` interpolates at build time, so this sees the
 * number the deployed flow actually cuts at, whatever spelling produced it —
 * a literal, a constant, or an arithmetic expression a text regex would have
 * silently mis-parsed.
 *
 * Every condition on the flow is searched (start-node configs and edges alike),
 * which is why the patterns below stay anchored on their own scope: `record.`
 * for the entry gate, `oppRecord.` for the director tier.
 */
const FLOWS_COMPILED: AnyRec[] = ((stack as AnyRec).flows ?? []) as AnyRec[];

/** `P` compiles to `{ dialect: 'cel', source }`; older conditions may be raw strings. */
const celSource = (condition: unknown): string =>
  typeof condition === 'string' ? condition : String((condition as AnyRec)?.source ?? '');

const conditionsOf = (flowName: string): string => {
  const flow = FLOWS_COMPILED.find((f) => f?.name === flowName);
  if (!flow) {
    throw new Error(`drift test out of date: no flow named "${flowName}" in the compiled stack`);
  }
  return [
    ...(((flow.nodes ?? []) as AnyRec[]).map((n) => celSource(n?.config?.condition))),
    ...(((flow.edges ?? []) as AnyRec[]).map((e) => celSource(e?.condition))),
  ].join('\n');
};

const capCel = (flowName: string, re: RegExp): string => {
  const m = conditionsOf(flowName).match(re);
  if (!m) throw new Error(`drift test out of date: pattern ${re} not found in the conditions of "${flowName}"`);
  return m[1];
};

/**
 * A select value → the bold label the pages give it: the object's own label for
 * the English page, the zh-CN pack's for `.zh.md` (#2330). Either spelling
 * satisfies a rule; `withZh` lists both pages, so each must carry its own.
 */
const optionLabel = (objectName: string, field: string) => (raw: string): string[] => {
  const object = (((stack as AnyRec).objects ?? []) as AnyRec[]).find((o) => o.name === objectName);
  const option = ((object?.fields?.[field]?.options ?? []) as AnyRec[]).find((o) => o.value === raw);
  if (!option) throw new Error(`drift test out of date: ${objectName}.${field} has no option "${raw}"`);
  const zh = packFor('zh-CN')?.objects?.[objectName]?.fields?.[field]?.options?.[raw];
  return [`**${option.label}**`, ...(zh ? [`**${zh}**`] : [])];
};

const money = (raw: string) => [`$${Number(raw).toLocaleString('en-US')}`, Number(raw).toLocaleString('en-US')];
/** Every money spelling a page could use, the `$100K` abbreviation included: for the `absent` side. */
const moneyAny = (raw: string) => [...money(raw), `$${Number(raw) / 1000}K`];
const cronDisplay = (raw: string) => {
  const label = CRON_LABEL[raw];
  if (!label) throw new Error(`schedule '${raw}' changed — add it to CRON_LABEL and update the docs`);
  return label;
};

const RULES: Rule[] = [
  {
    label: 'manager approval threshold',
    // Anchored on the lowercase `record.` scope, which is what distinguishes
    // the START condition's entry gate from the director tier's
    // `oppRecord.amount > 500000` (the match is case-sensitive, so
    // `oppRecord.amount` cannot satisfy `record\.amount`). It used to lean on
    // the neighbouring `&& (record.approval_status` clause instead, which
    // broke the moment #633 inserted the `has(...)` / `!= null` totality
    // guards between the two — a drift detector should key on the value's own
    // scope, not on whatever happens to sit next to it.
    //
    // The OPERATOR is spelled out (`>=` since #1087) rather than made optional.
    // A `>=?` would keep matching through an operator flip and quietly publish
    // the same number under a changed meaning; as written, flipping the gate
    // fails here as "pattern not found in the conditions of …", which is the
    // right kind of loud — the published table in `crm_sales_opportunities.md` / `crm_admin_automation.md`
    // states the operator as well as the value, and both have to move together.
    extract: () => capCel('opportunity_approval', /record\.amount >= (\d+)/),
    display: money,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_OPPS),
    absent: moneyAny,
  },
  {
    label: 'director approval threshold',
    extract: () => capCel('opportunity_approval', /oppRecord\.amount > (\d+)/),
    display: money,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_OPPS),
    absent: moneyAny,
  },
  {
    // hotcrm#3086. Anchored on `contractRecord.approval_amount >`: the
    // director tier's own scope and operator (exclusive: exactly the line
    // stays at level 1), as the opportunity rules above are.
    label: 'contract director approval threshold',
    extract: () => capCel('contract_approval', /contractRecord\.approval_amount > (\d+)/),
    display: money,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_CONTRACTS),
    absent: moneyAny,
  },
  {
    // hotcrm#3090: the order's director tier, the same constant as the
    // contract's, read off the order as submitted (exclusive).
    label: 'order director approval threshold',
    extract: () => capCel('sales_order_approval', /orderRecord\.approval_amount > (\d+)/),
    display: money,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_ORDERS),
    absent: moneyAny,
  },
  {
    label: 'won-deal alert threshold',
    // `>=` since #1087, for the reason spelled out on the manager rule above.
    extract: () => capCel('opportunity_won_alert', /record\.amount >= (\d+)/),
    display: money,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_OPPS),
    absent: moneyAny,
  },
  {
    label: 'stalled-deal window (days)',
    extract: () => cap('opportunity-stagnation.flow.ts', /STALE_THRESHOLD_DAYS = (\d+)/),
    display: (v) => [`${v} days`, `${v}-day`, `${v} 天`],
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_OPPS),
  },
  {
    label: 'account approval reminder (working days)',
    extract: () => cap('account-approval-reminder.flow.ts', /REMIND_AFTER_WORKING_DAYS = (\d+)/),
    display: (v) => [`**${v} working days**`, `**${v} 个工作日**`],
    docs: withZh(ADMIN_KNOBS),
  },
  {
    label: 'account approval escalation to administrators (working days)',
    extract: () => cap('account-approval-reminder.flow.ts', /ESCALATE_AFTER_WORKING_DAYS = (\d+)/),
    display: (v) => [`**${v} working days**`, `**${v} 个工作日**`],
    docs: withZh(ADMIN_KNOBS),
  },
  {
    label: 'account approval reminder sweep schedule',
    extract: () => cap('account-approval-reminder.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(ADMIN_KNOBS),
  },
  {
    label: 'quote default validity (days)',
    extract: () => cap('quote-generation.flow.ts', /expirationDays'[\s\S]*?defaultValue: (\d+)/),
    display: (v) => [`**${v}**`, `${v} days`, `${v} 天`],
    docs: withZh(QUOTES, ADMIN_KNOBS),
  },
  {
    label: 'hot-lead follow-up SLA (days)',
    extract: () => cap('lead-assignment.flow.ts', /id: 'sla_hot'[\s\S]*?daysFromNow\((\d+)\)/),
    display: (v) => [`**${v} day**`, `**${v} days**`, `**${v} 天**`],
    absent: (v) => [`${v} day`, `${v}-day`, `${v} 天`, `${Number(v) * 24}h`, `${Number(v) * 24} 小时`],
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_LEADS),
  },
  {
    label: 'standard-lead follow-up SLA (days)',
    extract: () => cap('lead-assignment.flow.ts', /id: 'sla_std'[\s\S]*?daysFromNow\((\d+)\)/),
    display: (v) => [`**${v} days**`, `**${v} 天**`],
    absent: (v) => [`${v} days`, `${v}-day`, `${v} 天`],
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_LEADS),
  },
  {
    label: 'hot-lead score threshold',
    extract: () => cap('lead-assignment.flow.ts', /record\.rating >= (\d+)/),
    display: (v) => [`${v}★`, `${v} of 5`],
    docs: withZh(ADMIN_KNOBS),
    // The leads manual names the flow instead (#2913).
    pointsToFlow: withZh(SALES_LEADS),
  },
  {
    // hotcrm#3207: the quote approval's director tier, read off the quote as
    // submitted (exclusive), as the order's. Which quotes need approval at
    // all is `quote_approval_status`'s (a hook, not a flow, since #3208 reads
    // each line's list price), so its 30% and 100,000 are not a flow's to hold.
    label: 'quote director approval threshold',
    extract: () => capCel('quote_discount_approval', /quoteRecord\.approval_amount > (\d+)/),
    display: money,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(QUOTES),
    absent: moneyAny,
  },
  {
    // #2913: the share a top-up must raise the baseline by to go to finance,
    // read from the branch condition the PSA manual's embed draws.
    label: 'budget top-up finance-review share (%)',
    extract: () => capCel('project_budget_approval', /\* 100 >= (\d+) \* vars\.projectRecord\.approved_budget/),
    display: (v) => [`${v}%`, `${v} %`],
    docs: [],
    pointsToFlow: withZh(PSA_APPROVALS),
  },
  {
    // #2913: the payment-term day counts the confirmed order's plan is dated
    // by (and, since #2706, an invoice's due date). The pages name the term and
    // the flow; a regeneration that writes the "Net 15, 30, 60 or 90" list
    // back goes red on its first entry.
    label: 'payment-term days (first Net term)',
    extract: () => cap('sales-order-confirmed-plan-step.flow.ts', /payment_terms == "net_(\d+)" \? \1\b/),
    display: (v) => [`Net ${v}`],
    docs: [],
    pointsToFlow: withZh(COLLECTION_PLAN, INVOICES),
  },
  {
    label: 'stalled-deal sweep schedule',
    extract: () => cap('opportunity-stagnation.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_OPPS),
  },
  {
    label: 'quote-expiration sweep schedule',
    extract: () => cap('quote-expiration.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(QUOTES),
  },
  {
    label: 'case SLA sweep schedule',
    extract: () => cap('case-sla-monitor.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(CASES, ADMIN_KNOBS),
  },
  {
    label: 'contract renewal sweep schedule',
    extract: () => cap('contract-renewal.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(ADMIN_KNOBS),
  },
  {
    label: 'campaign auto-completion schedule',
    extract: () => cap('campaign-completion.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(CAMPAIGN_FLOWS),
  },
  {
    // The moment a won deal is handed to billing (#2330): the stage the
    // start condition's TRANSITION tests, named by its label on the page.
    label: 'billing hand-off: the deal stage that sends it',
    extract: () => capCel('billing_handoff_closed_won', /record\.stage == "([a-z_]+)"/),
    display: optionLabel('crm_opportunity', 'stage'),
    docs: withZh(BILLING),
  },
  {
    label: 'billing hand-off: the contract status that sends it',
    extract: () => capCel('billing_handoff_contract_activated', /record\.status == "([a-z_]+)"/),
    display: optionLabel('crm_contract', 'status'),
    docs: withZh(BILLING),
  },
  {
    // The longest notice window the renewal sweep can honour, and the field's
    // `max` (#2534). Read from the compiled pre-filter: the source interpolates
    // `RENEWAL_LOOKAHEAD_DAYS`, so the file text carries no digits to capture.
    // `test/contract-renewal-lookahead.test.ts` holds the field bound to it.
    label: 'renewal notice bound (days)',
    extract: () => {
      const flow = FLOWS_COMPILED.find((f) => f?.name === 'contract_renewal');
      const node = ((flow?.nodes ?? []) as AnyRec[]).find((n) => n?.id === 'query_contracts');
      const m = celSource(node?.config?.filter?.end_date?.$lte).match(/daysFromNow\((\d+)\)/);
      if (!m) throw new Error('drift test out of date: no daysFromNow(N) in the contract_renewal pre-filter');
      return m[1];
    },
    display: (v) => [`**${v} days**`, `**${v} 天**`],
    absent: (v) => [`${v} days`, `${v} 天`],
    docs: withZh(ADMIN_KNOBS),
    pointsToFlow: withZh(SALES_CONTRACTS),
  },
  {
    label: 'contract expiration sweep schedule',
    extract: () => cap('contract-expiration.flow.ts', /expression: '([^']+)'/),
    display: cronDisplay,
    docs: withZh(ADMIN_KNOBS),
  },
];

describe('package docs do not drift from the flows they document', () => {
  for (const rule of RULES) {
    it(`${rule.label}: docs match the flow source`, () => {
      const raw = rule.extract();
      const candidates = rule.display(raw);
      for (const docFile of rule.docs) {
        const text = DOC(docFile);
        const hit = candidates.some((c) => text.includes(c));
        expect(
          hit,
          `${docFile} should state the ${rule.label} (one of ${JSON.stringify(candidates)}) ` +
            `— the flow source now says "${raw}". Update the doc (or run the doc-sync agent).`,
        ).toBe(true);
      }
      for (const docFile of rule.pointsToFlow ?? []) {
        const text = DOC(docFile);
        const stated = (rule.absent ?? rule.display)(raw).filter((c) => text.includes(c));
        expect(
          stated,
          `${docFile} names the flow that holds the ${rule.label} instead of stating it (#2706), ` +
            `but it states ${JSON.stringify(stated)}; the flow source says "${raw}". An administrator ` +
            `can change the flow in Studio and this page cannot follow: point to the flow, do not write the number.`,
        ).toEqual([]);
      }
    });
  }
});

/*
 * ─── THE `content/docs/**` THRESHOLD CELL (#1135) ────────────────────────────
 *
 * The rules above pin `src/docs/*.md`. That is one of two documentation
 * surfaces stating the large-deal operator, and until now the only guarded one:
 * #1128 flipped the gate from `>` to `>=`, the extractor above stopped matching
 * and threw, and `src/docs` was corrected in the same PR — while the 21
 * `content/docs/**` product pages shipped the old operator for about two hours
 * until #1127 was dispatched by hand. `automation-docs-coverage.test.ts` does
 * read those pages, but keys on each flow's row label and trigger cell and
 * never on the threshold cell.
 *
 * Two assertions, both keyed on the SAME compiled condition the rules above
 * read — no phrase table, no locale judgement, no prose (a per-locale phrase
 * table over prose is #1018's subject: Chinese carries no word-for-word "or
 * more", `超过` being strictly exclusive against `及以上` / `达到`, so such a
 * table is not a transliteration of the English one and getting its strictness
 * right is its own design).
 *
 *   1. The two pages that quote the condition VERBATIM — `sales/opportunities`
 *      and `sales/pipeline-management`, three locales each, six lines — quote
 *      the condition the compiled stack actually carries. String equality
 *      against the artefact.
 *
 *   2. The reverse direction, which is the check #1127 used by hand: no page
 *      under `content/docs/**` states the threshold EXCLUSIVELY. Cheap to keep,
 *      and it covers the prose pages that do not quote the CEL at all.
 *
 * ## Loud by construction, in both directions
 *
 * Every extraction goes through `capCel`, so a pattern that stops matching
 * throws `drift test out of date` instead of quietly asserting nothing —
 * deliberately, and it is what makes the exclusive-phrasing scan honest:
 * banning "over $100K" is only correct while the compiled gate is inclusive.
 * Flip the flow back to `>` and this block does not go on banning the now-
 * correct wording, it throws and demands a rewrite. ⛔ Never turn any of it
 * into "skip if not found" — that is the false green this repo keeps paying
 * for.
 *
 * The `$100K` abbreviation the pages use is DERIVED from the compiled amount
 * rather than written here, so a value change moves the scan with it; an amount
 * that has no such abbreviation throws rather than silently scanning for a
 * phrasing no page could contain.
 */
describe('published docs pages do not drift from the large-deal condition', () => {
  /** Depth-first walk of `content/docs`, REPO_ROOT-relative. */
  const walkDocs = (dir: string): string[] => {
    const root = join(REPO_ROOT, dir);
    if (!existsSync(root)) return [];
    return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
      const rel = join(dir, entry.name);
      return entry.isDirectory() ? walkDocs(rel) : rel.endsWith('.mdx') ? [rel] : [];
    });
  };

  const PAGES = walkDocs('content/docs');
  const PAGE = (rel: string) => readFileSync(join(REPO_ROOT, rel), 'utf8');

  /**
   * The pages that present the condition as the authoritative "where is this
   * configured?" answer — the copy-paste surface that motivated #1127.
   */
  const VERBATIM_PAGES = [
    'content/docs/(product)/sales/opportunities.mdx',
    'content/docs/(product)/sales/opportunities.zh-Hans.mdx',
    'content/docs/(product)/sales/opportunities.zh-Hant.mdx',
    'content/docs/(product)/sales/pipeline-management.mdx',
    'content/docs/(product)/sales/pipeline-management.zh-Hans.mdx',
    'content/docs/(product)/sales/pipeline-management.zh-Hant.mdx',
  ];

  /**
   * The whole expression, captured out of the compiled stack — operator
   * included, which is the half `#1128` moved. The digits stay a `\d+` so a
   * VALUE change is caught as a failing assertion naming the page, while an
   * OPERATOR change misses the pattern and throws.
   */
  const condition = () => capCel('opportunity_won_alert', /(record\.amount >= \d+)/);
  const amount = () => capCel('opportunity_won_alert', /record\.amount >= (\d+)/);

  /** `100000` → the money spellings the pages actually use: `$100,000`, `$100K`. */
  const moneyForms = (raw: string): string[] => {
    const n = Number(raw);
    const forms = [`$${n.toLocaleString('en-US')}`];
    if (n % 1000 !== 0) {
      throw new Error(
        `drift test out of date: large-deal amount ${raw} is not a whole number of thousands, ` +
          `so the "$100K"-style abbreviation the docs pages use cannot be derived from it. ` +
          `Teach moneyForms the new spelling rather than dropping the scan.`,
      );
    }
    forms.push(`$${n / 1000}K`);
    if (n % 1_000_000 === 0) forms.push(`$${n / 1_000_000}M`);
    return forms;
  };

  /**
   * Ways of saying "strictly greater than", in the three locales the docs ship.
   *
   * The scan is anchored on the large-deal AMOUNT, which is what keeps it from
   * flagging the director tier: `HIGH_VALUE_DEAL_AMOUNT` is deliberately
   * exclusive, so `> $500K` is correct prose on a dozen pages. The one case
   * that collides is the two thresholds becoming the same number — measured
   * while proving this guard can fail, and it reports 27 pages. If that day
   * comes the collision is the defect, not the prose.
   */
  const EXCLUSIVE_LEAD_INS = [
    'over ',
    'above ',
    'more than ',
    'greater than ',
    'exceeds ',
    'exceeding ',
    '超过',
    '超过 ',
    '超過',
    '超過 ',
    '高于',
    '高于 ',
    '高於',
    '高於 ',
    '大于',
    '大于 ',
    '大於',
    '大於 ',
    '>',
    '> ',
  ];

  const exclusivePhrasings = (raw: string): string[] => [
    ...moneyForms(raw).flatMap((m) => EXCLUSIVE_LEAD_INS.map((lead) => `${lead}${m}`)),
    // The raw CEL an author could paste back in — the exact shape #1128 left behind.
    `record.amount > ${raw}`,
  ];

  it('reads the real published pages, and the pages it names still exist', () => {
    // Vacuity guard. A walk that returned nothing would pass both assertions
    // below by scanning nothing at all.
    expect(
      PAGES.length,
      'no `.mdx` pages found under content/docs — this guard has gone vacuous',
    ).toBeGreaterThan(100);

    const missing = VERBATIM_PAGES.filter((p) => !existsSync(join(REPO_ROOT, p)));
    if (missing.length > 0) {
      throw new Error(
        `drift test out of date: these pages no longer exist: ${missing.join(', ')}. ` +
          `They were guarded because they quote the large-deal CEL condition verbatim — ` +
          `point this list at wherever that quote moved to, do not delete the entry.`,
      );
    }

    // …and the walk must actually REACH them. `existsSync` answers about the
    // disk, `PAGES.length` answers about the 100+ other pages: neither notices
    // a walk narrowed to skip the directory these six live in, and the
    // exclusive-phrasing sweep below would then stop covering precisely the
    // pages that publish the condition. Their CONTENT is pinned by the block
    // after this one, so crossing the literal list against the walk's output
    // completes the pair rather than restating a filename.
    const unreached = VERBATIM_PAGES.filter((p) => !PAGES.includes(p));
    expect(
      unreached,
      `these pages exist but the content/docs walk no longer reaches them, so the scan below ` +
        `is not reading them:\n  ${unreached.join('\n  ')}\n` +
        `Re-derive the walk against the tree; do not delete the entry.`,
    ).toEqual([]);
  });

  it('the pages quoting the CEL condition verbatim quote the compiled one', () => {
    const expected = condition();
    for (const page of VERBATIM_PAGES) {
      expect(
        PAGE(page).includes(expected),
        `${page} should quote the large-deal condition exactly as the compiled stack ` +
          `carries it — \`${expected}\`. The published page presents this string as the ` +
          `authoritative answer to "where is this configured?", so a reader copies it. ` +
          `Update the page (all three locales quote the same condition).`,
      ).toBe(true);
    }
  });

  it('no content/docs page states the large-deal threshold exclusively', () => {
    const phrasings = exclusivePhrasings(amount());
    const hits = PAGES.flatMap((page) => {
      const text = PAGE(page).toLowerCase();
      return phrasings
        .filter((p) => text.includes(p.toLowerCase()))
        .map((p) => `${page}: "${p}"`);
    });

    expect(
      hits,
      `these pages state the large-deal threshold as strictly greater-than, but the compiled ` +
        `gate is \`${condition()}\` — inclusive:\n  ${hits.join('\n  ')}\n` +
        `A deal at exactly the threshold DOES route and DOES alert (#1087). Reword the page ` +
        `inclusively ("or more", "及以上" / "以上", "≥") — do not relax this scan.`,
    ).toEqual([]);
  });
});
