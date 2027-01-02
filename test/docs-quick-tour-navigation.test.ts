// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';
import { servedApp } from './helpers/composed-stack';
import { CrmApp } from '../src/sales/apps/crm.app';
import { ExecutiveDashboard } from '../src/sales/dashboards/executive.dashboard';
import { CrmOverviewDashboard } from '../src/sales/dashboards/crm.dashboard';
import { ProductCatalogDashboard } from '../src/revenue/dashboards/product-catalog.dashboard';
import { ServiceDashboard } from '../src/service/dashboards/service.dashboard';
import { ActivityDashboard } from '../src/sales/dashboards/activity.dashboard';
import { SalesManagerProfile } from '../src/sales/profiles/sales-manager.profile';
import { CrmPositions } from '../src/sales/sharing/positions';

/**
 * The quick-tour page's left-nav table, pinned to `src/apps/crm.app.ts` (#960).
 *
 * This is the first table a new user reads, and its entire job is "here is what
 * the sidebar holds". Every one of its eight rows had drifted: four named
 * groups the app does not have (*Products*, *Activities*, *Analytics*, *AI*),
 * three real groups were absent entirely (**My Work**, **Activity**,
 * **Insights**), and the four rows whose group did exist each dropped items or
 * spelled a label the app never shows (*Knowledge Base* for **Knowledge**,
 * *Campaign Members* / *Approval Requests* / *Action History* for items that
 * exist nowhere).
 *
 * Nothing caught it: `os validate` and `pnpm lint` walk authored metadata and
 * never open `content/docs`, so — as with the service-index guard in
 * `docs-service-index-analytics.test.ts` (#948) — the check has to live where
 * the claim lives. Prose that enumerates an IA goes stale the first time the IA
 * moves, which is exactly what happened here.
 *
 * The rules below are two-directional, and the page's typography carries the
 * distinction:
 *
 *  - **bold** is reserved for names the app really carries. Every bold Latin run
 *    in the section must resolve to a navigation label or to the dashboard the
 *    pinned Home entry opens. (Bold runs containing CJK are the locale prose's
 *    own emphasis and are skipped — product names stay English in every locale,
 *    the same convention `docs-dashboard-tiles.test.ts` leans on.)
 *  - *italic* is reserved for a name the product does NOT carry, the spelling
 *    #927 / PR #932 established. Every retired name must still be named in
 *    italics — the convention is to say where a reader's name really lives, not
 *    to delete it silently — and no phantom may ever appear in bold.
 *  - exists ⇒ listed: the table's rows are compared against the served
 *    navigation (`CrmApp.navigation` plus the module contributions, see `tourOf`)
 *    group-for-group, child-for-child, in source order. Add a nav item without
 *    touching the tour and this file goes red at PR time, in all three locales.
 *
 * ## The app's own name is part of the assertion set (#998)
 *
 * The rules above pinned every name INSIDE the app and left the app's name
 * itself unguarded, and that is exactly where the next drift landed: 22 doc
 * pages called this app *Enterprise CRM*, a spelling `src/` has never carried
 * anywhere — `CrmApp.label`, all four locale bundles, the build artifact and the
 * marketplace manifest all say **HotCRM**. It looks like a hand-rearranged
 * reading of the identifier `crm_enterprise`. The name even survived a full
 * round of navigation rewrites (#927 / #938 / #943 / #963 / #976) because it was
 * never the thing under review.
 *
 * This file could not see it twice over: the guarded block STARTED at the line
 * naming the app, so the app-launcher list one paragraph above it was outside
 * every rule, and the occurrence inside the block was not bold, so the
 * "bold must be a real name" rule passed over it.
 *
 * Both holes are closed by deriving the app's name from `CrmApp.label` rather
 * than writing it down here:
 *
 *  - the block's `start` marker is built from the label, so renaming the app in
 *    `src/` fails as "block start not found" until the pages are re-taken;
 *  - each page's app-launcher bullet ({@link PAGES}`.launcher`) must name the
 *    app by exactly `CrmApp.label`;
 *  - the label joins {@link ALLOWED_BOLD}, so the page may bold it like any
 *    other real name.
 */

