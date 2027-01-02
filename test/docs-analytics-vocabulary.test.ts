// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';
import { servedApp } from './helpers/composed-stack';
import { CrmApp } from '../src/sales/apps/crm.app';
import { CrmDashboards as dashboards } from './helpers/src-roster';
import { CrmDatasets as datasets } from './helpers/src-roster';
import { CrmReports as reports } from './helpers/src-roster';
import { OpportunitiesByStageReport } from '../src/sales/reports/opportunity.report';
import { pipelineByStageWidget } from '../src/sales/dashboards/shared-widgets';
import { docsSourceForSlug } from './helpers/docs-route';

/**
 * The analytics landing page, and the cube vocabulary around it, pinned to
 * source (#976, #977).
 *
 * `content/docs/(intelligence)/analytics/index.mdx` is the first screen a reader of the
 * analytics docs sees, and every count on it was a count of something else.
 * PR #954 / #975 had already written `analytics/reports` and `analytics/cubes`
 * to source; the landing page in front of them still promised *four cubes*,
 * *four dashboards*, *10+ reports including contracts*, a *Pipeline by Stage*
 * report, an *Analytics* navigation group and a Copilot reading cubes directly.
 * Eight further pages carried the same retired vocabulary (#977), two of them
 * concretely: a `src/cubes/` directory removed in #492, and a cube refresh
 * cadence nothing in `src/` configures.
 *
 * Nothing caught any of it: `os validate` and `pnpm lint` walk authored
 * metadata and never open `content/docs`, so — as with the service-index guard
 * in `docs-service-index-analytics.test.ts` (#948) and the quick-tour one in
 * `docs-quick-tour-navigation.test.ts` (#960) — the check has to live where the
 * claim lives.
 *
 * ## What is derived, and what is authored
 *
 * Every number and product name below is READ FROM `src/`: dashboard labels off
 * the dashboard barrel, report labels off the report barrel, the dataset count
 * off the dataset barrel, the navigation group and its children off
 * `CrmApp.navigation`, the refresh cadence off each dashboard's
 * `refreshIntervalSeconds`. Change the app and this file goes red at PR time, in all
 * three locales — the failure mode the landing page had for months.
 *
 * The authored parts are the count WORDS (the pages spell them, and each is
 * asserted against its derived figure in the last describe) and {@link PHANTOMS}
 * — names the old page carried that resolve to nothing in the app. The
 * typography convention #927 / PR #932 established carries the distinction, and
 * the quick-tour guard leans on the same one: **bold** is reserved for names the
 * app really has, *italic* for a name a reader arrives with that the product
 * does not carry. The rule is total (#1862): a real name — a report or chart
 * title, a widget title, a view or tab label, a position name, a field label, a
 * picklist value — is bold at EVERY occurrence, a later mention or a title
 * quoted in running prose included, and italic means only "the product does
 * not have this". A phantom must still be NAMED — say where the thing really
 * lives, do not delete it silently — and must never be bolded. Stating the
 * rule as total does not widen what this file checks: no guard reads the
 * italic half for real names (epic #1579's fence).
 *
 * ## Why the nav rules are scoped to one section
 *
 * *Dashboards* and *Cubes* are phantoms only as NAVIGATION items: nothing in
 * the sidebar carries those labels. They are perfectly real as docs pages this
 * page links to, and the "What's included" table bolds them in exactly that
 * sense. (*Reports* was the third until #2073 item 1 made it a real group.) So the bold/italic rules run over the "Where to
 * find things" block alone, the way `docs-quick-tour-navigation.test.ts` scopes
 * its rules to the left-nav block, rather than over the whole page.
 *
 * ## Reverse verification (#976)
 *
 * Predicted direction: **red before this PR's content fix, green after**, and
 * measured that way — on the pre-fix page every locale failed at least four
 * rules: the dashboard count (4 against the barrel's 5), the report count
 * (`10+` plus a contract claim against the barrel's 10 with no contract
 * report), the nav block (which named an *Analytics* group and bolded
 * *Dashboards* / *Reports* / *Cubes* as if they were sidebar items) and the
 * Insights-children rule (that group was absent entirely). No rule here can
 * pass by asserting nothing: each documented count is paired with the derived
 * figure it came from, and both tree walks carry a vacuity guard.
 */

