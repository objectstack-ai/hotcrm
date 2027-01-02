// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineStack, P, type ObjectStackDefinition, type ObjectStackDefinitionInput } from '@objectstack/spec';

import {
  SubmitQuoteForReviewAction, MarkQuotePresentedAction, AcceptQuoteAction, RejectQuoteAction, ReviseQuoteAction,
  PrintQuoteAction, AddPriceBookProductsAction,
} from './actions/index.js';
import { CrmRevenueManual } from './books/index.js';
import { RevenueEmailTemplates } from './email-templates/index.js';
import { RecordTabPlacements, SalesOrderQuoteExtensions } from './extensions/index.js';
import { ProductCatalogDashboard } from './dashboards/index.js';
import { ProductDataset } from './datasets/index.js';
import {
  PriceBookAddProductsFlow, QuoteAcceptedContractDraftFlow, QuoteAcceptedOrderFlow, QuoteDiscountApprovalFlow,
  QuoteExpirationFlow, QuoteGenerationFlow, WonNetAmountBackfillFlow, OpportunityApprovedAdvanceFlow, QuotePrintStatusSyncFlow,
} from './flows/index.js';
import {
  OpportunityLineItem, PriceBook, PriceBookEntry, Product, Quote, QuoteLineItem,
} from './objects/index.js';
import {
  opportunityLineItemHook, priceBookEntryHook, priceBookHook, productHook, quoteHook, quoteApprovalHook, quoteLineItemHook,
} from './objects/hooks.js';
import { QuotePrintPage } from './pages/index.js';
import { QuoteUnownedSharingRule } from './sharing/index.js';
import { RevenueTranslations } from './translations/index.js';
import { RevenueFlowStepTranslations } from './translations/flow-steps.js';
import { withFlowStepEnglish } from '../sales/translations/_flow-step-english.js';
import { OpportunityLineItemViews, PriceBookViews, ProductViews, QuoteLineItemViews, QuoteViews } from './views/index.js';

/**
 * The collections of this package that the artifact-wide sweeps also read,
 * named once, here — the same arrangement as `src/service/index.ts`'s
 * `serviceHooks` / `serviceFlows`: `objectstack.composition.ts` assembles
 * `allHooks` and `allFlows` out of each package's own list, so this package's
 * half of them is the very array its stack registers. `.flat()` because a
 * `*.hook.ts` may default-export an ARRAY of hooks.
 */
export const revenueHooks = [
  opportunityLineItemHook, priceBookHook, priceBookEntryHook, productHook, quoteHook, quoteApprovalHook, quoteLineItemHook,
].flat();

/**
 * This package's flows — see {@link revenueHooks}.
 *
 * `quote_generation` is launched by an app-package action (`generate_quote`
 * on `crm_opportunity`); the app stack resolves that target through
 * `artifactFlows` (see `src/sales/index.ts`).
 */
export const revenueFlows = [
  PriceBookAddProductsFlow, QuoteExpirationFlow, QuoteGenerationFlow, WonNetAmountBackfillFlow,
  // The discount approval a quote over the line is sent to when submitted (#2751).
  QuoteDiscountApprovalFlow,
  // An accepted quote's two automations (hotcrm#2558), each an administrator's
  // switch: the order ships on, the contract draft ships off. See each flow.
  QuoteAcceptedOrderFlow, QuoteAcceptedContractDraftFlow,
  // An approved large deal with a quote moves to Proposal (hotcrm#3206).
  OpportunityApprovedAdvanceFlow,
  // An opportunity's approval reaches its quotes' Print Status (hotcrm#3209).
  QuotePrintStatusSyncFlow,
];

/** This package's sharing rules — see {@link revenueHooks}. */
export const revenueSharingRules = [QuoteUnownedSharingRule];

/**
 * What this package registers but does not assemble: its seed rows, which the
 * `HOTCRM_COMPOSITION` knob selects at the root (#1361). Under `saas` this is
 * the one package that registers any — the product catalogue is a revenue
 * family. See `seedDataFor` in `objectstack.composition.ts`.
 */
export type HotCrmRevenueCollections = Pick<ObjectStackDefinitionInput, 'data'>;