type AnyRec = Record<string, any>;

/**
 * ## Three apps since #2417, four since #2465
 *
 * The one menu became three apps: the Sales app (`crm_enterprise`, its name
 * read from `CrmApp.label` and never written down here, #998), the Service app
 * and the Marketing app. Order to Cash, finance's, made four (#2465).
 * The page gives each its own guarded block (`Inside <label>,` up to the next
 * block or `## `), and every rule below runs once per app against that app's
 * served tree ({@link TOUR_APPS}). The Sales block keeps the retired-name
 * list; the bold rule accepts any name any of the three apps carries.
 */

/**
 * The sidebar AS SERVED — `CrmApp.navigation` with every package's
 * `navigationContributions` folded in by the platform (`servedApp()`), because
 * that is what "here is what the sidebar holds" means. The service module
 * contributes seven entries into three of the app's groups; a contributed item
 * lands after the group's own children, which is why *My Cases* is the last
 * row of *My Work* and the case reports close *Reports*.
 */
// Two entries may share a label for two audiences that never meet (the rep's
// *Opportunities* and everyone else's, #3304): a reader sees one, so it counts once.
const childLabels = (g: AnyRec): string[] => [
  ...new Set(((g.children ?? []) as AnyRec[]).map((c) => c.label as string)),
];

/** One app's served sidebar, cut the way the tour describes it. */
const tourOf = (name: string) => {
  const app = servedApp(name);
  const nav = (app.navigation ?? []) as AnyRec[];
  // A group with no served entry is not drawn — the console renders no empty
  // group (measured for `group_order_to_cash`, #2315, before its module
  // contributed an item) — so the tour, which says what the sidebar shows, leaves
  // such a group out until something fills it.
  const groups = nav.filter((n) => n.type === 'group' && ((n.children ?? []) as AnyRec[]).length > 0);
  const pinned = nav.filter((n) => n.type !== 'group');
  return {
    name,
    label: app.label as string,
    nav,
    groups,
    pinned,
    groupLabels: groups.map((g) => g.label as string),
    /** Groups that do NOT set `expanded: true` — `GroupNavItemSchema.expanded` defaults to false. */
    collapsed: groups.filter((g) => g.expanded !== true).map((g) => g.label as string),
    expanded: groups.filter((g) => g.expanded === true).map((g) => g.label as string),
    labels: [
      ...pinned.map((p) => p.label as string),
      ...groups.map((g) => g.label as string),
      ...groups.flatMap(childLabels),
    ],
  };
};

/** the Sales app first: the block that keeps the retired-name list. */
const TOUR_APPS = [(CrmApp as AnyRec).name as string, 'crm_service', 'crm_marketing', 'crm_o2c'].map(tourOf);
const SALES = TOUR_APPS[0]!;

const GROUPS = SALES.groups;
const PINNED = SALES.pinned;
const GROUP_LABELS: string[] = SALES.groupLabels;
const COLLAPSED: string[] = SALES.collapsed;
const EXPANDED: string[] = SALES.expanded;
/** Every label any of the three apps carries. */
const ALL_NAV_LABELS: string[] = TOUR_APPS.flatMap((t) => t.labels);

const ALLOWED_BOLD = new Set<string>([
  ...ALL_NAV_LABELS,
  ExecutiveDashboard.label as string,
  // Real dashboards that left the menu (#3304): the page says where they open.
  CrmOverviewDashboard.label as string,
  ProductCatalogDashboard.label as string,
  // The platform home page's own sidebar entry, where approvals wait.
  'Approvals',
  ...TOUR_APPS.map((t) => t.label),
]);

/**
 * Names the old table carried that resolve to no navigation label anywhere.
 * Each must be named in italics and must never be bolded.
 */
