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
 * (Executive Overview), Sales Performance, CRM Overview and the four
 * opportunity reports under Reports. A member whose permission sets do not
 * read opportunities got each one as a page of "You don't have access"
 * tiles, one 403 per opportunity query. Object entries are pruned by read
 * access already; dashboard and report entries are not. Home asks one more
 * term (`EXECUTIVE_AUDIENCE`); the other six share `OPPORTUNITY_AUDIENCE`
 * below. (This note was the `READS_OPPORTUNITIES` note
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
 * The read question for the other report entries (#2073 item 1): each asks
 * for read on the object its report's dataset reads. The service module gates
 * its case reports the same way.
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
 * to lands. A rep is not shown it: a rep lands on My Deals, by the app's
 * `landing` (`SALES_REP` below). A rep's grants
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
 * The audience of the six opportunity entries (#2262, #2268: Sales
 * Performance, CRM Overview and the four opportunity reports): everyone who
 * reads opportunities, except the two service personas —
 * `EXECUTIVE_AUDIENCE` above says why they are asked by position. Since #2231
 * the read term alone showed them all six, each scoped to the deals they
 * own. A rep keeps them. ⛔ Do not narrow
 * `crm_user` instead (#2231). The two opportunity object entries ask the
 * position half only (`NOT_SERVICE_STAFF` below); the other object entries
 * (Leads, Accounts…) keep no position term and stay visible to them.
 *
 * Each gate spells the positions out: `P` interpolates a value as a literal,
 * never as an expression, so a sub-predicate cannot be shared by reference.
 * One constant is shared by the six entries instead.
 */
const OPPORTUNITY_AUDIENCE = P`current_user.can("crm_opportunity", "read") && !("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)`;

/**
 * The two opportunity OBJECT entries, Opportunities and My Deals (#2367
 * row 6): everyone but the two service personas, as #2268 did for the
 * opportunity dashboards and reports above. Since #2231 a service persona
 * reads the deals they own through `crm_user`, and they own none, so both
 * lists were always empty for them. Tidying, not a boundary (#2287): the
 * object stays readable by URL, from an account's related list and over
 * REST, exactly as before.
 *
 * No read term: an object entry is pruned by read access already (the note
 * on `OPPORTUNITY_AUDIENCE` above), so the position half is the whole of what
 * this gate adds.
 */
const NOT_SERVICE_STAFF = P`!("crm_service_agent" in current_user.positions) && !("crm_service_manager" in current_user.positions)`;

/**
 * Who lands on My Deals (#2740, the app's `landing` below): the holder of the
 * `crm_sales_rep` position, asked by position for the reason
 * `EXECUTIVE_AUDIENCE` gives. Everyone else lands on the app's first shown
 * entry, which is Home for a manager, an administrator and the marketing user.
 */
const SALES_REP = P`"crm_sales_rep" in current_user.positions`;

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
 * ## One entry per destination, one exemplar per nav-item type (#1259)
 *
 * The sidebar had grown to 7 groups / 31 items, almost entirely through one
 * pattern: the same object surfaced again and again through its own views —
 * `crm_event` had four entries, `crm_opportunity` three — while every list
 * page already carries a view-switcher tab strip that reaches all of them.
 * Those redundant view entries are gone; each removed destination stays one
 * click away on its object's tab strip — which the console builds from the
 * VIEW DESCRIPTORS in `src/<pkg>/views/*.view.ts`: the primary `list` plus every
 * `listViews` entry, one tab each, carrying that view's own `label`. So
 * reachability needs nothing authored; a `listViews` entry is on the strip by
 * existing. What `test/view-references.test.ts` → "every named list view is
 * reachable" holds is the half that CAN dangle — a navigation entry naming a
 * view no view file defines.
 *
 * What is NOT trimmed is the demonstration. This is the exemplar app, and
 * it shows six kinds of nav item — plain `object`, object + `viewName` (a view
 * entry), `dashboard`, `report`, `component`, and `doc` (the *Help* manuals,
 * #2327). **Each of these keeps at least one entry**, because showing an
 * author what each kind looks like is part of what this app is for.
 * `test/app-navigation-shape.test.ts` pins that floor, so a future slimming
 * pass cannot delete the last exemplar of a kind without going red. The
 * `page` kind left the roster with its last entry, the rep's custom home
 * page (#2740): the maintainer's cleanup of HotCRM's custom pages supersedes
 * the floor for it.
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
  //   sales rep                                       → My Deals (this entry)
  //   sales manager · administrator · marketing user → Home (Executive Overview, first)
  //
  // A rep used to land, by order, on a custom home page that came second
  // after Home. The maintainer's cleanup of the custom pages took it out
  // (#2740), and a rep now opens on the deals they own, the My Work entry
  // that lists them.
  landing: [
    { item: 'nav_my_deals', visible: SALES_REP },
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

    // ── The menu (#3260, the stage-1 design's item 7) ─────────────────────────
    //
    // Two groups open — Sales and My Work — and every other group closed:
    // Products, Invoicing and Collection, Analytics, Reports and Help. The
    // sidebar used to open five groups and set several entries per document
    // type in them; the open part is now the everyday records and the
    // member's own queue, and the rest is one click away. Each module still
    // fills its own anchor (Products from revenue, Invoicing and Collection
    // from o2c, Knowledge under Help from service), so a disabled module
    // leaves no empty group: the console shows none (measured, #2315).
    // ⛔ Do not tidy an empty anchor away: the contributed items would land
    // at the app's top level with a `nav_contribution_group_missing` warning.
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
        // No separate "Pipeline" entry: the kanban board is another tab on
        // this same list page — `pipeline_kanban` in
        // `OpportunityViews.listViews`, which the switcher puts on the strip
        // under its own label, *Sales Pipeline* — one click from here and
        // zero clicks further than a second sidebar row. The
        // view-entry exemplar duty this item used to carry now sits with the
        // "My Work" items below, which are all object + `viewName`.
        { id: 'nav_opportunity', type: 'object', objectName: 'crm_opportunity', label: 'Opportunities', icon: 'target', visible: NOT_SERVICE_STAFF },
        // What the customer bought (REQ-0010, #2555). An object entry is
        // pruned by read access, so it shows only to whoever reads orders.
        { id: 'nav_sales_order', type: 'object', objectName: 'crm_sales_order', label: 'Orders',        icon: 'shopping-cart' },
        // Contracts close the sales cycle: quote → signed agreement → renewal.
        // The app's own entry since `crm_contract` moved into this package
        // (`module-split-plan.md` item 11).
        { id: 'nav_contract',    type: 'object', objectName: 'crm_contract',    label: 'Contracts',     icon: 'file-signature' },
        // Quotes follows, contributed by the revenue module
        // (`src/revenue/index.ts`): the app's own navigation may not name
        // another package's object (rule R3), and a contributed item lands
        // after the group's own children (#2270). So the group reads Leads …
        // Orders, Contracts, Quotes, not the design's Quotes-before-Orders.
      ],
    },

    {
      // Everything a rep owes someone. `crm_task` had views, seed data, a
      // recurrence hook and two reminder flows, and no entry point — the only
      // way to see a task was to open the record it hung off.
      id: 'group_work',
      type: 'group',
      label: 'My Work',
      icon: 'list-checks',
      expanded: true,
      // These are ListViews: they list the records themselves, which a
      // dashboard widget (an aggregate over a dataset, ADR-0021) cannot. Both
      // surfaces resolve `{current_user_id}` since objectstack#12230 — the
      // Service dashboard's "My Open Cases by Priority" is the aggregate
      // counterpart of "My Cases" (#510).
      //
      // Every item here is object + `viewName`, which makes this group the
      // app's view-entry exemplar since #1259 retired the "Pipeline" row.
      // The one exception is the approvals Inbox at the bottom — a
      // `component` entry, and the app's only one.
      //
      // No My Leads entry (#3260): the rep's own leads are the `my_leads`
      // tab of the Leads list, one click from Sales.
      children: [
        { id: 'nav_my_tasks', type: 'object', objectName: 'crm_task', viewName: 'my_open_tasks', label: 'My Tasks', icon: 'circle-check' },
        // My Deals stays, for the landing (#3260): a rep lands here (`landing`
        // above), and a landing `item` must name an entry of this app's own
        // navigation (`checkAppLandingItems`), so it cannot open the
        // Opportunities list on the `my_open_deals` tab without this entry.
        // The design's rule: the landing matters more than the count.
        { id: 'nav_my_deals', type: 'object', objectName: 'crm_opportunity', viewName: 'my_open_deals', label: 'My Deals', icon: 'target', visible: NOT_SERVICE_STAFF },
        // #592 — the rep's own calendar: a list of events, so a view, not a
        // dashboard.
        { id: 'nav_my_calendar', type: 'object', objectName: 'crm_event', viewName: 'my_events', label: 'My Calendar', icon: 'calendar-days' },
        // No "All Tasks" entry: "My Tasks" opens the `crm_task` list page,
        // whose tab strip leads with *All Tasks* — `TaskViews.list`, name
        // `all_tasks`. It leads because it is the object's PRIMARY list: the
        // switcher moves the primary to the front of the strip and marks it
        // default, so nothing has to be authored to say so. The whole book is
        // one tab away, and the sidebar keeps one row per object instead of
        // two.
        //
        // ── The approvals Inbox lives here, not in a group of its own (#1259)
        //
        // It used to be the single child of an "Approvals" group. Its content
        // is a personal queue — the things waiting on *you* — which is what
        // this group is; a one-item group next to it was structure without a
        // distinction. Dissolving that group is why this entry moved, not any
        // rule against single-item groups. Approvers work from it, so it stays
        // open (#3260): an invoice request waiting for a manager is in the
        // manager's Inbox (measured on 19.1.0, #3260), which is why Awaiting
        // My Approval moved to Invoicing and Collection.
        //
        // "Inbox" (zh-CN 待我审批) must land somewhere an approver can actually
        // approve. It used to be `type: 'object'` on `sys_approval_request` —
        // the approvals plugin's raw request table, which is read-only: no row
        // actions, no approve/reject, only Share on the record detail. The label
        // promised an action the destination could not perform (#1123).
        //
        // `component` — not `url`. The platform's approval centre is a
        // first-party console surface registered in the ComponentRegistry as
        // `approvals:inbox` (registered by @objectstack/console itself, source
        // `@object-ui/console`, rendering ApprovalsInboxPage) — exactly what the
        // spec documents `component` for: "a first-party UI shipped with the
        // platform — typically admin/setup surfaces that have no row in any data
        // store". `url` is documented as the *external link* type, and taking it
        // would mean hard-coding a console-internal route plus this app's own
        // name (`/apps/crm_enterprise/system/approvals`) into metadata. A
        // `componentRef` instead resolves against the *current* app base, so the
        // entry keeps the user inside HotCRM's shell without naming the app, and
        // a ref that ever stops resolving renders a loud "Component not
        // registered" panel rather than silently bouncing to the console home.
        //
        // The read-only object list is not kept as a second "history" entry: the
        // approval centre already subsumes it — My Pending / Submitted by me /
        // All tabs plus a status filter (Pending / Approved / Rejected /
        // Recalled / Returned for revision) — so a second entry would add a
        // strictly weaker view of the same rows.
        //
        // `requiresObject` is retained: it is a base nav-item field on every
        // item type, so the entry still hides itself on installs where
        // @objectstack/plugin-approvals is absent and no approval exists to act
        // on.
        //
        // There is no "Processes" item either: @objectstack/plugin-approvals
        // registers sys_approval_request / sys_approval_action /
        // sys_approval_approver / sys_approval_delegation — but neither a bare
        // `sys_approval` nor a `sys_approval_process` object exists in any
        // installed plugin (measured on the 17.2.0 rosters),
        // so the old item's requiresObject guard hid it on every install,
        // forever.
        { id: 'nav_approval_requests', type: 'component', componentRef: 'approvals:inbox', label: 'Inbox', icon: 'inbox', requiresObject: 'sys_approval_request' },
      ],
    },

    {
      // The catalogue (#3260): the anchor for the revenue module
      // (`src/revenue/index.ts`), which fills it with Products, Price Books
      // and the Product Catalog dashboard. Closed: reps price from a quote,
      // not from here.
      id: 'group_products',
      type: 'group',
      label: 'Products',
      icon: 'package',
      expanded: false,
      children: [],
    },

    {
      // Invoicing and Collection (#3260; the Collection Plan group of
      // REQ-0007, hotcrm#2465, renamed) — the anchor for the
      // `app.objectstack.hotcrm.o2c` module (`src/o2c/index.ts`), which fills
      // it with the collection plan and the invoice request and red reversal
      // entries the reps and managers write. Invoices and payments live in
      // the module's own Order to Cash app (`src/o2c/apps/`), where finance
      // works. The id stays `group_collection_plan`: it is the seam the
      // module names, and no user reads it.
      id: 'group_collection_plan',
      type: 'group',
      label: 'Invoicing and Collection',
      icon: 'flag',
      expanded: false,
      children: [],
    },

    {
      // Analytics (#3260): the app's dashboards and forecasts in one closed
      // group. It gathers the old Insights group, Sales Performance from
      // Sales, and Sales Activity from the Activity group, which left with
      // its Events entry (events stay a tab of the calendar's list, My
      // Calendar). The id stays `group_insights`; no user reads it.
      id: 'group_insights',
      type: 'group',
      label: 'Analytics',
      icon: 'sparkles',
      expanded: false,
      // The reports this group used to pin moved to Reports below (#2073 item 1).
      children: [
        { id: 'nav_sales_dashboard', type: 'dashboard', dashboardName: 'sales_dashboard', label: 'Sales Performance', icon: 'chart-line', visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_crm_dashboard', type: 'dashboard', dashboardName: 'crm_overview_dashboard', label: 'CRM Overview', icon: 'layout-dashboard', visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_forecast',      type: 'object', objectName: 'crm_forecast',                 label: 'Forecasts',    icon: 'trending-up' },
        // #592 — no dashboard anywhere counted an interaction before this one.
        { id: 'nav_activity_dashboard', type: 'dashboard', dashboardName: 'sales_activity_dashboard', label: 'Sales Activity', icon: 'activity' },
      ],
    },

    {
      // EVERY shipped report, one entry each (#2073 item 1). ⌘K finds a report
      // only through a nav entry: it matches the active app's entries by label
      // and name. Since the 18.1.0 console there is also a report index at
      // `<app>/reports`, which the console links as its own *All reports* row
      // after this tree — not a child of this group, and on screen whether
      // the group is open or not (measured, #2295).
      //
      // The sales reports are declared below. The case reports belong to the
      // service package and sit in the Service app's own Reports group (#2417).
      // `test/app-navigation-shape.test.ts` requires an entry for each report
      // any package registers, in some HotCRM app, so a new report without
      // one goes red.
      //
      // Each entry's label IS its report's own `label`, here and in every
      // locale pack (#2370 row 6): the sidebar said "Pipeline Coverage" and
      // the report page "Pipeline Coverage by Forecast × Quarter", two names
      // for one report. The same test pins the pair.
      //
      // Collapsed on load, like every group below My Work (#3260): opened, it
      // lists one row per report (ten for an administrator, seven for a rep,
      // measured on 18.1.0), which would push everything under it down a
      // screen, and the *All reports* row already reaches every report
      // without a click (#2295).
      id: 'group_reports',
      type: 'group',
      label: 'Reports',
      icon: 'file-chart-column',
      expanded: false,
      children: [
        { id: 'nav_report_opportunities_by_stage', type: 'report', reportName: 'opportunities_by_stage',         label: 'Opportunities by Stage',        icon: 'chart-column',  visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_report_won_by_owner',           type: 'report', reportName: 'won_opportunities_by_owner',     label: 'Won Opportunities by Owner',    icon: 'trophy',        visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_report_pipeline_coverage',      type: 'report', reportName: 'pipeline_coverage_by_quarter',   label: 'Pipeline Coverage by Quarter',  icon: 'columns-3',     visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_report_funnel_by_owner',        type: 'report', reportName: 'opportunity_funnel_owner_stage', label: 'Opportunity Funnel by Owner',   icon: 'funnel',        visible: OPPORTUNITY_AUDIENCE },
        { id: 'nav_report_lead_inflow',            type: 'report', reportName: 'lead_inflow_by_month_source',    label: 'Lead Engagement by Month',      icon: 'trending-up',   visible: READS_LEADS },
        { id: 'nav_report_accounts_by_industry',   type: 'report', reportName: 'accounts_by_industry_type',      label: 'Accounts by Industry and Type', icon: 'building',      visible: READS_ACCOUNTS },
        { id: 'nav_report_churn_signals',          type: 'report', reportName: 'customer_churn_signals',         label: 'Customer Churn Signals',        icon: 'heart-pulse',   visible: READS_ACCOUNTS },
      ],
    },

    {
      // The in-app manuals (#2327, ADR-0046 §6): one `type: 'doc'` entry per
      // book, each opening its book on the first page the member may read.
      //
      // LAST and collapsed on purpose. The order above is the landing of
      // everyone the app's `landing` does not name (the notes above this
      // array), and an entry added after all of it moves no landing;
      // collapsed, it costs the sidebar one row.
      //
      // The entries carry no `visible`: a `doc` entry inherits the book's
      // audience. The Admin Manual is gated on `setup.access`, which
      // administrators hold (`src/sales/books/crm-admin-manual.book.ts`), and
      // the server drops the entry from the tree it serves anyone else. The
      // revenue and o2c modules contribute their manuals here, after these
      // two, and the service module a rep's Knowledge (#3260), so the anchor
      // stays even if a module goes.
      id: 'group_help',
      type: 'group',
      label: 'Help',
      icon: 'circle-help',
      expanded: false,
      children: [
        { id: 'nav_help_manual', type: 'doc', book: 'crm_manual',       label: 'User Manual',  icon: 'book-open' },
        { id: 'nav_help_admin',  type: 'doc', book: 'crm_admin_manual', label: 'Admin Manual', icon: 'shield-check' },
      ],
    },

  ],
});
