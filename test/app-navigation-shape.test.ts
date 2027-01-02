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
import { packageStacks } from '../objectstack.composition';
import composedStack, { servedApp, localePacks } from './helpers/composed-stack';

/** The sets a persona's position declares (`permissionSets`, #2200): what a holder of it is granted. */
const SETS: Record<string, AnyRec> = Object.fromEntries(
  [SalesRepProfile, SalesManagerProfile, ServiceAgentProfile, MarketingUserProfile].map((s) => [s.name, s]),
);
const setsOf = (position: string): AnyRec[] =>
  (CrmPositions.find((p) => p.name === position)?.permissionSets ?? []).map((name) => SETS[name]!);

/**
 * The Sales menu, and the rules under it.
 *
 *  1. **The menu itself** (#3304): 4 groups and their entries, in the order the
 *     maintainer settled, read as served. What each persona is shown of it is
 *     `app-navigation-audience.test.ts`.
 *  2. **Each destination once** (#1259). The same object had surfaced again and
 *     again through its own saved views, a row at a time, each addition
 *     defensible on its own. No two entries open the same destination, and an
 *     object has one entry. Opportunities is the one pair, named below.
 *
 * #1259 also kept a floor here, one exemplar of every kind of nav item, and
 * #2073 one entry per report. #3304 retired both for this menu: it has no
 * `component` entry, and its reports are behind All Reports.
 */

type AnyRec = Record<string, any>;

const NAV = ((CrmApp as AnyRec).navigation ?? []) as AnyRec[];

/** A `visible` gate's CEL source: `P\`…\`` authors an envelope, a literal stays itself. */
const sourceOf = (v: unknown): unknown => (v && typeof v === 'object' ? (v as AnyRec).source : v);

/** Every non-group node, depth-first. Groups are containers, not destinations. */
const leavesOf = (nodes: AnyRec[]): AnyRec[] =>
  nodes.flatMap((n) => (n.type === 'group' ? leavesOf((n.children ?? []) as AnyRec[]) : [n]));
const LEAVES = leavesOf(NAV);
/** The same, with what the packages contribute folded in. */
const SERVED_LEAVES = leavesOf((servedApp((CrmApp as AnyRec).name).navigation ?? []) as AnyRec[]);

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