const PHANTOMS = [
  'Activities',
  // *Analytics* left this list in #3260: it is a real group now. The three
  // groups it and the design's other closed groups replaced, and the two
  // entries that left the menu, took its place (#3260): each is re-pointed
  // in italics, never bolded.
  'Insights',
  'Activity',
  'Collection Plan',
  'My Leads',
  'Events',
  'AI',
  'Copilot',
  'Knowledge Bases',
  'Knowledge Base',
  'Campaign Members',
  'Approval Requests',
  'Action History',
  'Dashboards',
  // *Reports* left this list in #2073 item 1: it is a real group now, holding
  // every shipped report, so the page bolds it like any other group.
  //
  // #1259 retired these four sidebar rows. Every one of their destinations is
  // still shipping — as a tab on the list page of the object it belongs to —
  // so the page owes the reader a re-point, not a deletion. Listing them here
  // is what forces that: each must stay named in italics, and none may ever be
  // bolded again while it is not a navigation label.
  'Pipeline',
  'Calendar',
  'Interaction History',
  'All Tasks',
] as const;

/**
 * Names the old table used as a GROUP that are real only as an ITEM. Each must
 * be named in italics (as the non-existent group) and may also appear in bold
 * (as the real item), so they are exempt from the never-bold rule.
 *
 * *Approvals* WAS a group until #1259 dissolved it — its single child,
 * **Inbox**, is a personal work queue, so it moved to **My Work**. Readers
 * arrive holding the name; the page has to say where it really lives.
 * (*Products* was the other until #3260 made it a real group.)
 */
const RETIRED_GROUP_NAMES = ['Approvals'] as const;

const LOCALES = [
  {
    file: 'content/docs/(start)/getting-started/quick-tour.mdx',
    lang: 'en',
    /** First line of an app's guarded block; the block runs to the next block or `## `. */
    startOf: (label: string) => `Inside ${label},`,
    sep: ', ',
    collapse: /collapsed when the app loads/,
    /** The app-launcher bullet that names an app. */
    launcherOf: (label: string) => `- **${label}** — `,
  },
  {
    file: 'content/docs/(start)/getting-started/quick-tour.zh-Hans.mdx',
    lang: 'zh-Hans',
    startOf: (label: string) => `在 ${label} 内，`,
    sep: '、',
    collapse: /在应用加载时是折叠的/,
    launcherOf: (label: string) => `- **${label}** —— `,
  },
  {
    file: 'content/docs/(start)/getting-started/quick-tour.zh-Hant.mdx',
    lang: 'zh-Hant',
    startOf: (label: string) => `在 ${label} 內，`,
    sep: '、',
    collapse: /在應用載入時是摺疊的/,
    launcherOf: (label: string) => `- **${label}** —— `,
  },
] as const;

/** Every (page, app) pair: one guarded block each. */
const PAGES = LOCALES.flatMap((l) =>
  TOUR_APPS.map((app) => ({
    ...l,
    app,
    start: l.startOf(app.label),
    starts: TOUR_APPS.map((a) => l.startOf(a.label)),
    launcher: l.launcherOf(app.label),
  })),
);

const blockOf = (file: string, start: string, starts: readonly string[] = [start]): string => {
  const lines = readFileSync(join(REPO_ROOT, file), 'utf8').split('\n');
  const from = lines.findIndex((l) => l.startsWith(start));
  expect(from, `${file}: block start '${start}' not found`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(from);
  const end = rest.findIndex((l, i) => i > 0 && (l.startsWith('## ') || starts.some((s) => l.startsWith(s))));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
};

/** Body rows of the block's one markdown table, as trimmed cell arrays. */
const tableRows = (block: string): string[][] =>
  block
    .split('\n')
    .filter((l) => l.trim().startsWith('|'))
    .map((l) =>
      l
        .trim()
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim()),
    )
    .filter((cells) => !cells.every((c) => /^:?-{2,}:?$/.test(c)))
    .slice(1); // drop the header row

/**
 * The CJK range is written as escapes rather than literal characters so this
 * file stays greppable in a repo whose tooling scans it as text.
 */
const CJK = /[\u3400-\u9fff]/;

const boldNames = (block: string): string[] =>
  [...block.matchAll(/\*\*([^*\n]+)\*\*/g)].map((m) => m[1].trim()).filter((s) => !CJK.test(s));

const italicNames = (block: string): string[] =>
  [...block.replace(/\*\*[^*\n]+\*\*/g, '').matchAll(/\*([^*\n]+)\*/g)].map((m) => m[1].trim());

