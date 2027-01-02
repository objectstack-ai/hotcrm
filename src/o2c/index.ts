// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineStack, type ObjectStackDefinition, type ObjectStackDefinitionInput } from '@objectstack/spec';

import { O2cApp } from './apps/index.js';
import { CrmO2cManual } from './books/index.js';
import { ContractAccountExtensions, SalesOrderExtensions } from './extensions/index.js';
import { CancelInvoiceRequestAction, RequestInvoiceAction, CompleteInvoicingAction, CopyOrderLinesAction, FinanceCancelInvoiceRequestAction, RecordPaymentAction, RegisterInvoiceAction, RegisterRedReversalAction, RequestRedReversalAction, SubmitInvoiceRequestAction, VoidInvoiceAction } from './actions/index.js';
import { BillingMilestoneRecordPaymentFlow, BillingMilestoneRequestInvoiceFlow, InvoiceRegisteredNoticeFlow, InvoiceRequestApprovalFlow, InvoiceRequestRedReversalFlow, InvoiceReversalApprovalFlow, InvoiceReversalRegisteredNoticeFlow, InvoiceVoidFlow, ContractValuePlanStepFlow, SalesOrderAmountPlanStepFlow, SalesOrderCancelledPlanTrimFlow, SalesOrderCancelledNoticeFlow, SalesOrderConfirmedPlanStepFlow, SalesOrderContractFillFlow, SalesOrderStatusRequestCheckFlow, SalesOrderOwnerFollowFlow, ContractOwnerFollowFlow, AccountOwnerFollowFlow } from './flows/index.js';
import { InvoiceImportMapping, PaymentImportMapping } from './mappings/index.js';
import { BillingInfo, BillingMilestone, Invoice, InvoiceLine, InvoiceRequest, InvoiceRequestLine, InvoiceReversal, Payment } from './objects/index.js';
import { billingInfoHook, billingMilestoneHook, invoiceHook, invoiceLineHook, invoiceRequestHook, invoiceRequestLineHook, invoiceReversalHook, paymentHook } from './objects/hooks.js';
import { O2cEmailTemplates } from './email-templates/index.js';
import { O2cTranslations } from './translations/index.js';
import { O2cFlowStepTranslations } from './translations/flow-steps.js';
import { withFlowStepEnglish } from '../sales/translations/_flow-step-english.js';
import { BillingInfoViews, BillingMilestoneViews, InvoiceRequestViews, InvoiceReversalViews, InvoiceViews, PaymentViews } from './views/index.js';

/**
 * This package's hooks, for the artifact-wide sweeps (`allHooks` in
 * `objectstack.composition.ts`) — see `serviceHooks` in
 * `src/service/index.ts` for the arrangement. Every one attaches to a module
 * object (ADR-0130 R4).
 */
export const o2cHooks = [billingInfoHook, billingMilestoneHook, invoiceHook, invoiceLineHook, paymentHook, invoiceRequestHook, invoiceRequestLineHook, invoiceReversalHook].flat();

/**
 * This package's flows — see {@link o2cHooks}: the one that passes an order's
 * contract, set after the rows were saved, to the order's rows (hotcrm#2724),
 * and the two that give a confirmed order a payment plan step and keep a lone
 * step at the order's total (hotcrm#2806), and the one that trims the plan of
 * a cancelled order (hotcrm#2829). Each starts on the app package's
 * `crm_sales_order`, along this manifest's dependency on it; see each flow's
 * own note. The last is the screen flow Record Payment opens on a payment
 * plan step (hotcrm#2947), on this module's own `crm_billing_milestone`.
 * The invoice request's approval (hotcrm#3057), and the notice to its
 * requester when an invoice is registered against it (hotcrm#3060). Request
 * Red Reversal and the red reversal request's approval (hotcrm#3059), and the
 * notice to its requester when the red invoice is registered (hotcrm#3077).
 * The contract's own plan following a changed contract value, on the app
 * package's `crm_contract` (hotcrm#3094). The Void button's save on an issued
 * paper invoice (hotcrm#3141).
 */
