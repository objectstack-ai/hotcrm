// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { CrmApp } from '../src/sales/apps/crm.app';
import { SalesRepProfile } from '../src/sales/profiles/sales-rep.profile';
import { SalesManagerProfile } from '../src/sales/profiles/sales-manager.profile';
import { ServiceAgentProfile } from '../src/sales/profiles/service-agent.profile';
import { MarketingUserProfile } from '../src/sales/profiles/marketing-user.profile';
import { CrmUserProfile } from '../src/sales/profiles/crm-user.profile';
import { CrmPositions } from '../src/sales/sharing/positions';
import { DemoOrgStaffing } from '../src/sales/sharing/demo-staffing';
import composedStack, { servedApp, localePacks } from './helpers/composed-stack';

/** The sets a persona's position declares (`permissionSets`, #2200): what a holder of it is granted. */
const SETS: Record<string, AnyRec> = Object.fromEntries(
  [SalesRepProfile, SalesManagerProfile, ServiceAgentProfile, MarketingUserProfile].map((s) => [s.name, s]),
);
const setsOf = (position: string): AnyRec[] =>
  (CrmPositions.find((p) => p.name === position)?.permissionSets ?? []).map((name) => SETS[name]!);

/**
 * The two standing constraints on `src/apps/crm.app.ts`'s shape (#1259).
 *
 * #1259 cut the sidebar from 7 groups / 31 items back to 6 / 27, and the cut
 * was almost entirely one pattern: the same object surfaced again and again
 * through its own saved views. `crm_event` had four rows — Events, Calendar,
 * Interaction History, My Calendar — while the event list page already carried
 * a tab for every one of them. Nothing noticed it happening. The nav grew a row
 * at a time, each addition defensible on its own, and the only guard on the
 * file compared it against a docs table that was updated in the same commit.
 *
 * So this file guards the two properties that cut rests on, in the two
 * directions they can break:
 *
 *  1. **A FLOOR on variety.** HotCRM is the exemplar app: an author reading it
 *     is reading it to learn what each kind of nav item looks like. The app
 *     shows six kinds and every one of them must keep at least one entry (the
 *     `page` kind left with its last entry, #2740) —
 *     `component` is down to a single exemplar, so the next slimming pass is
 *     one deletion away from removing a demonstration silently. That is the failure this half exists to make loud.
 *
 *  2. **A CEILING on duplication.** No two entries may open the same
 *     destination, and no object may hold more than one plain list entry.
 *     Deliberately NOT "one entry per object": an object legitimately appears
 *     as its own list AND as a personal view under **My Work** (`crm_task` is
 *     Events-shaped in miniature — My Tasks is `my_open_tasks`, the whole book
 *     is the `all` tab on the page that opens). What #1259 removed was the
 *     third and fourth row for the same object, all landing on the same list
 *     page with a different tab preselected. That is what this half forbids.
 *
 * The count itself is not pinned here — `docs-quick-tour-navigation.test.ts`
 * already holds the group-by-group roster against the tour table, and pinning
 * a number twice would mean two files to edit for every legitimate addition.
 * What is pinned here are the properties a number cannot express.
 */

type AnyRec = Record<string, any>;

const NAV = ((CrmApp as AnyRec).navigation ?? []) as AnyRec[];

/** A `visible` gate's CEL source: `P\`…\`` authors an envelope, a literal stays itself. */
const sourceOf = (v: unknown): unknown => (v && typeof v === 'object' ? (v as AnyRec).source : v);

/** Every non-group node, depth-first. Groups are containers, not destinations. */
const LEAVES: AnyRec[] = (() => {
  const walk = (nodes: AnyRec[]): AnyRec[] =>
    nodes.flatMap((n) =>
      n.type === 'group' ? walk((n.children ?? []) as AnyRec[]) : [n],
    );
  return walk(NAV);
})();

/**
 * The kind of surface an entry opens.
 *
 * `type` alone does not separate them: an object entry that pins a `viewName`
 * lands on one saved view rather than on the object's own list, and those two
 * are different things to demonstrate — which is exactly the distinction
 * `docs-sales-index-navigation.test.ts` splits its two bullets on.
 */