describe('getting-started/quick-tour names the navigation the app really ships (#960)', () => {
  describe.each(PAGES)('$file — $app.name', ({ file, start, starts, sep, collapse, launcher, app }) => {
    const block = () => blockOf(file, start, starts);
    const isSales = app.name === SALES.name;

    it('the app-launcher list calls this app by the label the app ships (#998)', () => {
      const text = readFileSync(join(REPO_ROOT, file), 'utf8');
      expect(
        text.split('\n').some((l) => l.startsWith(launcher)),
        `${file}: the app-launcher list — the very screen a new user opens — has no bullet ` +
          `naming '${app.label}', the label ${app.name} ships; a page that spells it ` +
          'differently is naming an app nobody can find.',
      ).toBe(true);
    });

    it('lists every group, in source order, with exactly its children', () => {
      const rows = tableRows(block());
      expect(
        rows.map((r) => r[0]),
        `${file}: the table's group column must be every ${app.name} group, in source order`,
      ).toEqual(app.groupLabels.map((l) => `**${l}**`));

      app.groups.forEach((g, i) => {
        expect(
          rows[i][1].split(sep).map((s) => s.trim()),
          `${file}: contents of the ${g.label} row`,
        ).toEqual(childLabels(g));
      });
    });

    it('names the pinned top-level entry and the dashboard it opens', () => {
      const text = block();
      app.pinned.forEach((p) => {
        expect(text, `${file}: pinned nav item '${p.label}' is not named`).toContain(
          `**${p.label}**`,
        );
      });
      if (isSales) expect(text).toContain(`**${ExecutiveDashboard.label}**`);
    });

    it('bolds only names the app actually carries', () => {
      const unknown = boldNames(block()).filter((n) => !ALLOWED_BOLD.has(n));
      expect(
        unknown,
        `${file}: bolded name(s) that are not a navigation label or the pinned dashboard's ` +
          'label. Bold is reserved for real names here — a name the app does not carry goes ' +
          'in *italics*.',
      ).toEqual([]);
    });

    it.runIf(isSales)('still names every retired name, in italics, and never in bold', () => {
      const text = block();
      const italics = italicNames(text);
      const bold = boldNames(text);

      const unnamed = [...PHANTOMS, ...RETIRED_GROUP_NAMES].filter((n) => !italics.includes(n));
      expect(
        unnamed,
        `${file}: a name the old table carried was dropped instead of re-pointed. Readers ` +
          'arrive with these names — say where the thing really is, do not delete it silently.',
      ).toEqual([]);

      const promoted = PHANTOMS.filter((n) => bold.includes(n));
      expect(
        promoted,
        `${file}: name(s) the app does not carry, written in bold as if they were real`,
      ).toEqual([]);
    });

    it('says which groups are collapsed when the app loads, and which open themselves', () => {
      const text = block();
      expect(text, `${file}: the default-collapse note is missing`).toMatch(collapse);
      const line = text.split('\n').find((l) => collapse.test(l)) ?? '';
      app.collapsed.forEach((l) =>
        expect(line, `${file}: '${l}' is collapsed on load but the note omits it`).toContain(
          `**${l}**`,
        ),
      );
      app.expanded.forEach((l) =>
        expect(line, `${file}: '${l}' opens itself but the note omits it`).toContain(`**${l}**`),
      );
    });
  });
});