export const o2cFlows = [SalesOrderContractFillFlow, SalesOrderConfirmedPlanStepFlow, SalesOrderAmountPlanStepFlow, SalesOrderCancelledPlanTrimFlow, SalesOrderCancelledNoticeFlow, SalesOrderStatusRequestCheckFlow, BillingMilestoneRecordPaymentFlow, BillingMilestoneRequestInvoiceFlow, InvoiceRequestApprovalFlow, InvoiceRegisteredNoticeFlow, InvoiceRequestRedReversalFlow, InvoiceReversalApprovalFlow, InvoiceReversalRegisteredNoticeFlow, ContractValuePlanStepFlow, InvoiceVoidFlow, SalesOrderOwnerFollowFlow, ContractOwnerFollowFlow, AccountOwnerFollowFlow];

/**
 * `app.objectstack.hotcrm.o2c` — the ORDER TO CASH module (「订单与回款」) of
 * this artifact (REQ-0007, `docs/architecture/order-to-cash-module-plan.md`).
 *
 * A `type: 'module'` package shipped inside the one HotCRM artifact, as
 * `src/revenue/` and `src/marketing/` are, and switched on or off per tenant
 * through the platform's package disable — the plan's *Recorded 2026-11-05*
 * section, which supersedes the 2026-10-26 "born standalone" line: on 18.3.0
 * a separately built app cannot hold a lookup or master-detail into a HotCRM
 * object (`object-reference-unknown`), and the collection plan, invoices and
 * payments are master-details of `crm_contract`.
 *
 * Phase 1a (#2315) ships the module's own three objects — the collection plan
 * (`crm_billing_milestone`), `crm_invoice` and `crm_payment` — with their
 * hooks, views, import mappings, translations and manual. Their grants are
 * rows in the app package's permission sets (ADR-0130 addendum, 2026-09-02),
 * finance's in the app's `ar_accountant` set. Phase 1b (#2416) adds the
 * contract and account totals through `objectExtensions`
 * (`./extensions/`), on 18.4.0, which carries objectstack#30303 and #30304.
 * Since hotcrm#2465 the module declares its own app, Order to Cash, where
 * finance works; the Sales app keeps only the collection plan.
 *
 * Packaged exactly as `src/service/index.ts` is; that file carries the
 * reasoning for `namespace`, `dependencies`, the absent `i18n` and the
 * artifact's version.
 */
/**
 * What the composition hands this package: its seed families, cut out of the
 * artifact's ordered union (`O2cSeedData` in `objectstack.composition.ts`,
 * #2529).
 */
export type HotCrmO2cCollections = Pick<ObjectStackDefinitionInput, 'data'>;