const kindOf = (n: AnyRec): string =>
  n.type === 'object' && n.viewName ? 'view' : String(n.type);

/**
 * The six kinds the app is meant to demonstrate — `doc` since the Help manuals (#2327).
 *
 * `page` left the roster with its last entry (#2740): the maintainer's cleanup
 * of HotCRM's custom pages deleted the rep's custom home page, and he
 * confirmed that it supersedes this floor for the `page` kind (「两点确认」,
 * hotcrm#2740 comment 7181610829). A `page` entry added later is unknown to
 * the roster below and goes red: bringing the kind back is a decision, not a
 * side effect.
 */
const REQUIRED_KINDS = ['object', 'view', 'dashboard', 'report', 'component', 'doc'] as const;

describe('the app navigation keeps one exemplar of every nav-item kind (#1259)', () => {
  it('the walk finds a real navigation tree', () => {
    // Guard the guard. Every assertion below reads `LEAVES`, and a walk that
    // stopped yielding nodes — a renamed `children`, a `navigation` key that
    // moved — would make the duplication check pass by checking nothing and
    // the exemplar check fail loudly. Only one of those two is safe to leave
    // implicit, so the roster size is asserted first.
    expect(NAV.length, 'the app declares no navigation').toBeGreaterThan(0);
    expect(LEAVES.length, 'the navigation walk found no leaf entries').toBeGreaterThan(20);
    expect(
      NAV.filter((n) => n.type === 'group').length,
      'the navigation walk found no groups',
    ).toBeGreaterThan(3);
  });

  it.each(REQUIRED_KINDS)('still ships at least one `%s` entry', (kind) => {
    const found = LEAVES.filter((n) => kindOf(n) === kind);
    expect(
      found.map((n) => n.id),
      `no nav item of kind '${kind}' is left. HotCRM is the app authors read to learn what ` +
        `each kind of navigation entry looks like, so the last exemplar of a kind is not an ` +
        `ordinary item: removing it deletes a demonstration. Keep one, or change this rule ` +
        `deliberately rather than as a side effect of slimming the nav.`,
    ).not.toEqual([]);
  });

  it('accounts for every entry — no kind escapes the roster unnoticed', () => {
    // If the spec grows another nav-item type and someone uses it here, that
    // is a new thing to demonstrate and this list has to be a deliberate
    // decision about it, not silence.
    const unknown = LEAVES.filter((n) => !(REQUIRED_KINDS as readonly string[]).includes(kindOf(n)));
    expect(
      unknown.map((n) => `${n.id} (${kindOf(n)})`),
      'navigation entries of a kind this rule does not know about',
    ).toEqual([]);
  });
});

describe('the app navigation opens each destination once (#1259)', () => {
  it('no two entries open the same destination', () => {
    const seen = new Map<string, string>();
    const bad: string[] = [];
    for (const n of LEAVES) {
      const target = [
        kindOf(n),
        n.objectName ?? '',
        n.viewName ?? '',
        n.pageName ?? '',
        n.dashboardName ?? '',
        n.reportName ?? '',
        n.componentRef ?? '',
        n.book ?? '',
        n.doc ?? '',
      ].join('|');
      const owner = seen.get(target);
      if (owner) bad.push(`${n.id} opens the same destination as ${owner}`);
      else seen.set(target, n.id as string);
    }
    expect(bad, `duplicate navigation destinations:\n  ${bad.join('\n  ')}`).toEqual([]);
  });

  it('no object holds more than one plain list entry', () => {
    // A saved-view entry alongside the object's own list is fine and
    // deliberate — that is what **My Work** is. Two entries both landing on
    // the same unfiltered list are not: they differ only in the label, and the
    // second one is the row #1259 was filed about.
    const byObject = new Map<string, string[]>();
    for (const n of LEAVES) {
      if (kindOf(n) !== 'object') continue;
      const key = String(n.objectName);
      byObject.set(key, [...(byObject.get(key) ?? []), n.id as string]);
    }
    const bad = [...byObject.entries()]
      .filter(([, ids]) => ids.length > 1)
      .map(([object, ids]) => `${object}: ${ids.join(', ')}`);
    expect(bad, `objects with more than one plain list entry:\n  ${bad.join('\n  ')}`).toEqual([]);
  });

  it('every saved-view entry names a view, and every plain entry names none', () => {
    // The two halves of `kindOf`. An `object` entry carrying an empty-string
    // `viewName`, or a `view` entry whose `viewName` went missing in a rename,
    // would silently reclassify and could take the last `view` exemplar with
    // it while every other assertion here stayed green.
    const bad = LEAVES.filter((n) => n.type === 'object' && 'viewName' in n && !n.viewName).map(
      (n) => n.id as string,
    );
    expect(bad, `object entries with an empty viewName:\n  ${bad.join('\n  ')}`).toEqual([]);
  });
});

