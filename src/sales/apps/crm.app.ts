// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';
import { App } from '@objectstack/spec/ui';

// The brand mark, inlined as a `data:` URI of `assets/icon.svg` (#2051), so it
// travels inside the published artifact. The path it replaces,
// `/runtime/assets/icon.svg` (#731), resolves only under `objectstack serve`
// run from this repo — the CLI's `createRuntimeAssetsPlugin` mounts the
// project's `assets/` there. A hosted install runs the artifact, which carried
// the path but not the file, and its runtime mounts no `/runtime/assets/`: the
// logo answered 404 on every hosted environment. The SVG's own bytes, with only
// `%`, `#` and line breaks percent-encoded: a raw `#` would start a URL fragment
// and a raw newline is stripped by the URL parser. `assets/icon.svg` stays the
// single source — `test/app-branding-icon.test.ts` decodes this URI as a browser
// does and requires the file's exact bytes back, so edit the file, then this.
export const HOTCRM_ICON =
  'data:image/svg+xml,' +
  '<svg width="256" height="256" viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="HotCRM">%0A' +
  '  <rect x="16" y="16" width="224" height="224" rx="56" fill="%23EA580C"/>%0A' +
  '  <path d="M76 64h40v52h24V64h40v128h-40v-52h-24v52H76z" fill="%23FFFFFF"/>%0A' +
  '</svg>%0A';

/**
 * The gate on the entries built on `crm_opportunity` (#2060 item 5): Home
 * (Executive Overview) and Sales Performance. A member whose permission sets
 * do not read opportunities got each one as a page of "You don't have access"
 * tiles, one 403 per opportunity query. Object entries are pruned by read
 * access already; dashboard entries are not. Home asks one more term
 * (`EXECUTIVE_AUDIENCE`); Sales Performance asks `OPPORTUNITY_AUDIENCE` below. (This note was the `READS_OPPORTUNITIES` note
 * until #2268 retired that constant; `src/service/index.ts` cites it by that
 * name.)
 *
 * `visible`, not `requiredPermissions` — measured on 18.0.0-next.1: the server
 * keeps an entry only when the caller's permission sets grant every
 * `requiredPermissions` entry as a CAPABILITY (`systemPermissions`), so
 * `['crm_opportunity:read']` hid the entry from every user, the admin
 * included, and a capability of our own would be a grant change. This asks
 * the effective object permission itself.
 *
 * Sales Activity (1 of 13 tiles) stays open: it works without opportunity
 * read. Since objectui#12426 (in the 18.0.0-next.2 console) the gate moves the
 * landing too: with no `landing` entry for them, the console opens an app on
 * the first entry the member is SHOWN, not the first one served.
 *
 * Two dashboards stay open to the marketing user, measured on 18.2.0 (#2338
 * item 1). Sales Activity carries no gate: every member reads their own events
 * and tasks through `crm_user`, so its tiles answer, and the zeros a marketer
 * sees are their own activity, not a refusal. Sales Performance refuses that
 * member 1 of its 15 tiles, Quota Attainment by Rep (`forecast_metrics`; the
 * set grants no `crm_forecast`), and is kept open like Customer Churn Signals
 * below rather than hidden for one tile. No tile can be gated on read here: a
 * widget's `requiresObject` asks whether the object is installed (the console
 * filters on the served object list, which `/meta/object` serves whole to the
 * marketing user), and a widget takes no `visible`.
 */

/**
 * The read question of the two report entries this package contributes to the
 * module apps (`src/sales/index.ts`, #2073 item 1): each asks for read on the
 * object its report's dataset reads. This app lists its reports behind one
 * All Reports entry, and the console's list shows each member the reports they
 * may open (#3304).
 *
 * Customer Churn Signals asks for account read only. Three of its four panels
 * read accounts; measured on 18.0.0-next.3, a service agent (accounts, no
 * opportunities) gets those three and a "You don't have access" panel for
 * Recently Lost Opportunities — a working report, kept open like Sales
 * Activity rather than hidden.
 */
export const READS_LEADS = P`current_user.can("crm_lead", "read")`;
export const READS_ACCOUNTS = P`current_user.can("crm_account", "read")`;