export const createHotCrmO2cStack = (
  collections: HotCrmO2cCollections = {},
): ObjectStackDefinition => defineStack({
  manifest: {
    id: 'app.objectstack.hotcrm.o2c',
    name: 'HotCRM Order to Cash',
    // The app package's namespace, deliberately (ADR-0130 D1).
    namespace: 'crm',
    // The ARTIFACT's version (ADR-0130 D6) — `test/docs-declared-versions.test.ts`
    // holds it, and the range below, to the app package's.
    version: '7.2.0',
    type: 'module',
    description: 'HotCRM order-to-cash module — the collection plan, invoice and payment status on a contract.',
    engines: { protocol: '^19.0.0' },
    // The App package this module extends, and nothing else
    // (`module-split-plan.md` item 10: one dependency level).
    dependencies: { 'app.objectstack.hotcrm': '^7.2.0' },

    /**
     * The module's seam into the Sales app (rule R2). Finance works in this
     * module's own app (`./apps/o2c.app.ts`, hotcrm#2465); the Sales app keeps
     * what the reps and managers write — the collection plan, the invoice
     * requests and the red reversal requests — in its closed Invoicing and
     * Collection group (hotcrm#3260): the app keeps the
     * `group_collection_plan` anchor (`src/sales/apps/crm.app.ts`) with no
     * children of its own, and this module fills it. The manual stays under
     * the Sales app's *Help* group too, for those who write them. All leave
     * with the module, as the app does.
     */
    navigationContributions: [
      {
        app: 'crm_enterprise',
        group: 'group_collection_plan',
        priority: 50,
        items: [
          { id: 'nav_billing_milestones', type: 'object', objectName: 'crm_billing_milestone', label: 'Payment Plans', icon: 'flag' },
          // The rep's invoice requests and the manager's approvals
          // (hotcrm#3054), beside Payment Plans since hotcrm#3260. They were
          // under My Work so that two objects of this module's green never
          // met (`test/object-colours.test.ts`, #2733); the design of #3260
          // gathers the module's entries in one closed group, so Payment
          // Plans and My Invoice Requests meet, and that test names the pair
          // as an allowed neighbour (AGENTS.md rule 11). An invoice request
          // waiting for a manager is in the manager's Inbox, which stays open
          // in My Work (measured, hotcrm#3260).
          { id: 'nav_my_invoice_requests', type: 'object', objectName: 'crm_invoice_request', viewName: 'my_invoice_requests', label: 'My Invoice Requests', icon: 'file-text' },
          { id: 'nav_invoice_requests_to_approve', type: 'object', objectName: 'crm_invoice_request', viewName: 'invoice_requests_to_approve', label: 'Awaiting My Approval', icon: 'clipboard-check' },
          // The reader's own red reversal requests (hotcrm#3142), as My
          // Invoice Requests. A second object of the module's green right
          // after the invoice requests: the maintainer placed it here, and
          // `test/object-colours.test.ts` names the pair as an allowed
          // neighbour (AGENTS.md rule 11).
          { id: 'nav_my_invoice_reversals', type: 'object', objectName: 'crm_invoice_reversal', viewName: 'my_invoice_reversals', label: 'My Red Reversal Requests', icon: 'undo-2' },
        ],
      },
      {
        app: 'crm_enterprise',
        group: 'group_help',
        priority: 50,
        items: [
          { id: 'nav_help_o2c', type: 'doc', book: 'crm_o2c_manual', label: 'Order to Cash Manual', icon: 'receipt' },
        ],
      },
    ],
  },

  // What THIS package's metadata needs (see `requires` in
  // `src/service/index.ts`): `automation` and `triggers` for the record-change
  // flow (hotcrm#2724).
  requires: ['automation', 'triggers'],

  // Finance's app (hotcrm#2465); see the app's own note.
  apps: [O2cApp],
  // The account's billing info (hotcrm#3052) beside the module's three, and
  // the invoice request with its lines (hotcrm#3054).
  // and the invoice's lines per tax rate (hotcrm#3057), and the red reversal
  // request on an invoice (hotcrm#3059).
  objects: [BillingMilestone, Invoice, Payment, BillingInfo, InvoiceRequest, InvoiceRequestLine, InvoiceLine, InvoiceReversal],
  // The contract's and the account's receivables figures (#2416), and the
  // order's planned, invoiced and received (hotcrm#2560); see each
  // extension's own note.
  objectExtensions: [...ContractAccountExtensions, ...SalesOrderExtensions],
  hooks: o2cHooks,
  flows: o2cFlows,
  // The notices of the invoice request's approval and of a registered
  // invoice (hotcrm#3060), and of the red reversal request's approval and
  // registration (hotcrm#3077), four locales each.
  emailTemplates: O2cEmailTemplates,
  // Record Payment on a payment plan step (hotcrm#2947); the invoice
  // request's steps and Copy from Order Lines (hotcrm#3054).
  actions: [
    RecordPaymentAction,
    RequestInvoiceAction,
    SubmitInvoiceRequestAction,
    CancelInvoiceRequestAction,
    FinanceCancelInvoiceRequestAction,
    CompleteInvoicingAction,
    CopyOrderLinesAction,
    RegisterInvoiceAction,
    // Red reversal on an invoice (hotcrm#3059).
    RequestRedReversalAction,
    RegisterRedReversalAction,
    // Void on an issued paper invoice (hotcrm#3141).
    VoidInvoiceAction,
  ],
  views: [BillingMilestoneViews, InvoiceViews, PaymentViews, BillingInfoViews, InvoiceRequestViews, InvoiceReversalViews],
  mappings: [InvoiceImportMapping, PaymentImportMapping],
  // Its manual (#2315), over `src/o2c/docs/`. See the book's own note.
  books: [CrmO2cManual],
  translations: [O2cTranslations, withFlowStepEnglish(O2cFlowStepTranslations, o2cFlows)],
  // The demo collection plan, invoices and payments (#2529), registered by
  // the package that owns their objects; see `src/o2c/data/o2c.seed.ts`.
  data: collections.data,
});