type AnyRec = Record<string, any>;

const DOCS_ROOT = join(REPO_ROOT, 'content/docs');

/* ---------------------------------------------------------------- source */

const DASHBOARD_LABELS: string[] = Object.values(dashboards as Record<string, AnyRec>).map(
  (d) => d.label as string,
);
const REPORT_LABELS: string[] = Object.values(reports as Record<string, AnyRec>).map(
  (r) => r.label as string,
);
const DATASET_LIST = Object.values(datasets as Record<string, AnyRec>);

// The SERVED navigation of all three apps (#2417): the Sales app, plus HotCRM
// Service, where *Service Overview* and the case reports live, and HotCRM
// Marketing. `servedApp()` folds each package's contributions in the way the
// console does, so every entry is a navigation label like any other.
const APP_NAVS = [(CrmApp as AnyRec).name as string, 'crm_service', 'crm_marketing']
  .map((name) => (servedApp(name).navigation ?? []) as AnyRec[]);
const NAV = APP_NAVS.flat();
const GROUPS = NAV.filter((n) => n.type === 'group');
// The Analytics group since #3260 (it was *Insights*, and Sales Activity had
// an Activity group of its own).
const ANALYTICS = GROUPS.find((g) => g.label === 'Analytics') as AnyRec | undefined;
const ANALYTICS_CHILDREN: string[] = ((ANALYTICS?.children ?? []) as AnyRec[]).map(
  (c) => c.label as string,
);
/**
 * The Reports groups of the Service and Marketing apps, contributed entries
 * included, a report shared by two apps counted once. The Sales app's group
 * became one entry, All Reports, in #3304.
 */
const REPORTS_GROUP = GROUPS.find((g) => g.id === 'group_reports') as AnyRec | undefined;
const REPORTS_CHILDREN: string[] = [...new Set(
  GROUPS.filter((g) => g.id === 'group_reports')
    .flatMap((g) => ((g.children ?? []) as AnyRec[]).map((c) => c.label as string)),
)];

/** Every navigation label in the app, at any depth. */
const ALL_NAV_LABELS: string[] = (() => {
  const walk = (nodes: AnyRec[]): AnyRec[] =>
    nodes.flatMap((n) => [n, ...walk((n.children ?? []) as AnyRec[])]);
  return walk(NAV).map((n) => n.label as string);
})();

/** Distinct `refreshIntervalSeconds` values declared across the dashboards, in seconds. */
const REFRESH_INTERVALS: number[] = [
  ...new Set(
    Object.values(dashboards as Record<string, AnyRec>)
      .map((d) => d.refreshIntervalSeconds as number | undefined)
      .filter((n): n is number => typeof n === 'number'),
  ),
].sort((a, b) => a - b);

/* ----------------------------------------------------------------- pages */

const PAGES = [
  {
    file: 'content/docs/(intelligence)/analytics/index.mdx',
    six: 'Six',
    ten: 'Ten',
    nine: 'Nine',
    noContract: 'There is no contract report',
    navHeading: '## Where to find things',
  },
  {
    file: 'content/docs/(intelligence)/analytics/index.zh-Hans.mdx',
    six: '六个',
    ten: '十份',
    nine: '九个',
    noContract: '这里没有合同报表',
    navHeading: '## 在哪里可以找到',
  },
  {
    file: 'content/docs/(intelligence)/analytics/index.zh-Hant.mdx',
    six: '六個',
    ten: '十份',
    nine: '九個',
    noContract: '這裡沒有合約報表',
    navHeading: '## 在哪裡可以找到',
  },
] as const;