/**
 * Executive Overview's audience (#2060 item 5): everyone who reads
 * opportunities, except a sales rep and the two service personas.
 *
 * Home is the app's first entry, so it is where everyone this gate shows it
 * to lands. A rep is not shown it: a rep lands on their own open deals, by the
 * app's `landing` (`SALES_REP` below). A rep's grants
 * are a subset of a manager's on every object, so no `current_user.can(…)`
 * term can tell the two apart: the only candidates are grants a rep happens
 * to lack (`transfer`, `delete`), which say "cannot reassign deals", not "is a
 * rep", and the marketing user lacks them too. What a rep IS, is the holder
 * of the `crm_sales_rep` position (`src/sales/sharing/positions.ts`; it binds the
 * `sales_rep` permission set by name). So the role is asked by position, and
 * the access half stays the same object-permission question as above.
 *
 * The service personas are asked by position for the same reason (#2262).
 * Since #2231 every member holds `crm_user`, the package's `isDefault` set,
 * which reads the member's own opportunities: a service agent and a service
 * manager answer the read question exactly as a manager does, so it no longer
 * keeps Home from them, and they opened the app on Home instead of Service
 * Overview. What they ARE is the holder of the `crm_service_agent` or the
 * `crm_service_manager` position. ⛔ Do not narrow `crm_user` to restore the old
 * answer: #2231 requires a member holding only it to read opportunities.
 *
 * Managers, administrators and the marketing user keep Home first. A member
 * whose positions are unknown evaluates `[]`, so the gate keeps Home for them.
 */
const EXECUTIVE_AUDIENCE = P`current_user.can("crm_opportunity", "read") && !("crm_sales_rep" in current_user.positions) && !("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)`;

/**
 * The audience of Sales Performance (#2262, #2268): everyone who reads
 * opportunities, except the two service personas — `EXECUTIVE_AUDIENCE` above
 * says why they are asked by position. A rep keeps it. ⛔ Do not narrow
 * `crm_user` instead (#2231).
 *
 * Each gate spells the positions out: `P` interpolates a value as a literal,
 * never as an expression.
 */
const OPPORTUNITY_AUDIENCE = P`current_user.can("crm_opportunity", "read") && !("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)`;

/**
 * The holder of the `crm_sales_rep` position, asked by position for the reason
 * `EXECUTIVE_AUDIENCE` gives. Who sees the rep's Opportunities entry, and who
 * lands on it (#2740, the app's `landing` below). Everyone else lands on the
 * app's first shown entry, which is Home for a manager, an administrator and
 * the marketing user.
 */
const SALES_REP = P`"crm_sales_rep" in current_user.positions`;

/**
 * Everyone else's Opportunities entry (#3304). Opportunities is two entries
 * with one label, because an entry opens one view: a rep's opens the deals they
 * own, this one opens all deals. The first term is the negation of `SALES_REP`
 * itself, so no member is ever shown both, and one who holds the rep position
 * beside another one gets the rep's.
 *
 * The other two terms keep the two service personas out, as before (#2367
 * row 6): they read the deals they own through `crm_user` (#2231) and own
 * none, so the list was always empty for them. Tidying, not a boundary
 * (#2287): the object stays readable by URL, from an account's related list
 * and over REST. No read term: an object entry is pruned by read access
 * already.
 */
const ALL_DEALS_AUDIENCE = {
  dialect: 'cel' as const,
  source: `!(${SALES_REP.source}) && !("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)`,
};

/**
 * the Sales app — navigation.
 *
 * One of three HotCRM apps since #2417: this one (the app package's, and the
 * only one an app package may declare, ADR-0019 D3), the Service app
 * (`src/service/apps/`) and the Marketing app (`src/marketing/apps/`), each the
 * short menu of one function over the same data, switched from the console's
 * launcher. Each member's permission sets hide the apps that are not theirs
 * (`tabPermissions`, `src/sales/profiles/`); there is no per-position default
 * app, so `/_console/` opens the launcher (ruling Q2 B on #2417).
 *
 * Intentionally narrow. The app sells one story: "the CRM that rewrites
 * itself when your business changes," and `content/docs/(start)/whats-new.mdx`
 * promises a nav "a new user can find their way around in 30 seconds." Since
 * #2417 that holds per app: the three trees together carry the exemplars below,
 * and each app keeps one entry per destination.
 *
 * ## One entry per destination (#1259, #3304)
 *
 * The maintainer's menu of #3304: a rep is shown 4 groups and 17 entries, in
 * place of 7 groups and 33 that held several things twice. An object has one
 * entry here; its other views are tabs of its list, which the console builds
 * from the view descriptors in `src/<pkg>/views/*.view.ts`, so a `listViews`
 * entry is on the strip by existing. Every report is behind All Reports, and
 * what waits for a member's approval is in the desktop's Approvals. An entry
 * that left the menu left only the menu: its dashboard, report, view or manual
 * is still there, and no permission changed.
 *
 * `test/app-navigation-shape.test.ts` pins the menu, as served, and
 * `test/app-navigation-audience.test.ts` what each persona is shown of it.
 *
 * Personalisation rides the platform's pin + recent mechanisms rather than
 * pre-materialising every possible entry for every user.
 */