/**
 * `app.objectstack.hotcrm.revenue` — the REVENUE module of this artifact
 * (ADR-0130 D4, `module-split-plan.md` decision 5): the unit ADR-0130 §1.3(c)
 * says must be sellable on its own.
 *
 * It owns `crm_product`, `crm_price_book`, `crm_price_book_entry`,
 * `crm_opportunity_line_item`, `crm_quote` and `crm_quote_line_item`, and the
 * items authored against them: their hooks and views, the quote-generation
 * and quote-expiry flows, the `product_metrics` dataset, the quote
 * notification template and their seed rows. `crm_contract` and everything authored against it — hook, views, the
 * three contract flows, the `payment_terms` option list, the two contract
 * notification templates and the contract seed rows — moved to the app
 * package (`module-split-plan.md` item 11): the contract references only
 * app-package objects, and O2C and PSA hang off it, so it lives where every
 * add-on can reach it in one dependency level. The quote-accepted contract
 * draft (`quote_accepted_contract_draft`) is now a write along this module's
 * edge into the app package.
 *
 * One of them is reached from the app package: `quote_generation` (see
 * {@link revenueFlows}). `product_metrics` is read by this module's own
 * Product Catalog dashboard (#2436); the app's CRM Overview bound it until
 * objectstack 18.4.0, which reads a dataset only from inside the reader's
 * dependency closure (objectstack#32929), and the app may not depend on a module.
 *
 * It is packaged exactly as `src/service/index.ts` is, and that file carries
 * the reasoning for each load-bearing property — the app package's
 * `namespace`, `dependencies` as the edge, no `i18n`, and a `requires` of this
 * package's own. What stays in the app package although it reads these
 * objects: the permission sets (whole by the ADR-0130 2026-09-02 addendum)
 * and the opportunity record page that lists quotes and line items.
 *
 * `options.artifactObjects` is the app package's object names, as the app
 * stack is handed the modules' (see `src/sales/index.ts`): this package's one
 * dataset on an app-package object, the accepted quote's link onto its order
 * (`./data/sales-order-quote.seed.ts`, hotcrm#2668), resolves against it. It
 * widens seeds and grants only, and this package declares no grant.
 */
