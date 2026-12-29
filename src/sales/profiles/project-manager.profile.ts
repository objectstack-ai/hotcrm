// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { O2C_ACCOUNT_FIGURE_FIELDS, O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS } from './_o2c-figures';
import { privateOpportunityPolicy } from './_private-opportunity';
import { PSA_BILLED_ON_FIELDS, PSA_BILLING_FIELDS } from './_psa-grants';
import { EXPENSE_OWN, EXPENSE_REPORT_OWN, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_READ } from './_expense-grants';
import { PRE_DISCOUNT_AMOUNT_FIELDS } from './_pre-discount-amount';
import { READS_COMPANY } from './_company-scope';

/**
 * Project Manager — runs projects in the Project Delivery module (hotcrm#2316,
 * `docs/architecture/psa-module-plan.md`, *Permissions, positions, sharing*).
 * The `crm_project_manager` position distributes it, and the director and PMO
 * positions hold it beside `finance_controller` (`src/sales/sharing/positions.ts`).
 *
 * It lives in the APP package although its grants are on module objects:
 * permission sets stay whole here (ADR-0130 addendum, 2026-09-02).
 *
 *   - `crm_project` — create, read, edit and transfer (Change Owner, #2697);
 *     no View All. A manager reaches the projects they own, the ones they
 *     manage (edit, by the `project_manager_edit` rule) and the ones they are
 *     staffed on (read), and hands over the ones they may edit.
 *     ⛔ No delete: a project with booked hours is closed or cancelled.
 *   - `crm_project_member` — full: staffing is the manager's. A child of the
 *     project, so it needs edit on the project, which the rule above gives.
 *   - `crm_project_task` — full: the plan is the manager's (hotcrm#2545),
 *     written on the projects they own or manage, for the same reason.
 *   - `crm_project_budget`, `crm_project_budget_line` — full: a manager plans
 *     the budget versions and sends them for approval (hotcrm#2547). Children
 *     of the project, written where the manager may edit it; the hooks keep a
 *     sent version's lines and the decisions out of a person's hands.
 *   - `crm_timesheet`, `crm_time_entry`, `crm_expense` — a manager books their
 *     own time and expenses, and edits the ones they approve (the
 *     `*_approver_edit` rules).
 *   - `crm_rate_card` — read, cost included: a manager staffs at a rate.
 *   - `crm_account`, `crm_opportunity` — read, the record scope Own Company
 *     (`_company-scope.ts`, hotcrm#3069), and the contracts with their
 *     account: a project is opened for any customer of the company, from any
 *     of its deals or contracts. The
 *     account's Order to Cash totals, which `crm_user` hides, are field rows
 *     of this set: since protocol 19 View All casts no field vote
 *     (hotcrm#2820, ruling 1 A).
 *   - `crm_sales_order`, `crm_sales_order_line` — read (hotcrm#2561): a
 *     project may name the order it delivers, so the manager picks it and
 *     reads what was sold. Every order, as every contract; the lines open with
 *     their order (`controlled_by_parent`).
 */
const REQUESTED_OVER_UNREAD = 'Requested is the invoice requests in flight, summed; a project manager reads the total beside Invoiced and Uninvoiced, not the requests, which carry the customer\'s billing details (hotcrm#3055).';

export const ProjectManagerProfile = {
  name: 'project_manager',
  label: 'Project Manager',
  description:
    'Delivery: opens and runs projects, staffs them at a rate card, books time and expenses, and reads every account, opportunity, contract and order.',
  // Which HotCRM apps the launcher offers: Project Delivery and Sales.
  // Visibility, not access, as on `sales_rep`; Project Delivery is offered by
  // silence, so disabling the module drops it (objectstack#33648).
  tabPermissions: { crm_service: 'hidden' as const, crm_marketing: 'hidden' as const, crm_o2c: 'hidden' as const },
  objects: {
    crm_project:        { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, allowTransfer: true, readScope: 'own' as const },
    crm_project_member: { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    crm_project_task:   { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    crm_project_budget:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    crm_project_budget_line: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    crm_rate_card:      { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_timesheet:      { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const },
    crm_time_entry:     { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    // Their own expenses and travel requests, as every internal set (hotcrm#2556, hotcrm#2578, `_expense-grants.ts`).
    crm_expense: EXPENSE_OWN,
    crm_expense_report: EXPENSE_REPORT_OWN,
    crm_expense_request: EXPENSE_OWN,
    crm_expense_request_line: EXPENSE_REQUEST_LINE_EDIT,
    crm_expense_standard: EXPENSE_STANDARD_READ, // every standard, read (hotcrm#2616)
    crm_account:        { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_opportunity:    { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_contract:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    crm_sales_order:      { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    crm_sales_order_line: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The contract's and the account's Order to Cash figures sum these, and a
    // set that reads a roll-up reads its source (`os lint`
    // `security-rollup-source-unreadable`). All three are children of the
    // contract this set reads.
    crm_billing_milestone: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_invoice:        { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice.
    crm_invoice_line:   { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_payment:        { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The account's billing info (hotcrm#3052).
    crm_billing_info:   { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    sys_attachment:     { allowCreate: true,  allowRead: true, allowEdit: false, allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_comment:        { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_activity:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
  },
  fields: {
    // Ruling C on hotcrm#2557 names this set a reader of the account's totals.
    ...O2C_ACCOUNT_FIGURE_FIELDS,
    // The account's Requested over invoice requests this set does not read (hotcrm#3060).
    ...O2C_ACCOUNT_QUOTA_OVER_UNREAD_REQUESTS,
    // The project's billing block (hotcrm#2622): this set bills (Prepare
    // Billing), so its holder reads Billed and Not Yet Billed even while also
    // holding `project_member`, which hides them (the #2820 two-role rule).
    ...PSA_BILLING_FIELDS,
    // Billed On on the time entry and the expense, the same rule (hotcrm#2941).
    ...PSA_BILLED_ON_FIELDS,
    // A deal's line total, which this set reads as Amount already (hotcrm#2952).
    ...PRE_DISCOUNT_AMOUNT_FIELDS,
    // The order's and the contract's Requested (hotcrm#3055) sum the invoice
    // requests, which this set does not read: the permissions table on
    // hotcrm#3050 gives requests to sales and finance only, and they carry the
    // customer's tax and bank details. The manager reads the total beside
    // Invoiced and Uninvoiced, never the requests (`os lint`
    // `security-rollup-source-unreadable`, acknowledged here).
    'crm_contract.requested_amount': { readable: true, rollupSourceUnreadableReason: REQUESTED_OVER_UNREAD },
    'crm_sales_order.requested_amount': { readable: true, rollupSourceUnreadableReason: REQUESTED_OVER_UNREAD },
    // The contract's version counts its applied change orders (hotcrm#2809),
    // which this set does not read: a count is the version number the
    // contract shows, nothing of any change order's content.
    'crm_contract.applied_change_count': {
      readable: true,
      rollupSourceUnreadableReason: "The contract's Version counts its applied change orders; the count carries no change order's content (hotcrm#2809).",
    },
  },
  // ADR-0058: this set reads other people's opportunities, so it carries the
  // private-deal row filter with it (`_private-opportunity.ts`, hotcrm#2489):
  // a deal its owner flagged Private stays the owner's.
  rowLevelSecurity: [privateOpportunityPolicy('opportunity_private_owner_only_project_manager')],
};