describe('entries built on opportunities are gated on reading them (#2060 item 5)', () => {
  // Measured on 18.0.0-next.1 (PR body has the per-persona tables): without the
  // gate a service agent was offered all five and each answered "You don't have
  // access", one 403 per opportunity query. `requiredPermissions` cannot say
  // this — the server reads it as capability names, and `crm_opportunity:read`
  // hid the entry from every user, the admin included (see `crm.app.ts`).
  // Since #2268 the read question carries the two service positions (#2231
  // let them through it): one gate, `OPPORTUNITY_AUDIENCE`, shared by the six
  // entries below.
  const GATE =
    'current_user.can("crm_opportunity", "read") && !("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)';
  const GATED = [
    'nav_sales_dashboard', 'nav_crm_dashboard',
    'nav_report_opportunities_by_stage', 'nav_report_won_by_owner',
    'nav_report_pipeline_coverage', 'nav_report_funnel_by_owner',
  ];

  it('exactly these entries carry the opportunity gate', () => {
    const gated = LEAVES.filter((n) => sourceOf(n.visible) === GATE).map((n) => n.id);
    expect(gated).toEqual(GATED);
    // Home carries the same question, narrowed further by the rep position
    // (below). Report entries each ask for their own object (the describe
    // after this).
    const other = LEAVES.filter(
      (n) => n.type !== 'report' && n.visible !== undefined && sourceOf(n.visible) !== GATE,
    ).map((n) => n.id);
    expect(other, 'entries gated on something else').toEqual(['nav_home', 'nav_opportunity', 'nav_my_deals']);
    expect(String(sourceOf(NAV[0].visible)), 'nav_home').toMatch(/^current_user\.can\("crm_opportunity", "read"\) && /);
    // The two opportunity OBJECT entries ask the position half alone (#2367
    // row 6): the console prunes an object entry by read access already.
    for (const id of ['nav_opportunity', 'nav_my_deals']) {
      expect(String(sourceOf(LEAVES.find((n) => n.id === id)?.visible)), id).toBe(
        '!("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)',
      );
    }
  });

  it('the read question no longer parts the service personas: every member holds crm_user (#2231)', () => {
    // A position's own sets read opportunities for sales and not for service,
    // but `crm_user` is the package's `isDefault` set, held by every member
    // beside them, and it reads opportunities. So every persona answers the
    // read question yes, and a gate that must part the service personas asks
    // their position (#2262). The booted answer is measured in
    // `app-navigation-audience.test.ts`.
    const own = (position: string) => setsOf(position).some((set) => set.objects?.crm_opportunity?.allowRead === true);
    expect(['crm_sales_rep', 'crm_sales_manager', 'crm_service_agent', 'crm_service_manager'].map(own)).toEqual([true, true, false, false]);
    expect(CrmUserProfile).toMatchObject({ isDefault: true, objects: { crm_opportunity: { allowRead: true } } });
  });

  it('Home is the first entry, and no entry opens a custom page (#2740)', () => {
    expect([NAV[0]?.id, NAV[0]?.dashboardName]).toEqual(['nav_home', 'executive_dashboard']);
    expect(LEAVES.filter((n) => n.type === 'page').map((n) => n.id)).toEqual([]);
  });
});