export const createHotCrmRevenueStack = (
  collections: HotCrmRevenueCollections,
  options: { artifactObjects: readonly string[] },
): ObjectStackDefinition => defineStack({
  manifest: {
    id: 'app.objectstack.hotcrm.revenue',
    name: 'HotCRM Revenue',
    // The app package's namespace, deliberately (ADR-0130 D1).
    namespace: 'crm',
    // The ARTIFACT's version (ADR-0130 D6) — `test/docs-declared-versions.test.ts`
    // holds it, and the range below, to the app package's.
    version: '7.2.0',
    type: 'module',
    description: 'HotCRM revenue module — products, price books, opportunity line items and quotes.',
    engines: { protocol: '^19.0.0' },
    // The App package this module extends — and nothing else: the graph is a
    // star (plan decision 5), ⛔ no edge to another module.
    dependencies: { 'app.objectstack.hotcrm': '^7.2.0' },

    /**
     * This module's entries in the Sales app: Quotes in its Sales group, the
     * catalogue in its Products group (#3260), and its manual under Help
     * (below).
     *
     * Rule R3: the app's own `navigation` may not name this package's objects,
     * so the groups stay the app's and this module fills them. A contributed
     * item lands after the group's own children, so Quotes follows Orders and
     * Contracts (#2270) — the same rule that put My Cases last in *My Work*
     * (#1907). Contracts is the app's own entry since `crm_contract` moved
     * there (`module-split-plan.md` item 11). ⛔ No per-item `order` to
     * restore the old position: see the navigation note in
     * `src/service/index.ts`.
     */
    navigationContributions: [
      {
        app: 'crm_enterprise',
        group: 'group_sales',
        priority: 40,
        items: [
          { id: 'nav_quote',    type: 'object', objectName: 'crm_quote',    label: 'Quotes',    icon: 'receipt' },
        ],
      },
      {
        // The catalogue, in the app's closed Products group (#3260). In
        // Sales, not Marketing (#1259): products are the revenue master data
        // every quote line and opportunity line item points at.
        //
        // A deliberate deviation (AGENTS.md rule 11): the sidebar reads
        // Products › Products, a group sharing its label with one of its
        // entries, which the Activity fix of #2060 item 13 ruled out. The
        // repeat is the #3260 design's own wording, kept as the design words
        // it; it awaits the hotlong seat's confirmation. Renaming either
        // label is that seat's call, not a tidy-up.
        app: 'crm_enterprise',
        group: 'group_products',
        priority: 40,
        items: [
          // Price Books first, then Products (#3260; the design lists them the
          // other way round): the group follows My Work, whose last object
          // is My Calendar's events, teal like the products, and the Sales
          // sidebar never sets two objects of one colour side by side
          // (`test/object-colours.test.ts`, #2733). Price Books is amber.
          // The claim holds only for personas who read price books: an
          // object entry is pruned by read access, and a persona without
          // that read sees My Calendar's teal events beside teal Products.
          // The colour test models `visible` gates, not read pruning.
          // The catalogue's prices (#2313). Its entries are reached through
          // their book, as a line item is through its quote.
          { id: 'nav_price_book', type: 'object', objectName: 'crm_price_book', label: 'Price Books', icon: 'book-open' },
          { id: 'nav_product',  type: 'object', objectName: 'crm_product',  label: 'Products',  icon: 'package' },
          // The catalogue's one chart, beside the catalogue (#2436): the module's
          // own dashboard, since the app's CRM Overview cannot read this
          // module's `product_metrics` from 18.4.0 (objectstack#32929).
          // A dashboard entry is not pruned by read access as an object entry
          // is (`src/sales/apps/crm.app.ts`, the `OPPORTUNITY_AUDIENCE` note),
          // so it asks the read its one tile needs.
          { id: 'nav_product_catalog_dashboard', type: 'dashboard', dashboardName: 'product_catalog_dashboard', label: 'Product Catalog', icon: 'chart-bar', visible: P`current_user.can("crm_product", "read")` },
        ],
      },
      // This module's manual, under the app's *Help* group (#2327): the app
      // declares `group_help` last and collapsed, and this entry lands after
      // its two manuals. It leaves with the module, as the book does.
      {
        app: 'crm_enterprise',
        group: 'group_help',
        priority: 40,
        items: [
          { id: 'nav_help_revenue', type: 'doc', book: 'crm_revenue_manual', label: 'Revenue Manual', icon: 'receipt' },
        ],
      },
    ],
  },

  // What THIS package's metadata needs: `automation` and `triggers` for the
  // scheduled quote-expiry flow — each refused by name when deleted — and
  // `analytics` for `product_metrics`, as `src/service/index.ts` declares it
  // for `case_metrics`. Nothing refuses that one when deleted (measured on
  // 18.2.0: validate, lint and build all exit 0 without it); it is declared
  // because the dataset needs it, not because a gate asks. `sharing` for the
  // quote's own sharing rule (hotcrm#3069).
  requires: ['automation', 'triggers', 'analytics', 'sharing'],

  objects: [OpportunityLineItem, PriceBook, PriceBookEntry, Product, Quote, QuoteLineItem],
  // The order's Source Quote (hotcrm#2558), and where the quotes sit among the
  // account's and opportunity's tabs (hotcrm#2742); see each extension's note.
  objectExtensions: [...SalesOrderQuoteExtensions, ...RecordTabPlacements],
  hooks: revenueHooks,
  views: [OpportunityLineItemViews, PriceBookViews, ProductViews, QuoteViews, QuoteLineItemViews],
  // The quote's lifecycle steps (#2366 row 9), authored against `crm_quote`.
  actions: [
    SubmitQuoteForReviewAction, MarkQuotePresentedAction, AcceptQuoteAction, RejectQuoteAction, ReviseQuoteAction,
    // Print Quote (#2312): prints `quote_print_page` through the print door.
    PrintQuoteAction,
    // Add Products (#2318): prices the catalogue in a price book.
    AddPriceBookProductsAction,
  ],
  flows: revenueFlows,
  datasets: [ProductDataset],
  dashboards: [ProductCatalogDashboard],
  emailTemplates: RevenueEmailTemplates,
  // Its manual (#2327), over `src/revenue/docs/`. See the book's own note.
  sharingRules: revenueSharingRules,
  books: [CrmRevenueManual],
  translations: [RevenueTranslations, withFlowStepEnglish(RevenueFlowStepTranslations, revenueFlows)],
  // The quote's print page (#2312), its only authored page: a quote opens on
  // the platform's default record page, since a print page is never the page
  // an object falls back to (objectstack PR #35461, in 19.0.0-next.2; #2740).
  // Print Quote's door, `POST /api/v1/print/records`, is mounted by the app
  // package (`src/sales/index.ts`), which Print Contract needs too (#2317).
  pages: [QuotePrintPage],

  ...collections,
}, { artifactObjects: options.artifactObjects });