/**
 * Names the old nav section carried that resolve to no navigation label.
 * *Reports* left the list in #2073 item 1, when it became a real group;
 * *Analytics* left it in #3260, when it became one, and *Insights*, the
 * group it replaced, took its place.
 */
const PHANTOMS = ['Insights', 'Dashboards', 'Cubes'] as const;

/** The four cube names the page advertised. None exists anywhere in the app. */
const RETIRED_CUBES = ['Sales', 'Pipeline', 'Service', 'Marketing'] as const;

/**
 * The directories the datasets really live in — READ FROM `src/`, like
 * every other product fact in this file.
 *
 * This assertion used to be `toContain('src/datasets/')`, a literal. ADR-0130
 * made a directory under `src/` a package, so there has been no top-level
 * `src/datasets/` since — and a guard that requires a page to state a path
 * which does not exist is holding the page to the wrong fact, not to source
 * (#1922). Deriving it keeps the check pointed at the thing it was written to
 * check: give a package a `datasets/` directory and the page has to name it;
 * take one away and the page has to stop.
 */
const DATASET_DIRS = readdirSync(join(REPO_ROOT, 'src'), { withFileTypes: true })
  .filter((e) => e.isDirectory() && existsSync(join(REPO_ROOT, 'src', e.name, 'datasets')))
  .map((e) => `src/${e.name}/datasets/`)
  .sort();

/**
 * The CJK range as escapes rather than literal characters, so this file stays
 * greppable in a repo whose tooling scans it as text — the same reason
 * `docs-quick-tour-navigation.test.ts` writes it this way.
 */
const CJK = /[\u3400-\u9fff]/;

const read = (file: string): string => readFileSync(join(REPO_ROOT, file), 'utf8');