describe('every shipped report has one entry, under Reports, gated on reading what it reads (#2073 item 1)', () => {
  // A report with no nav entry had no way in but its URL (7 of 10 on
  // 0a8f73d), and ⌘K still finds a report only through a nav entry; the
  // console's own report index (18.1.0) does not change that. The roster is what the two packages REGISTER, so a report added
  // to either without an entry goes red here. The served tree carries the
  // service module's contributed entries (`servedApp`).
  const REPORTS = ((composedStack as AnyRec).reports ?? []) as AnyRec[];
  const DATASETS = new Map(
    (((composedStack as AnyRec).datasets ?? []) as AnyRec[]).map((d) => [d.name as string, d]),
  );
  // Three apps since #2417, four since #2465: a report may have an entry in
  // more than one of them (Customer Churn Signals in Sales and Service, Lead
  // Engagement in Sales and Marketing), never two in the same app.
  const APPS = ['crm_enterprise', 'crm_service', 'crm_marketing', 'crm_o2c'];
  const walk = (nodes: AnyRec[], group?: string): Array<{ n: AnyRec; group?: string }> =>
    nodes.flatMap((n) =>
      n.type === 'group' ? walk((n.children ?? []) as AnyRec[], n.id as string) : [{ n, group }],
    );
  const ENTRIES_BY_APP = APPS.map((app) => ({
    app,
    entries: walk((servedApp(app).navigation ?? []) as AnyRec[]).filter(({ n }) => n.type === 'report'),
  }));
  const ALL_ENTRIES = ENTRIES_BY_APP.flatMap(({ app, entries }) => entries.map((e) => ({ ...e, app })));
  /** One entry per report: the first app that carries it. The gates are the same wherever it appears. */
  const REPORT_ENTRIES = ALL_ENTRIES.filter(
    (e, i) => ALL_ENTRIES.findIndex((o) => o.n.reportName === e.n.reportName) === i,
  );

  /** The objects a report reads: its dataset's, or every block's for a joined report. */
  const objectsOf = (r: AnyRec): string[] =>
    [...new Set(
      [r.dataset, ...((r.blocks ?? []) as AnyRec[]).map((b) => b.dataset)]
        .filter(Boolean)
        .map((name) => DATASETS.get(name as string)?.object as string),
    )];

  it('reads a real roster', () => {
    expect(REPORTS.length, 'no reports registered').toBeGreaterThanOrEqual(10);
    expect(REPORT_ENTRIES.length, 'no report entries in the served navigation').toBeGreaterThan(0);
    for (const r of REPORTS) expect(objectsOf(r).filter(Boolean), r.name).not.toEqual([]);
  });

  it('each registered report has an entry, and never two in one app', () => {
    const bad = REPORTS.flatMap((r) => {
      const counts = ENTRIES_BY_APP.map(({ app, entries }) => [app, entries.filter(({ n }) => n.reportName === r.name).length] as const);
      const total = counts.reduce((sum, [, c]) => sum + c, 0);
      return [
        ...(total === 0 ? [`${r.name}: no entry in any app`] : []),
        ...counts.filter(([, c]) => c > 1).map(([app, c]) => `${r.name}: ${c} entries in ${app}`),
      ];
    });
    expect(bad, `reports without an entry, or with two in one app:\n  ${bad.join('\n  ')}`).toEqual([]);
    // The two shared reports, and where (#2417).
    const appsOf = (report: string) => ALL_ENTRIES.filter(({ n }) => n.reportName === report).map(({ app }) => app);
    expect(appsOf('customer_churn_signals')).toEqual(['crm_enterprise', 'crm_service']);
    expect(appsOf('lead_inflow_by_month_source')).toEqual(['crm_enterprise', 'crm_marketing']);
  });

  // One name per report (#2370 row 6): the sidebar said "Pipeline Coverage"
  // and the report page "Pipeline Coverage by Forecast × Quarter". The entry's
  // label is the report's own, in English and in every locale pack that
  // carries either one.
  it('each entry is labelled with its report\'s own name, in every locale', () => {
    const bad: string[] = [];
    for (const { n } of REPORT_ENTRIES) {
      const report = REPORTS.find((r) => r.name === n.reportName);
      if (n.label !== report?.label) bad.push(`en ${n.id}: "${n.label}" vs report "${report?.label}"`);
    }
    for (const [locale, pack] of localePacks) {
      for (const { n, app } of ALL_ENTRIES) {
        const nav = pack?.apps?.[app]?.navigation ?? {};
        const entry = nav[n.id]?.label;
        const report = pack?.reports?.[n.reportName]?.label;
        if ((entry !== undefined || report !== undefined) && entry !== report) {
          bad.push(`${locale} ${app} ${n.id}: "${entry}" vs report "${report}"`);
        }
      }
    }
    expect(bad, `report entries named differently from their report:\n  ${bad.join('\n  ')}`).toEqual([]);
  });

  it('every report entry is in the Reports group, which each app that offers a report declares collapsed', () => {
    expect(ALL_ENTRIES.filter(({ group }) => group !== 'group_reports').map(({ app, n }) => `${app} ${n.id}`)).toEqual([]);
    // Order to Cash (#2465) ships no report yet,
    // so it declares no Reports group: an empty group is not drawn, and it
    // would only be an anchor.
    expect(ENTRIES_BY_APP.filter(({ entries }) => entries.length === 0).map(({ app }) => app)).toEqual(['crm_o2c']);
    for (const { app } of ENTRIES_BY_APP.filter(({ entries }) => entries.length > 0)) {
      const declared = ((servedApp(app).navigation ?? []) as AnyRec[]).find((n) => n.id === 'group_reports');
      expect(declared, app).toMatchObject({ type: 'group', label: 'Reports', expanded: false });
    }
  });

  it('each entry asks for read on the object its report reads', () => {
    const bad: string[] = [];
    for (const { n } of ALL_ENTRIES) {
      const report = REPORTS.find((r) => r.name === n.reportName);
      // A case report also asks that the member is not a sales rep (#2244),
      // an opportunity report that the member holds neither service position
      // (#2268); `app-navigation-audience.test.ts` pins who that hides.
      const asked = /^current_user\.can\("(\w+)", "read"\)(?: && !\("crm_sales_rep" in current_user\.positions\)| && !\("crm_service_agent" in current_user\.positions\) && !\("crm_service_manager" in current_user\.positions\))?$/.exec(String(sourceOf(n.visible)))?.[1];
      if (!report || !asked || !objectsOf(report).includes(asked)) {
        bad.push(`${n.id}: gate ${JSON.stringify(sourceOf(n.visible))}, report reads ${report ? objectsOf(report).join(' + ') : '?'}`);
      }
    }
    expect(bad, `report entries not gated on what their report reads:\n  ${bad.join('\n  ')}`).toEqual([]);
    // The one report reading two objects asks for the one three of its four
    // panels read: a member without the other gets an access notice on the
    // fourth panel, not a broken page (measured, see `crm.app.ts`).
    expect(
      REPORT_ENTRIES.filter(({ n }) => String(sourceOf(n.visible)).includes('"crm_sales_rep" in current_user.positions')).map(({ n }) => n.id),
      'report entries that also ask the rep position',
    ).toEqual(['nav_report_cases_by_status', 'nav_report_sla', 'nav_report_cases_opened_by_day']);
    expect(
      REPORT_ENTRIES.filter(({ n }) => String(sourceOf(n.visible)).includes('"crm_service_agent" in current_user.positions')).map(({ n }) => n.id),
      'report entries that also ask the service positions',
    ).toEqual([
      'nav_report_opportunities_by_stage', 'nav_report_won_by_owner',
      'nav_report_pipeline_coverage', 'nav_report_funnel_by_owner',
    ]);
    const churn = REPORT_ENTRIES.find(({ n }) => n.reportName === 'customer_churn_signals')?.n;
    expect(sourceOf(churn?.visible)).toBe('current_user.can("crm_account", "read")');
  });

  it('the gates part the personas the way the permission sets say', () => {
    // The read half only: a rep's set reads cases, and the rep position is
    // what hides the case reports from a rep (`app-navigation-audience.test.ts`).
    const shown = (set: AnyRec): string[] =>
      REPORT_ENTRIES.filter(({ n }) => {
        const asked = /"(\w+)"/.exec(String(sourceOf(n.visible)))?.[1] as string;
        return set.objects?.[asked]?.allowRead === true;
      }).map(({ n }) => n.reportName as string);
    const ALL = REPORT_ENTRIES.map(({ n }) => n.reportName as string);
    const CASES = ['cases_by_status_priority', 'sla_performance', 'cases_opened_by_day_priority'];
    expect(shown(SalesRepProfile)).toEqual(ALL);
    expect(shown(SalesManagerProfile)).toEqual(ALL);
    for (const position of ['crm_service_agent', 'crm_service_manager']) {
      expect(setsOf(position).map((set) => set.name), position).toEqual(['service_agent']);
      expect(shown(setsOf(position)[0]!), position).toEqual([
        'lead_inflow_by_month_source', 'accounts_by_industry_type', 'customer_churn_signals', ...CASES,
      ]);
    }
    expect(shown(MarketingUserProfile)).toEqual(ALL.filter((name) => !CASES.includes(name)));
  });
});