export const CrmApp = App.create({
  // The name stays `crm_enterprise` (#2417): the console routes an app by its
  // package id and accepts its name as an alias, so every bookmark of the one
  // HotCRM app keeps opening this one. A renamed app's old address ends on
  // "This app can't be opened" with no redirect (measured on 18.3.0).
  name: 'crm_enterprise',
  label: 'Sales',
  // `handshake`, not `briefcase`: the Project Delivery app draws a briefcase (#2666).
  icon: 'handshake',
  // ADR-0063 §1/§2 — `defaultAgent` is a surface binding, not a custom-agent
  // slot: the only resolvable values are the two PLATFORM agents, `ask` (data
  // surface) and `build` (authoring surface). HotCRM is a data surface, so it
  // binds `ask`; the app's own AI capability ships as skills (`src/*/skills/`),
  // which attach to the platform agents by `surface` affinity. The app-authored
  // agents this key used to name were retired in #512.
  defaultAgent: 'ask',
  // `logo` and `favicon` are the inlined `HOTCRM_ICON` above (#2051), never a
  // server path: an install serves only what the artifact carries. The console
  // passes each value through untouched — `logo` as the sidebar's `<img src>`,
  // `favicon` as the favicon `link.href` — and a `data:` URI renders in both.
  // `primaryColor` is the icon's tile fill (#2066): the mark and the theme are one orange.
  // This app alone draws the HotCRM mark; the module apps draw their own `icon` (#2666).
  branding: {
    primaryColor: '#EA580C',
    logo: HOTCRM_ICON,
    favicon: HOTCRM_ICON,
  },

  // ── Each persona's landing (#2060 item 5, #2740) ──────────────────────────
  //
  // The console asks these entries in order and opens the first whose
  // `visible` holds for the member and whose `item` the member is shown; when
  // none matches, it opens the first entry the member is shown — after
  // `visible`, `requiredPermissions` and the object-read prune, the gates the
  // sidebar draws with (objectui#12426). The spec refuses an `item` that names
  // no entry of this app's own navigation (`checkAppLandingItems`, since
  // 18.3.0), so a renamed entry cannot leave a rep landing nowhere.
  //
  //   sales rep                                       → their open deals (this entry)
  //   sales manager · administrator · marketing user → Home (Executive Overview, first)
  //
  // A rep used to land, by order, on a custom home page that came second
  // after Home. The maintainer's cleanup of the custom pages took it out
  // (#2740), and a rep now opens on the deals they own, the Opportunities
  // entry only a rep is shown.
  landing: [
    { item: 'nav_deals_rep', visible: SALES_REP },
  ],

  navigation: [
    // ── The order below is the landing of everyone `landing` does not name ──
    //
    // Home comes first and is gated (`EXECUTIVE_AUDIENCE`) to the personas
    // who land on it. The service personas work in the Service app
    // (`src/service/apps/`, #2417), which opens on Service Overview, and their
    // sets hide this app from their launcher. Home stays gated away from them
    // by the position they hold (#2262: since #2231 they read their own
    // opportunities, so the read question alone no longer parts them): one who
    // opens this app by its address lands on Leads, the first entry shown to
    // them.
    //
    // A member who reads NONE of the objects this tree names (no HotCRM grant
    // yet: `crm_user` not accepted on a managed environment, #2231) is never
    // opened on this order. Since objectui#13347 (the 18.1.0 console) the app
    // root sends them to the platform's access page first (objectstack#25338,
    // #2250), so ⛔ no gate here asks "reads anything" and HotCRM authors no
    // access page. `test/app-navigation-audience.test.ts` pins both landings.
    {
      id: 'nav_home',
      type: 'dashboard',
      dashboardName: 'executive_dashboard',
      label: 'Home',
      icon: 'home',
      visible: EXECUTIVE_AUDIENCE,
    },

    // ── The menu (#3304) ──────────────────────────────────────────────────────
    //
    // Sales open; Invoicing and Collection, Analytics and More closed. Three
    // other sources fill these groups, each after the group's own children, in
    // the order of their `priority`: this package's own manifest (My Tasks and
    // My Calendar, `src/sales/index.ts`), revenue (Quotes, Price Books,
    // Products) and o2c (Payment Plans, Invoice Requests). ⛔ Do not tidy an
    // empty anchor away: the console draws no empty group (measured, #2315),
    // and without the anchor its items would land at the app's top level with
    // a `nav_contribution_group_missing` warning.
    {
      id: 'group_sales',
      type: 'group',
      label: 'Sales',
      icon: 'chart-line',
      expanded: true,
      children: [
        { id: 'nav_lead',        type: 'object', objectName: 'crm_lead',        label: 'Leads',         icon: 'user-plus' },
        { id: 'nav_account',     type: 'object', objectName: 'crm_account',     label: 'Accounts',      icon: 'building' },
        { id: 'nav_contact',     type: 'object', objectName: 'crm_contact',     label: 'Contacts',      icon: 'user' },
        // Opportunities, twice by design (#3304; AGENTS.md rule 11, and the
        // pair is named in `test/app-navigation-shape.test.ts`): a rep's, on
        // their own open deals, and everyone else's, on all deals. A member is
        // shown one of them at most (`ALL_DEALS_AUDIENCE`).
        { id: 'nav_deals_rep',   type: 'object', objectName: 'crm_opportunity', viewName: 'my_open_deals', label: 'Opportunities', icon: 'target', visible: SALES_REP },
        { id: 'nav_opportunity', type: 'object', objectName: 'crm_opportunity', label: 'Opportunities', icon: 'target', visible: ALL_DEALS_AUDIENCE },
        // What the customer bought (REQ-0010, #2555). An object entry is
        // pruned by read access, so it shows only to whoever reads orders.
        { id: 'nav_sales_order', type: 'object', objectName: 'crm_sales_order', label: 'Orders',        icon: 'shopping-cart' },
        // Contracts close the sales cycle: quote → signed agreement → renewal.
        { id: 'nav_contract',    type: 'object', objectName: 'crm_contract',    label: 'Contracts',     icon: 'file-signature' },
        // Quotes follows, contributed by the revenue module: the app's own
        // navigation may not name another package's object (rule R3), and a
        // contributed item lands after the group's own children (#2270). Then
        // My Tasks and My Calendar, contributed by this package so that they
        // can stand after Quotes.
      ],
    },

    {
      // Invoicing and Collection (#3260, REQ-0007) — the anchor for the
      // `app.objectstack.hotcrm.o2c` module (`src/o2c/index.ts`). Invoices and
      // payments live in the module's own Order to Cash app (`src/o2c/apps/`),
      // where finance works. The id stays `group_collection_plan`: it is the
      // seam the module names, and no user reads it.
      id: 'group_collection_plan',
      type: 'group',
      label: 'Invoicing and Collection',
      icon: 'flag',
      expanded: false,
      children: [],
    },

    {
      // Analytics (#3260). The id stays `group_insights`; no user reads it.
      id: 'group_insights',
      type: 'group',
      label: 'Analytics',
      icon: 'sparkles',
      expanded: false,
      children: [
        { id: 'nav_sales_dashboard', type: 'dashboard', dashboardName: 'sales_dashboard', label: 'Sales Performance', icon: 'chart-line', visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_forecast',      type: 'object', objectName: 'crm_forecast',                 label: 'Forecasts',    icon: 'trending-up' },
        // #592 — no dashboard anywhere counted an interaction before this one.
        { id: 'nav_activity_dashboard', type: 'dashboard', dashboardName: 'sales_activity_dashboard', label: 'Sales Activity', icon: 'activity' },
        // With no `reportName` a report entry opens the app's own list of
        // reports, which shows each member the ones they may open. So a new
        // report needs no entry here (#3304).
        { id: 'nav_all_reports', type: 'report', label: 'All Reports', icon: 'file-chart-column' },
      ],
    },

    {
      // More (#3304): what a rep opens now and then. Last, so that no entry
      // here is anyone's landing. The manuals first (#2327, ADR-0046 §6), each
      // opening its book on the first page the member may read; then the
      // revenue module's Price Books and Products.
      //
      // The manuals carry no `visible`: a `doc` entry inherits the book's
      // audience. The Admin Manual is gated on `setup.access`, which
      // administrators hold (`src/sales/books/crm-admin-manual.book.ts`), and
      // the server drops the entry from the tree it serves anyone else. The
      // modules' own manuals have no entry here: they open from the help
      // portal, and from their own app where they have one.
      id: 'group_more',
      type: 'group',
      label: 'More',
      icon: 'ellipsis',
      expanded: false,
      children: [
        { id: 'nav_help_manual', type: 'doc', book: 'crm_manual',       label: 'User Manual',  icon: 'book-open' },
        { id: 'nav_help_admin',  type: 'doc', book: 'crm_admin_manual', label: 'Admin Manual', icon: 'shield-check' },
      ],
    },
  ],
});