describe('the source facts the quick-tour table now rests on (#960)', () => {
  it('the Sales app has one pinned top-level entry and four groups (#3304)', () => {
    // The rep's custom home page left with #2740; a rep lands on the rep's own
    // open deals by the app's `landing` instead (`app-navigation-shape.test.ts`).
    expect(PINNED.map((p) => p.label)).toEqual(['Home']);
    // Service and Marketing left with #2417, each to an app of its own.
    expect(GROUP_LABELS).toEqual([
      'Sales',
      // What the reps write for finance (#2465, #3260); invoices and payments
      // are in the Order to Cash app.
      'Invoicing and Collection',
      'Analytics',
      // The manuals, and the catalogue the revenue module fills in.
      'More',
    ]);
  });

  it('the Service app opens on Service Overview, the Marketing app on Campaigns (#2417)', () => {
    const [, service, marketing] = TOUR_APPS;
    expect(service!.pinned.map((p) => p.label)).toEqual(['Service Overview']);
    expect(service!.groupLabels).toEqual(['Service', 'Customers', 'My Work', 'Reports', 'Help']);
    expect(marketing!.pinned.map((p) => p.label)).toEqual(['Campaigns']);
    expect(marketing!.groupLabels).toEqual(['Audience', 'My Work', 'Reports', 'Help']);
    for (const t of [service!, marketing!]) expect(t.collapsed, t.name).toEqual(['Reports', 'Help']);
  });

  it('the Order to Cash app opens on Invoices, with Help the one group collapsed (#2465)', () => {
    const o2c = TOUR_APPS[3]!;
    expect(o2c.pinned).toEqual([]);
    expect(o2c.groupLabels).toEqual(['Receivables', 'Invoice Requests', 'Follow-up', 'Orders, Contracts and Accounts', 'My Work', 'Help']);
    expect(childLabels(o2c.groups[0]!)[0]).toBe('Invoices');
    expect(o2c.collapsed).toEqual(['Help']);
  });

  it('Home opens the executive dashboard, not the CRM overview one', () => {
    expect(PINNED[0].type).toBe('dashboard');
    expect(PINNED[0].dashboardName).toBe(ExecutiveDashboard.name);
  });

  it('Sales opens itself; every other group stays collapsed (#2295, #2327, #3304)', () => {
    expect(COLLAPSED).toEqual(['Invoicing and Collection', 'Analytics', 'More']);
    expect(EXPANDED).toEqual(['Sales']);
  });

  it('carries no navigation label matching any name the page calls a phantom', () => {
    const labels = new Set(ALL_NAV_LABELS);
    expect(PHANTOMS.filter((n) => labels.has(n))).toEqual([]);
  });

  it.each(TOUR_APPS.map((t) => [t.name, t] as const))('%s routes crm_task through one group only, and reaches campaign members from no nav item', (_name, t) => {
    const walk = (nodes: AnyRec[]): AnyRec[] =>
      nodes.flatMap((n) => [n, ...walk((n.children ?? []) as AnyRec[])]);
    const all = walk(t.nav);
    expect(all.filter((n) => n.objectName === 'crm_campaign_member')).toEqual([]);

    const taskOwners = t.groups.filter((g) =>
      ((g.children ?? []) as AnyRec[]).some((c) => c.objectName === 'crm_task'),
    ).map((g) => g.label);
    // The Sales app keeps the rep's tasks at the end of Sales (#3304).
    expect(taskOwners).toEqual([t.name === SALES.name ? 'Sales' : 'My Work']);
  });

  it('gives CRM Overview and Product Catalog no entry in any app (#3304)', () => {
    const walk = (nodes: AnyRec[]): AnyRec[] =>
      nodes.flatMap((n) => [n, ...walk((n.children ?? []) as AnyRec[])]);
    const opened = TOUR_APPS.flatMap((t) => walk(t.nav)).map((n) => n.dashboardName);
    expect(opened).toContain(ExecutiveDashboard.name);
    expect(opened).not.toContain(CrmOverviewDashboard.name);
    expect(opened).not.toContain(ProductCatalogDashboard.name);
  });

  it('keeps the labels the page spells verbatim', () => {
    const byId = new Map(
      ((): AnyRec[] => {
        const walk = (nodes: AnyRec[]): AnyRec[] =>
          nodes.flatMap((n) => [n, ...walk((n.children ?? []) as AnyRec[])]);
        return TOUR_APPS.flatMap((t) => walk(t.nav));
      })().map((n) => [n.id as string, n]),
    );
    expect(byId.get('nav_knowledge')?.label).toBe('Knowledge');
    expect(byId.get('nav_service_dashboard')?.label).toBe('Service Overview');
    expect(byId.get('nav_approval_requests')?.label).toBe('Inbox');
    expect(byId.get('nav_product')?.label).toBe('Products');
  });
});