describe('the Sales menu: Sales and My Work open, the rest grouped and closed (#3260)', () => {
  // The stage-1 design's item 7, read AS SERVED, each module's entries folded
  // into the group it fills. A disabled module leaves its anchor empty, and
  // the console shows no empty group (#2315).
  const SERVED = (servedApp((CrmApp as AnyRec).name).navigation ?? []) as AnyRec[];
  const ids = (n: AnyRec): string[] => ((n.children ?? []) as AnyRec[]).map((c) => String(c.id));

  it('Home, then two open groups, then five closed ones', () => {
    expect(SERVED.map((n) => [n.id, n.type === 'group' ? n.expanded : 'entry'])).toEqual([
      ['nav_home', 'entry'],
      ['group_sales', true],
      ['group_work', true],
      ['group_products', false],
      ['group_collection_plan', false],
      ['group_insights', false],
      ['group_reports', false],
      ['group_help', false],
    ]);
    expect(SERVED.filter((n) => n.type === 'group').map((n) => n.label)).toEqual([
      'Sales', 'My Work', 'Products', 'Invoicing and Collection', 'Analytics', 'Reports', 'Help',
    ]);
  });

  it('each group holds the entries the design names', () => {
    const group = (id: string): AnyRec => SERVED.find((n) => n.id === id)!;
    expect(ids(group('group_sales'))).toEqual([
      'nav_lead', 'nav_account', 'nav_contact', 'nav_opportunity', 'nav_sales_order', 'nav_contract', 'nav_quote',
    ]);
    // My Deals stays for the rep's landing: a landing names an entry of the
    // app's own navigation (`checkAppLandingItems`), so it cannot open the
    // Opportunities list on that view without one.
    expect(ids(group('group_work'))).toEqual(['nav_my_tasks', 'nav_my_deals', 'nav_my_calendar', 'nav_approval_requests']);
    // Price Books before Products: the colour rule (`src/revenue/index.ts`).
    expect(ids(group('group_products'))).toEqual(['nav_price_book', 'nav_product', 'nav_product_catalog_dashboard']);
    expect(ids(group('group_collection_plan'))).toEqual([
      'nav_billing_milestones', 'nav_my_invoice_requests', 'nav_invoice_requests_to_approve', 'nav_my_invoice_reversals',
    ]);
    expect(ids(group('group_insights'))).toEqual(['nav_sales_dashboard', 'nav_crm_dashboard', 'nav_forecast', 'nav_activity_dashboard']);
    expect(ids(group('group_help')).at(-1)).toBe('nav_knowledge_published');
  });

  it('My Leads and Events leave the menu, and stay views of their lists', () => {
    const all = (nodes: AnyRec[]): string[] => nodes.flatMap((n) => [String(n.id), ...all((n.children ?? []) as AnyRec[])]);
    expect(all(SERVED)).not.toContain('nav_my_leads');
    expect(all(SERVED)).not.toContain('nav_event');
    expect(all(SERVED)).not.toContain('group_activity');
    // The list views on each object, read off the registered view descriptors.
    const views = (object: string): string[] => ((composedStack as AnyRec).views as AnyRec[])
      .flatMap((v) => Object.values((v.listViews ?? {}) as AnyRec) as AnyRec[])
      .filter((lv) => lv.data?.object === object)
      .map((lv) => String(lv.name));
    expect(views('crm_lead')).toContain('my_leads');
    expect(views('crm_event')).toContain('my_events');
  });
});