describe('the app navigation opens each destination once (#1259)', () => {
  it('the walk finds a real navigation tree', () => {
    // Guard the guard: a walk that yields nothing would pass the rest.
    expect(NAV.length, 'the app declares no navigation').toBeGreaterThan(3);
    expect(SERVED_LEAVES.length, 'the served tree adds the contributed entries').toBeGreaterThan(LEAVES.length);
  });

  it('no two entries open the same destination', () => {
    const seen = new Map<string, string>();
    const bad: string[] = [];
    for (const n of SERVED_LEAVES) {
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

  it('every object has one entry; Opportunities has two, and no member is shown both', () => {
    const byObject = new Map<string, string[]>();
    for (const n of SERVED_LEAVES) {
      if (n.type !== 'object') continue;
      const key = String(n.objectName);
      byObject.set(key, [...(byObject.get(key) ?? []), n.id as string]);
    }
    expect([...byObject].filter(([, ids]) => ids.length > 1)).toEqual([['crm_opportunity', ['nav_deals_rep', 'nav_opportunity']]]);
    const [rep, all] = ['nav_deals_rep', 'nav_opportunity'].map((id) => LEAVES.find((n) => n.id === id)!);
    expect(rep!.label).toBe(all!.label);
    // The second asks the first's own question, negated.
    expect(String(sourceOf(all!.visible)).startsWith(`!(${String(sourceOf(rep!.visible))}) && `)).toBe(true);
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
  // Measured on 18.0.0-next.1: without the gate a service agent was offered
  // them and each answered "You don't have access". `requiredPermissions`
  // cannot say this: the server reads it as capability names (see
  // `crm.app.ts`). Since #2268 the question carries the two service positions.
  const SERVICE = ' && !("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)';

  it('these entries of the Sales app carry a gate, and no other does', () => {
    const gates = SERVED_LEAVES.filter((n) => n.visible !== undefined).map((n) => [n.id, sourceOf(n.visible)]);
    expect(gates).toEqual([
      ['nav_home', `current_user.can("crm_opportunity", "read") && !("crm_sales_rep" in current_user.positions)${SERVICE}`],
      ['nav_deals_rep', '"crm_sales_rep" in current_user.positions'],
      ['nav_opportunity', `!("crm_sales_rep" in current_user.positions)${SERVICE}`],
      ['nav_sales_dashboard', `current_user.can("crm_opportunity", "read")${SERVICE}`],
      // Whoever maintains the prices (#3304).
      ['nav_price_book', 'current_user.can("crm_price_book", "edit")'],
    ]);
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

describe('the Sales app lists its reports behind All Reports; the module apps keep an entry per report (#2073 item 1, #3304)', () => {
  const REPORTS = ((composedStack as AnyRec).reports ?? []) as AnyRec[];
  const DATASETS = new Map(
    (((composedStack as AnyRec).datasets ?? []) as AnyRec[]).map((d) => [d.name as string, d]),
  );
  const APPS = ['crm_service', 'crm_marketing', 'crm_o2c'];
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

  it('the Sales app has one report entry, which names no report and so opens the app\'s list', () => {
    expect(SERVED_LEAVES.filter((n) => n.type === 'report')).toEqual([
      expect.objectContaining({ id: 'nav_all_reports', label: 'All Reports' }),
    ]);
    expect(SERVED_LEAVES.find((n) => n.id === 'nav_all_reports')).not.toHaveProperty('reportName');
    // What that list holds: the reports the app's own package ships.
    const app = (packageStacks as AnyRec[]).find((s) => s.manifest?.id === 'app.objectstack.hotcrm');
    expect(((app?.reports ?? []) as AnyRec[]).map((r) => r.name).sort()).toEqual([
      'accounts_by_industry_type', 'customer_churn_signals', 'lead_inflow_by_month_source', 'opportunities_by_stage',
      'opportunity_funnel_owner_stage', 'pipeline_coverage_by_quarter', 'won_opportunities_by_owner',
    ]);
  });

  it('the module apps offer these reports, each once', () => {
    expect(ENTRIES_BY_APP.map(({ app, entries }) => [app, entries.map(({ n }) => n.reportName)])).toEqual([
      ['crm_service', ['cases_by_status_priority', 'sla_performance', 'cases_opened_by_day_priority', 'customer_churn_signals']],
      ['crm_marketing', ['lead_inflow_by_month_source']],
      ['crm_o2c', []],
    ]);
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
      // A case report also asks that the member is not a sales rep (#2244);
      // `app-navigation-audience.test.ts` pins who that hides.
      const asked = /^current_user\.can\("(\w+)", "read"\)(?: && !\("crm_sales_rep" in current_user\.positions\))?$/.exec(String(sourceOf(n.visible)))?.[1];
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
        ...CASES, 'customer_churn_signals', 'lead_inflow_by_month_source',
      ]);
    }
    expect(shown(MarketingUserProfile)).toEqual(ALL.filter((name) => !CASES.includes(name)));
  });
});

describe('the Sales menu: 4 groups, Sales open and the rest closed (#3304)', () => {
  // The maintainer's table, read AS SERVED, each package's entries folded into
  // the group it fills. A disabled module leaves its anchor empty, and the
  // console shows no empty group (#2315).
  const SERVED = (servedApp((CrmApp as AnyRec).name).navigation ?? []) as AnyRec[];

  it('holds exactly these entries, in this order', () => {
    expect(SERVED.map((n) => [
      n.label,
      n.type === 'group' ? n.expanded : 'entry',
      ((n.children ?? []) as AnyRec[]).map((c) => `${c.id}: ${c.label}`),
    ])).toEqual([
      ['Home', 'entry', []],
      ['Sales', true, [
        'nav_lead: Leads', 'nav_account: Accounts', 'nav_contact: Contacts',
        'nav_deals_rep: Opportunities', 'nav_opportunity: Opportunities',
        'nav_sales_order: Orders', 'nav_contract: Contracts', 'nav_quote: Quotes',
        'nav_my_tasks: My Tasks', 'nav_my_calendar: My Calendar',
      ]],
      ['Invoicing and Collection', false, ['nav_billing_milestones: Payment Plans', 'nav_my_invoice_requests: Invoice Requests']],
      ['Analytics', false, [
        'nav_sales_dashboard: Sales Performance', 'nav_forecast: Forecasts',
        'nav_activity_dashboard: Sales Activity', 'nav_all_reports: All Reports',
      ]],
      ['More', false, [
        'nav_help_manual: User Manual', 'nav_help_admin: Admin Manual',
        'nav_price_book: Price Books', 'nav_product: Products',
      ]],
    ]);
    expect(SERVED_LEAVES.find((n) => n.id === 'nav_my_invoice_requests')).toMatchObject({ viewName: 'my_invoice_requests' });
  });

  it.each(['zh-CN', 'es-ES', 'ja-JP'])('every group and entry has a label in %s, and the two Opportunities share theirs', (locale) => {
    const nav = (localePacks.find(([l]) => l === locale)?.[1]?.apps?.[(CrmApp as AnyRec).name]?.navigation ?? {}) as AnyRec;
    const ids = [...SERVED, ...SERVED_LEAVES].map((n) => String(n.id));
    expect([...new Set(ids)].filter((id) => !nav[id]?.label)).toEqual([]);
    expect(nav.nav_deals_rep).toEqual(nav.nav_opportunity);
    // No label outlives its entry: the boot refuses one.
    expect(Object.keys(nav).filter((id) => !ids.includes(id))).toEqual([]);
  });

  it('what left the menu is still there: the dashboards, the views and the manuals', () => {
    const names = (key: string): string[] => (((composedStack as AnyRec)[key] ?? []) as AnyRec[]).map((d) => String(d.name));
    expect(names('dashboards')).toEqual(expect.arrayContaining(['crm_overview_dashboard', 'product_catalog_dashboard']));
    expect(names('books')).toEqual(expect.arrayContaining(['crm_revenue_manual', 'crm_o2c_manual']));
    const views = (object: string): string[] => ((composedStack as AnyRec).views as AnyRec[])
      .flatMap((v) => Object.values((v.listViews ?? {}) as AnyRec) as AnyRec[])
      .filter((lv) => lv.data?.object === object)
      .map((lv) => String(lv.name));
    expect(views('crm_lead')).toContain('my_leads');
    expect(views('crm_invoice_request')).toContain('invoice_requests_to_approve');
    expect(views('crm_invoice_reversal')).toContain('my_invoice_reversals');
    expect(views('crm_knowledge_article')).toContain('published_articles');
  });
});

describe("each persona's landing is its home (#2060 item 5, #2740)", () => {
  // The console opens an app on the first entry of its `landing` that holds
  // for the member, and otherwise on the first entry the member is SHOWN
  // (objectui#12426). The ruled homes: rep → their own open deals (the app's `landing`,
  // #2740), manager / admin / marketing user → Executive Overview (first),
  // service agent / manager → the service module's dashboard. Measured per
  // persona in a browser by the PRs that made them (their bodies have the
  // tables); these are the source facts that measurement rests on, and
  // `app-navigation-audience.test.ts` asks them of booted personas.
  const SERVED = (servedApp((CrmApp as AnyRec).name).navigation ?? []) as AnyRec[];

  it('a rep\'s landing is declared: the app\'s one landing entry opens My Open Deals for the rep position (#2740)', () => {
    const landing = ((CrmApp as AnyRec).landing ?? []) as AnyRec[];
    expect(landing.map((e) => [e.item, sourceOf(e.visible)])).toEqual([
      ['nav_deals_rep', '"crm_sales_rep" in current_user.positions'],
    ]);
    expect(LEAVES.find((n) => n.id === 'nav_deals_rep')).toMatchObject({
      type: 'object', objectName: 'crm_opportunity', viewName: 'my_open_deals',
    });
    // The served app carries it: the console reads the served tree.
    expect(((servedApp((CrmApp as AnyRec).name).landing ?? []) as AnyRec[]).map((e) => e.item)).toEqual(['nav_deals_rep']);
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