/** The block from `heading` up to the next `## `. */
const blockOf = (text: string, heading: string): string => {
  const lines = text.split('\n');
  const from = lines.findIndex((l) => l.startsWith(heading));
  expect(from, `block start '${heading}' not found`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(from);
  const end = rest.findIndex((l, i) => i > 0 && l.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
};

const boldNames = (text: string): string[] =>
  [...text.matchAll(/\*\*([^*\n]+)\*\*/g)].map((m) => m[1].trim()).filter((s) => !CJK.test(s));

const italicNames = (text: string): string[] =>
  [...text.replace(/\*\*[^*\n]+\*\*/g, '').matchAll(/\*([^*\n]+)\*/g)].map((m) => m[1].trim());

describe('analytics/index states the counts and names the app really ships (#976)', () => {
  describe.each(PAGES)('$file', ({ file, six, ten, nine, noContract, navHeading }) => {
    it('names all six dashboards, and says six', () => {
      const text = read(file);
      expect(text, `${file}: the dashboard count is not stated as "${six}"`).toContain(six);
      const missing = DASHBOARD_LABELS.filter((l) => !text.includes(l));
      expect(
        missing,
        `${file}: dashboard(s) the app ships but the page does not name: ${missing.join(', ')}. ` +
          'Sales Activity is the one the old "4 ready-made dashboards" row dropped.',
      ).toEqual([]);
    });

    it('says ten reports, and says a contract report does not exist', () => {
      const text = read(file);
      expect(text, `${file}: the report count is not stated as "${ten}"`).toContain(ten);
      expect(text, `${file}: "10+" is back — the library is exactly ten`).not.toMatch(/10\s*\+/);
      expect(
        text,
        `${file}: the page must say a contract report does not exist — no dataset reads crm_contract`,
      ).toContain(noContract);
    });

    it('says nine datasets and points at the directory they live in', () => {
      const text = read(file);
      expect(text, `${file}: the dataset count is not stated as "${nine}"`).toContain(nine);
      expect(
        DATASET_DIRS.length,
        'no package under src/ has a datasets/ directory — this check has gone vacuous. ' +
          'Either the datasets moved (teach DATASET_DIRS the new shape) or they are gone.',
      ).toBeGreaterThan(0);
      const missing = DATASET_DIRS.filter((dir) => !text.includes(dir));
      expect(
        missing,
        `${file}: the page does not name the directories the datasets live in: ${missing.join(', ')}. ` +
          'A reader sent to find a dataset needs the path that exists, not the one that used to.',
      ).toEqual([]);
    });

    it('names the Analytics group and every child the app pins to it', () => {
      const block = blockOf(read(file), navHeading);
      expect(block, `${file}: the real navigation group is not named`).toContain('**Analytics**');
      const missing = ANALYTICS_CHILDREN.filter((l) => !block.includes(`**${l}**`));
      expect(
        missing,
        `${file}: Analytics child/children not named in bold: ${missing.join(', ')}`,
      ).toEqual([]);
    });

    it('names the Reports group and every report the app ships', () => {
      const block = blockOf(read(file), navHeading);
      expect(block, `${file}: the Reports group is not named`).toContain('**Reports**');
      const missing = REPORT_LABELS.filter((l) => !block.includes(`**${l}**`));
      expect(
        missing,
        `${file}: report(s) not named in bold: ${missing.join(', ')}`,
      ).toEqual([]);
    });

    it('bolds only names the app carries in the nav section', () => {
      const unknown = boldNames(blockOf(read(file), navHeading)).filter(
        // A dashboard or report may have no entry of its own (#3304): the name is real all the same.
        (n) => ![...ALL_NAV_LABELS, ...DASHBOARD_LABELS, ...REPORT_LABELS].includes(n),
      );
      expect(
        unknown,
        `${file}: bolded name(s) in the navigation section that no entry, dashboard or report carries: ` +
          `${unknown.join(', ')}. Bold is reserved for real names here — a name the sidebar does ` +
          'not carry goes in *italics*.',
      ).toEqual([]);
    });

    it('still names every retired nav name, in italics, and never in bold', () => {
      const block = blockOf(read(file), navHeading);
      const italics = italicNames(block);
      const bold = boldNames(block);

      const unnamed = PHANTOMS.filter((n) => !italics.includes(n));
      expect(
        unnamed,
        `${file}: a name the old section carried was dropped instead of re-pointed: ` +
          `${unnamed.join(', ')}. Readers arrive with these names.`,
      ).toEqual([]);

      const promoted = PHANTOMS.filter((n) => bold.includes(n));
      expect(
        promoted,
        `${file}: nav name(s) the app does not carry, written in bold: ${promoted.join(', ')}`,
      ).toEqual([]);
    });

    it('names the real report behind the tile everyone calls Pipeline by Stage', () => {
      const text = read(file);
      expect(
        text,
        `${file}: the report a rep actually runs is ${OpportunitiesByStageReport.label}`,
      ).toContain(`**${OpportunitiesByStageReport.label}**`);
      expect(italicNames(text), `${file}: the tile/chart title must be named as a non-report`)
        .toContain('Pipeline by Stage');
      expect(
        boldNames(text),
        `${file}: Pipeline by Stage is bolded as if it were a report — it is a tile title and a ` +
          'chart title, and no report answers to it',
      ).not.toContain('Pipeline by Stage');
    });

    it('names the four retired cube names in italics', () => {
      const italics = italicNames(read(file));
      const unnamed = RETIRED_CUBES.filter((n) => !italics.includes(n));
      expect(
        unnamed,
        `${file}: retired cube name(s) not named as retired: ${unnamed.join(', ')}`,
      ).toEqual([]);
    });

    it('links only to pages that exist', () => {
      const targets = [
        ...read(file).matchAll(/\]\((\/(?:zh-Han[st]\/)?docs\/[^)#\s]+)\)/g),
      ].map((m) => m[1]);
      expect(
        targets.length,
        `${file}: no internal doc links found — this rule would be vacuous`,
      ).toBeGreaterThan(3);
      const dangling = targets.filter((t) => {
        const slug = docsSourceForSlug(
          t.replace(/^\/(?:zh-Han[st]\/)?docs\//, '').replace(/\/$/, ''),
        );
        const locale = t.startsWith('/zh-Hans/')
          ? '.zh-Hans'
          : t.startsWith('/zh-Hant/')
            ? '.zh-Hant'
            : '';
        return (
          !existsSync(join(DOCS_ROOT, `${slug}${locale}.mdx`)) &&
          !existsSync(join(DOCS_ROOT, slug, `index${locale}.mdx`))
        );
      });
      expect(
        dangling,
        `${file}: link(s) to a page that does not exist: ${dangling.join(', ')}`,
      ).toEqual([]);
    });
  });
});

describe('the cube vocabulary retired with src/cubes/ is gone from the docs (#977)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : full.endsWith('.mdx') ? [full] : [];
    });

  const ALL_PAGES = walk(DOCS_ROOT);

  it('has docs pages to check', () => {
    // A sweep over an empty tree passes by checking nothing — the same vacuity
    // guard `source-hygiene-scan-surface.test.ts` and the conversion-rate check
    // put in front of their own walks.
    expect(ALL_PAGES.length).toBeGreaterThan(100);
  });

  it('no page draws a `cubes/` directory (#492 removed it)', () => {
    const offenders = ALL_PAGES.filter((f) => /(?:^|[\s,`])(?:src\/)?cubes\//m.test(readFileSync(f, 'utf8')))
      .map((f) => relative(REPO_ROOT, f));
    expect(
      offenders,
      `page(s) drawing a directory that does not exist: ${offenders.join(', ')}. ` +
        'The semantic layer lives in src/datasets/ (ADR-0021) — a path in prose is still a promise.',
    ).toEqual([]);
  });

  it('the pages that quote a refresh cadence quote the declared one', () => {
    // The retired claim was "incremental refresh every 5 min / every few
    // minutes", a figure nothing in `src/` configures. What IS declared is each
    // dashboard's own `refreshIntervalSeconds` — derived here rather than transcribed,
    // so a change in source lands on the docs at PR time.
    expect(
      REFRESH_INTERVALS.length,
      'no dashboard declares a refreshIntervalSeconds — this rule has gone vacuous',
    ).toBeGreaterThan(1);
    const carriers = [
      'content/docs/(operate)/reference/faq.mdx',
      'content/docs/(operate)/reference/faq.zh-Hans.mdx',
      'content/docs/(operate)/reference/faq.zh-Hant.mdx',
      'content/docs/(operate)/reference/performance-and-limits.mdx',
      'content/docs/(operate)/reference/performance-and-limits.zh-Hans.mdx',
      'content/docs/(operate)/reference/performance-and-limits.zh-Hant.mdx',
    ];
    const missing = carriers.flatMap((f) => {
      const text = read(f);
      return REFRESH_INTERVALS.filter((s) => !new RegExp(`\\b${s}\\b`).test(text)).map(
        (s) => `${f}: does not state the declared ${s}s dashboard refresh interval`,
      );
    });
    expect(missing, missing.join('\n')).toEqual([]);
  });

  it('the FAQ claims no manual refresh control the metadata does not declare', () => {
    // U+27F3, written as an escape rather than pasted, for the same
    // greppability reason as CJK above.
    const REFRESH_GLYPH = /\u27f3/;
    for (const f of [
      'content/docs/(operate)/reference/faq.mdx',
      'content/docs/(operate)/reference/faq.zh-Hans.mdx',
      'content/docs/(operate)/reference/faq.zh-Hant.mdx',
    ]) {
      expect(
        REFRESH_GLYPH.test(read(f)),
        `${f}: names a refresh button by its glyph. No dashboard in src/dashboards/ declares a ` +
          'manual refresh control — state what the app declares (refreshIntervalSeconds) and leave the ' +
          "console's own chrome to the platform.",
      ).toBe(false);
    }
  });

  it('the glossary keeps its definition of the cube concept', () => {
    // #977 called this out explicitly: the concept is real and its entry is
    // correct, so a vocabulary sweep must not take it out with the rest.
    for (const f of [
      'content/docs/(operate)/reference/glossary.mdx',
      'content/docs/(operate)/reference/glossary.zh-Hans.mdx',
      'content/docs/(operate)/reference/glossary.zh-Hant.mdx',
    ]) {
      expect(
        read(f),
        `${f}: the Cube glossary entry was swept away with the retired usages`,
      ).toMatch(/\*\*Cube\*\*/);
    }
  });
});

describe('the source facts these pages now rest on (#976, #977)', () => {
  // Six since #2436 (revenue's Product Catalog); seven with Project Delivery's
  // Projects Overview (#2316 phase 1c) until that module left (hotcrm#3214).
  it('the app ships six dashboards, one of them Sales Activity', () => {
    expect(DASHBOARD_LABELS).toHaveLength(6);
    expect(DASHBOARD_LABELS).toContain('Sales Activity');
  });

  it('the report library is exactly ten, and none of them is a contract report', () => {
    expect(REPORT_LABELS).toHaveLength(10);
    expect(REPORT_LABELS.filter((l) => /contract/i.test(l))).toEqual([]);
  });

  // Eleven with Project Delivery's project_financials and time_utilization
  // (#2316 phase 1c); nine since that module left (hotcrm#3214).
  it('nine datasets, and none of them reads crm_contract', () => {
    expect(DATASET_LIST).toHaveLength(9);
    expect(DATASET_LIST.map((d) => d.object as string)).not.toContain('crm_contract');
  });

  it('the navigation groups are Analytics and Reports, and no group is called Insights (#3260)', () => {
    const labels = GROUPS.map((g) => g.label as string);
    expect(labels).toContain('Analytics');
    expect(labels).not.toContain('Insights');
    expect(ANALYTICS_CHILDREN).toEqual(['Sales Performance', 'Forecasts', 'Sales Activity', 'All Reports']);
    // The Sales app's reports are behind All Reports (#3304); Service and
    // Marketing keep a Reports group with an entry each.
    expect(REPORTS_GROUP?.label).toBe('Reports');
    expect(REPORTS_CHILDREN.length).toBeGreaterThan(0);
    expect(REPORTS_CHILDREN.filter((l) => !REPORT_LABELS.includes(l))).toEqual([]);
  });

  it('carries no navigation label matching any name the page calls a phantom', () => {
    expect(PHANTOMS.filter((n) => ALL_NAV_LABELS.includes(n))).toEqual([]);
  });

  it('Pipeline by Stage is a tile title and a chart title, and no report answers to it', () => {
    const title = pipelineByStageWidget({ x: 0, y: 0, w: 6, h: 4 }).title;
    expect(title).toBe('Pipeline by Stage');
    // The chart title is an inline locale map since #2524 (the report
    // translation has no `chart` slot); its English entry is the tile's title.
    expect((OpportunitiesByStageReport.chart?.title as Record<string, string>)?.en).toBe(title);
    expect(REPORT_LABELS).not.toContain(title);
  });

  it('the sales-skills page the landing page links to exists', () => {
    // #976 reported this link as dangling. It is not: #589 / PR #611 renamed
    // the LINK TEXT (Sales Copilot -> Sales Skills) and the target page has
    // been there throughout. Pinned so a future page move turns this red
    // instead of quietly re-creating the link the issue expected to find.
    for (const suffix of ['', '.zh-Hans', '.zh-Hant']) {
      expect(existsSync(join(DOCS_ROOT, `(intelligence)/ai-copilot/sales-copilot${suffix}.mdx`))).toBe(true);
    }
  });
});