describe("each persona's landing is its home (#2060 item 5, #2740)", () => {
  // The console opens an app on the first entry of its `landing` that holds
  // for the member, and otherwise on the first entry the member is SHOWN
  // (objectui#12426). The ruled homes: rep → My Deals (the app's `landing`,
  // #2740), manager / admin / marketing user → Executive Overview (first),
  // service agent / manager → the service module's dashboard. Measured per
  // persona in a browser by the PRs that made them (their bodies have the
  // tables); these are the source facts that measurement rests on, and
  // `app-navigation-audience.test.ts` asks them of booted personas.
  const SERVED = (servedApp((CrmApp as AnyRec).name).navigation ?? []) as AnyRec[];

  it('a rep\'s landing is declared: the app\'s one landing entry opens My Deals for the rep position (#2740)', () => {
    const landing = ((CrmApp as AnyRec).landing ?? []) as AnyRec[];
    expect(landing.map((e) => [e.item, sourceOf(e.visible)])).toEqual([
      ['nav_my_deals', '"crm_sales_rep" in current_user.positions'],
    ]);
    expect(LEAVES.find((n) => n.id === 'nav_my_deals')).toMatchObject({
      type: 'object', objectName: 'crm_opportunity', viewName: 'my_open_deals',
    });
    // The served app carries it: the console reads the served tree.
    expect(((servedApp((CrmApp as AnyRec).name).landing ?? []) as AnyRec[]).map((e) => e.item)).toEqual(['nav_my_deals']);
  });

  it('the Sales app opens with Home, then Sales; the Service app opens on its dashboard (#2417)', () => {
    expect(SERVED.slice(0, 2).map((n) => n.id)).toEqual(['nav_home', 'group_sales']);
    // The service personas' home moved with the Service group into the
    // service package's own app, where it is the first entry.
    expect(NAV.find((n) => n.id === 'group_service')).toBeUndefined();
    expect(((servedApp('crm_service').navigation ?? []) as AnyRec[])[0]).toMatchObject({
      id: 'nav_service_dashboard', type: 'dashboard', dashboardName: 'service_dashboard',
    });
  });

  it('Home is the entry a sales rep is not shown, asked by the position a rep holds', () => {
    expect(String(sourceOf(NAV[0].visible))).toMatch(
      /^current_user\.can\("crm_opportunity", "read"\) && !\("crm_sales_rep" in current_user\.positions\)/,
    );
    // The name in the gate is a declared position, the one both demo reps hold
    // and the manager does not, and it declares the rep's permission set.
    expect(CrmPositions.map((p) => p.name)).toContain('crm_sales_rep');
    expect(setsOf('crm_sales_rep')).toEqual([SalesRepProfile]);
    const holds = (key: string) => DemoOrgStaffing.find((m) => m.key === key)?.positions.includes('crm_sales_rep');
    expect(['na_rep', 'eu_rep', 'sales_manager'].map(holds)).toEqual([true, true, false]);
  });

  it('a service persona who opens the Sales app is not shown Home (#2262)', () => {
    // Home refuses both service positions by name: the read question alone
    // lets them through since #2231 (asserted above). Their launcher no longer
    // offers the Sales app (#2417), but its address still opens it, and this
    // gate is what it then shows them.
    for (const n of SERVED.slice(0, 1)) {
      for (const position of ['crm_service_agent', 'crm_service_manager']) {
        expect(String(sourceOf(n.visible)), n.id).toContain(`!("${position}" in current_user.positions)`);
      }
    }
    expect(CrmPositions.map((p) => p.name)).toEqual(expect.arrayContaining(['crm_service_agent', 'crm_service_manager']));
    const holds = (key: string, position: string) => DemoOrgStaffing.find((m) => m.key === key)?.positions.includes(position);
    expect([holds('service_agent', 'crm_service_agent'), holds('service_manager', 'crm_service_manager')]).toEqual([true, true]);
    const readsCases = (position: string) => setsOf(position).some((set) => set.objects?.crm_case?.allowRead === true);
    expect(['crm_service_agent', 'crm_service_manager'].map(readsCases)).toEqual([true, true]);
  });
});