/* ───────────────────────────────────────────────────────────────────────────
 * Section 1 — the landing dashboard (#971)
 * ───────────────────────────────────────────────────────────────────────── */

/**
 * The quick tour's opening section, pinned to the dashboard **Home** really
 * opens (#971).
 *
 * The section described a dashboard that does not exist. Its name came from
 * `crm_overview_dashboard` — a real dashboard, but the one under **Insights**,
 * far down the sidebar (and, until #2295, in a group collapsed on load), so a
 * new user does not land on it. Its five bullets came from three
 * different dashboards: exactly one, **Open Leads**, is a tile on the dashboard
 * `nav_home` actually binds.
 *
 * The rewrite is measured against `ExecutiveDashboard.widgets` at runtime, not
 * against the file's text, and that distinction is the whole reason the issue
 * mis-counted. #971 read the source and listed EIGHT tiles, concluding that no
 * pipeline tile existed on this dashboard — but the tile arrives from the
 * shared factory (`pipelineByStageWidget`, #539), so it carries no inline
 * `title:` literal to grep. The dashboard ships NINE tiles, and **Pipeline by
 * Stage** is one of them; the four locale bundles register it too. So the
 * page's "opportunities in your pipeline" bullet was the one claim that was
 * half-right, and the rewrite says what the tile really measures — open
 * opportunity VALUE per stage, not a count of deals. A count tile does exist,
 * **Active Deals**, and it is on **CRM Overview**.
 *
 * Rules, in both directions, using the typography section 2 already
 * establishes (#960 / PR #968):
 *
 *  - exists ⇒ listed: every widget title on `executive_dashboard` must appear
 *    in the section, so a new tile cannot land while the tour goes stale.
 *  - listed ⇒ exists: every bolded Latin run must resolve to a real widget
 *    title, dashboard label, navigation label, dashboard filter label, or the
 *    permission set the section names. (CJK bold runs are the locale prose's
 *    own emphasis — product names stay English in every locale.)
 *  - a name the reader arrives with is re-pointed, never deleted: the four
 *    retired claims must each still be named, in *italics*, and none may ever
 *    be bolded as if it were real.
 *  - the source side of the negative claims is pinned too. Bind a case or an
 *    activity dataset to either landing-candidate dashboard, add a per-account
 *    ranking, give positions a parent, or take `viewAllRecords` off the sales
 *    manager, and this file goes red — because the prose would then be wrong in
 *    the other direction.
 */

const tileTitles = (d: AnyRec): string[] =>
  ((d.widgets ?? []) as AnyRec[]).map((w) => w.title as string).filter(Boolean);

const EXEC_TILES = tileTitles(ExecutiveDashboard as AnyRec);

/** Dashboard-level filter labels the section names as controls. */
const EXEC_FILTER_LABELS = (((ExecutiveDashboard as AnyRec).globalFilters ?? []) as AnyRec[])
  // `label` is `I18nLabelSchema` — a string OR an inline `{ en, 'zh-CN', … }`
  // locale map (#1822). Every rendered spelling counts as a real name here:
  // the Chinese pages bold what the Chinese UI shows.
  .flatMap((f) => (typeof f.label === 'string' ? [f.label] : Object.values(f.label ?? {})) as string[])
  .filter(Boolean);

const ALLOWED_BOLD_SECTION1 = new Set<string>([
  ...ALL_NAV_LABELS,
  ...TOUR_APPS.map((t) => t.label),
  ...EXEC_TILES,
  ...tileTitles(CrmOverviewDashboard as AnyRec),
  ...tileTitles(ServiceDashboard as AnyRec),
  ...tileTitles(ActivityDashboard as AnyRec),
  ...EXEC_FILTER_LABELS,
  ExecutiveDashboard.label as string,
  CrmOverviewDashboard.label as string,
  SalesManagerProfile.label,
]);

