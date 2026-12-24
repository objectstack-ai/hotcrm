// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { App } from '@objectstack/spec/ui';
import { HOTCRM_ICON } from '../../sales/apps/crm.app';

/**
 * the Order to Cash app (「订单与回款」, hotcrm#2465) — finance's app, declared
 * by the order-to-cash module as the Service and Marketing apps are declared
 * by theirs (an app package may declare one app only, ADR-0019 D3). The
 * maintainer ruled it on 2026-11-15 (option A): finance works here, and the
 * Sales app keeps only the collection plan the reps write. Disabling the
 * module takes the whole app off the launcher, as it does for the Marketing
 * app (measured on 18.3.0, #2417).
 *
 * Who sees it is the app package's permission sets (`tabPermissions`):
 * `ar_accountant` sees this app alone; the rep, service and marketing sets
 * hide it; the manager and the administrators see all four apps.
 *
 * The invoices, payments and collection plan are this package's, so the app
 * opens on them (the console opens an app on the first entry the member is
 * shown). The contracts and accounts they belong to, and the member's own
 * tasks, are the app package's: an app's own `navigation` may not name
 * another package's object (ADR-0130), so those groups are ANCHORS that
 * `src/sales/index.ts` fills through `navigationContributions`.
 */
export const O2cApp = App.create({
  name: 'crm_o2c',
  label: 'Order to Cash',
  description: 'Invoices, payments and the collection plan, with the contracts and accounts they belong to',
  icon: 'receipt',
  defaultAgent: 'ask',
  // The app's mark is its `icon` on a `primaryColor` tile: no `branding.logo`, so the
  // home apps strip and the app switcher tell it from the other HotCRM apps (#2666).
  // `favicon` stays the HotCRM mark; `test/app-marks-distinct.test.ts` holds the six apart.
  branding: {
    primaryColor: '#15803D',
    favicon: HOTCRM_ICON,
  },

  navigation: [
    {
      id: 'group_receivables',
      type: 'group',
      label: 'Receivables',
      icon: 'receipt',
      expanded: true,
      children: [
        { id: 'nav_invoices', type: 'object', objectName: 'crm_invoice', label: 'Invoices', icon: 'receipt' },
        { id: 'nav_payments', type: 'object', objectName: 'crm_payment', label: 'Payments', icon: 'banknote' },
        { id: 'nav_billing_milestones', type: 'object', objectName: 'crm_billing_milestone', label: 'Payment Plans', icon: 'flag' },
        // The accounts' billing info (hotcrm#3052): where finance finds the
        // details still to verify.
        { id: 'nav_billing_info', type: 'object', objectName: 'crm_billing_info', label: 'Billing Info', icon: 'id-card' },
      ],
    },

    {
      // Invoice requests (hotcrm#3054): finance's queues first, then the
      // reader's own and the ones awaiting their approval. Finance's queues
      // (hotcrm#3060, the parent's 「子单 9」): the requests To Invoice, and
      // the billing info still to verify; then the red reversals to register
      // (hotcrm#3075).
      id: 'group_invoice_requests',
      type: 'group',
      label: 'Invoice Requests',
      icon: 'file-text',
      expanded: true,
      children: [
        { id: 'nav_invoice_requests_to_invoice', type: 'object', objectName: 'crm_invoice_request', viewName: 'invoice_requests_to_invoice', label: 'To Invoice', icon: 'file-clock' },
        { id: 'nav_billing_info_to_verify', type: 'object', objectName: 'crm_billing_info', viewName: 'billing_info_to_verify', label: 'Billing Info to Verify', icon: 'id-card' },
        // The approved red reversals whose red invoice is still to register (hotcrm#3075).
        { id: 'nav_reversals_to_register', type: 'object', objectName: 'crm_invoice_reversal', viewName: 'reversals_to_register', label: 'Reversals to Register', icon: 'undo-2' },
        { id: 'nav_invoice_requests', type: 'object', objectName: 'crm_invoice_request', label: 'All Invoice Requests', icon: 'file-text' },
        { id: 'nav_my_invoice_requests', type: 'object', objectName: 'crm_invoice_request', viewName: 'my_invoice_requests', label: 'My Invoice Requests', icon: 'file-user' },
        { id: 'nav_invoice_requests_to_approve', type: 'object', objectName: 'crm_invoice_request', viewName: 'invoice_requests_to_approve', label: 'Awaiting My Approval', icon: 'clipboard-check' },
        // Red reversal requests (hotcrm#3059), made on an invoice.
        { id: 'nav_invoice_reversals', type: 'object', objectName: 'crm_invoice_reversal', label: 'Red Reversal Requests', icon: 'undo-2' },
      ],
    },

    {
      // The module's two working views, each one list away from its object's
      // tab strip: what is past due, and what the plan expects this month.
      id: 'group_follow_up',
      type: 'group',
      label: 'Follow-up',
      icon: 'alarm-clock',
      expanded: true,
      children: [
        // Overdue is measured on the payment plan (the 2026-11-26 ruling,
        // hotcrm#2806): this replaced Overdue Invoices.
        { id: 'nav_overdue_billing_milestones', type: 'object', objectName: 'crm_billing_milestone', viewName: 'overdue_billing_milestones', label: 'Overdue Payment Plans', icon: 'alarm-clock' },
        { id: 'nav_planned_this_month', type: 'object', objectName: 'crm_billing_milestone', viewName: 'planned_this_month', label: 'Planned This Month', icon: 'calendar-days' },
      ],
    },

    // ANCHOR — Orders, Contracts and Accounts, contributed by the app package.
    { id: 'group_customers', type: 'group', label: 'Orders, Contracts and Accounts', icon: 'file-signature', expanded: true, children: [] },

    {
      id: 'group_work',
      type: 'group',
      label: 'My Work',
      icon: 'list-checks',
      expanded: true,
      // My Tasks is contributed by the app package and lands after the Inbox.
      children: [
        { id: 'nav_approval_requests', type: 'component', componentRef: 'approvals:inbox', label: 'Inbox', icon: 'inbox', requiresObject: 'sys_approval_request' },
      ],
    },

    {
      id: 'group_help',
      type: 'group',
      label: 'Help',
      icon: 'circle-help',
      expanded: false,
      children: [
        { id: 'nav_help_o2c', type: 'doc', book: 'crm_o2c_manual', label: 'Order to Cash Manual', icon: 'receipt' },
      ],
    },
  ],
});