const SECTION1 = [
  {
    file: 'content/docs/(start)/getting-started/quick-tour.mdx',
    lang: 'en',
    heading: '## 1. The home dashboard',
    /** The tile count, stated in prose, must match the dashboard. */
    count: /nine tiles/,
    /** Each retired claim, in the exact spelling the section now italicises. */
    retired: [
      'Cases awaiting your response',
      'Top accounts by pipeline value',
      'Recent activity (last calls, meetings, emails)',
      'Team-level rollups for managers',
    ],
    /** Sentences the rewrite removed. None may come back in any locale. */
    gone: [
      'The first thing you see is the **CRM Overview** dashboard',
      'you also see team-level rollups',
    ],
  },
  {
    file: 'content/docs/(start)/getting-started/quick-tour.zh-Hans.mdx',
    lang: 'zh-Hans',
    heading: '## 1. 主页仪表盘',
    count: /9 个磁贴/,
    retired: [
      '等待你响应的工单',
      '按管道价值排名的顶级客户',
      '近期活动（最近的通话、会议、邮件）',
      '给经理看的团队级汇总',
    ],
    gone: ['你看到的第一个东西是 **CRM Overview** 仪表盘', '如果你是经理，你还会看到团队级汇总'],
  },
  {
    file: 'content/docs/(start)/getting-started/quick-tour.zh-Hant.mdx',
    lang: 'zh-Hant',
    heading: '## 1. 主頁儀表板',
    count: /9 個磁貼/,
    retired: [
      '等待你回應的工單',
      '按管道價值排名的頂級客戶',
      '近期活動（最近的通話、會議、郵件）',
      '給經理看的團隊級彙總',
    ],
    gone: ['你看到的第一個東西是 **CRM Overview** 儀表板', '如果你是經理，你還會看到團隊級彙總'],
  },
] as const;

const sectionOf = (file: string, heading: string): string => {
  const lines = readFileSync(join(REPO_ROOT, file), 'utf8').split('\n');
  const from = lines.findIndex((l) => l.trim() === heading);
  expect(from, `${file}: section heading '${heading}' not found`).toBeGreaterThanOrEqual(0);
  const rest = lines.slice(from);
  const end = rest.findIndex((l, i) => i > 0 && l.startsWith('## '));
  return (end === -1 ? rest : rest.slice(0, end)).join('\n');
};

describe("getting-started/quick-tour describes the dashboard Home really opens (#971)", () => {
  describe.each(SECTION1)('$file', ({ file, heading, count, retired, gone }) => {
    const section = () => sectionOf(file, heading);

    it('names the pinned entry, the dashboard it opens, and every one of its tiles', () => {
      const text = section();
      expect(text, `${file}: the pinned nav entry is not named`).toContain('**Home**');
      expect(text, `${file}: the dashboard Home opens is not named`).toContain(
        `**${ExecutiveDashboard.label}**`,
      );
      const missing = EXEC_TILES.filter((t) => !text.includes(`**${t}**`));
      expect(
        missing,
        `${file}: tile(s) on ${ExecutiveDashboard.name} that the section does not name. A new ` +
          'tile cannot land while the first section a user reads goes stale.',
      ).toEqual([]);
      expect(text, `${file}: the tile count in prose does not match the dashboard`).toMatch(count);
    });

    it('bolds only names the app actually carries', () => {
      const unknown = boldNames(section()).filter((n) => !ALLOWED_BOLD_SECTION1.has(n));
      expect(
        unknown,
        `${file}: bolded name(s) that are not a widget title, dashboard label, navigation ` +
          'label, dashboard filter label, or the permission set named here. Bold is reserved ' +
          'for real names — a name the app does not carry goes in *italics*.',
      ).toEqual([]);
    });

    it('re-points CRM Overview to where it really lives instead of deleting the name', () => {
      const text = section();
      expect(text, `${file}: the name readers arrive with was dropped`).toContain(
        `**${CrmOverviewDashboard.label}**`,
      );
      expect(
        text,
        `${file}: CRM Overview is named but the group it actually sits under is not`,
      ).toContain('**Analytics**');
    });

    it('still names every retired claim, in italics, and never in bold', () => {
      const text = section();
      const italics = italicNames(text);
      const bold = boldNames(text);

      const unnamed = retired.filter((n) => !italics.includes(n));
      expect(
        unnamed,
        `${file}: a claim the section used to make was deleted instead of answered. Readers ` +
          'arrive with these — say where the thing really is, do not drop it silently.',
      ).toEqual([]);

      expect(
        retired.filter((n) => bold.includes(n)),
        `${file}: a claim the app does not support, written in bold as if it were real`,
      ).toEqual([]);

      gone.forEach((s) =>
        expect(text, `${file}: a removed sentence came back: ${s}`).not.toContain(s),
      );
    });
  });
});

describe('the source facts the quick-tour landing section now rests on (#971)', () => {
  it('Home binds the executive dashboard, and that dashboard ships nine tiles', () => {
    expect(PINNED[0].dashboardName).toBe(ExecutiveDashboard.name);
    expect(EXEC_TILES).toEqual([
      'Total Revenue (YTD)',
      'Active Accounts',
      'Total Contacts',
      'Open Leads',
      'Revenue Trend',
      'Revenue by Industry',
      'Pipeline by Stage',
      'New Accounts',
      'Accounts by Industry',
    ]);
  });

  it('counts the pipeline tile that arrives from the shared factory, which no title grep finds', () => {
    // #971 read `executive.dashboard.ts` and found eight `title:` literals, so it
    // reported that the dashboard carries no pipeline tile. `pipeline_by_stage`
    // comes from `pipelineByStageWidget` (#539) and has no inline literal —
    // it is the ninth tile, and it is the reason the "opportunities in your
    // pipeline" bullet was half-right rather than simply wrong.
    const inlineTitles = (readFileSync(
      join(REPO_ROOT, 'src/sales/dashboards/executive.dashboard.ts'),
      'utf8',
    ).match(/title: '/g) ?? []).length;
    expect(inlineTitles).toBe(EXEC_TILES.length - 1);
    expect(EXEC_TILES).toContain('Pipeline by Stage');
  });

  it('binds no case or activity dataset on either dashboard a reader might land on', () => {
    const datasets = (d: AnyRec): string[] => [
      ...new Set(((d.widgets ?? []) as AnyRec[]).map((w) => w.dataset as string).filter(Boolean)),
    ];
    expect(datasets(ExecutiveDashboard as AnyRec).sort()).toEqual([
      'account_metrics',
      'contact_metrics',
      'lead_metrics',
      'opportunity_metrics',
    ]);
    expect(datasets(CrmOverviewDashboard as AnyRec).sort()).toEqual([
      'opportunity_metrics',
    ]);
    // The tiles the section re-points to, on the dashboards that do carry them.
    expect(datasets(ServiceDashboard as AnyRec)).toContain('case_metrics');
    expect(datasets(ActivityDashboard as AnyRec)).toContain('event_metrics');
  });

  it('ranks nothing by individual account on either dashboard', () => {
    const dims = (d: AnyRec): string[] => [
      ...new Set(
        ((d.widgets ?? []) as AnyRec[]).flatMap((w) => (w.dimensions ?? []) as string[]),
      ),
    ].sort();
    // Pinned as exact sets: adding any dimension here must force a re-read of the
    // "top accounts by pipeline value is not a tile" claim, in all three locales.
    expect(dims(ExecutiveDashboard as AnyRec)).toEqual([
      'account_industry',
      'close_date',
      'created_at',
      'industry',
      'stage',
    ]);
    // No `close_date`: CRM Overview's revenue trend moved to Executive
    // Overview, its one home (#2370 row 2).
    expect(dims(CrmOverviewDashboard as AnyRec)).toEqual([
      'lead_source',
      'owner',
      'stage',
    ]);
  });

  it('keeps positions flat and the sales manager across the company, as the section says', () => {
    expect(CrmPositions.filter((p) => 'parent' in p || 'parentRole' in p)).toEqual([]);
    (['crm_lead', 'crm_account', 'crm_opportunity'] as const).forEach((o) =>
      expect(
        (SalesManagerProfile.objects as AnyRec)[o]?.readScope,
        `sales_manager must read every ${o} of the company for "org-wide totals, not a team slice" to hold`,
      ).toBe('company'),
    );
  });
});
