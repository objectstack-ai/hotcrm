// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { INVOICE_REQUEST_FINANCE, INVOICE_REQUEST_READ, INVOICE_REVERSAL_REQUESTER } from './_invoice-request-grants';
import { O2C_ACCOUNT_FIGURE_FIELDS } from './_o2c-figures';
import { PSA_BILLED_ON_FIELDS, PSA_BILLING_FIELDS, PSA_COST_FIELDS } from './_psa-grants';
import { privateOpportunityPolicy } from './_private-opportunity';
import { EXPENSE_OWN_READ_COMPANY, EXPENSE_REPORT_OWN_READ_COMPANY, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_KEEP } from './_expense-grants';
import { PRE_DISCOUNT_AMOUNT_FIELDS } from './_pre-discount-amount';
import { CONTRACT_CHANGE_READ } from './_contract-change-grants';
import { READS_COMPANY } from './_company-scope';

/**
 * Finance Controller — watches delivery cost and margin (hotcrm#2316, plan
 * *Permissions, positions, sharing*). The `crm_finance_controller` position
 * distributes it; the director and PMO positions hold it too.
 *
 *   - Project Delivery — read, the record scope Own Company
 *     (`_company-scope.ts`, hotcrm#3069): projects, timesheets and expenses,
 *     with the staffing, tasks, budgets and entries that follow them.
 *   - `crm_project` — edit, every record: the controller corrects a
 *     project's financial details. ⛔ No create or delete: projects are delivery's. So
 *     not Modify All, which would grant delete (ADR-0049): the edit reach is
 *     the `project_finance_edit_*` shares in `src/psa/sharing/project.sharing.ts`,
 *     to the three positions holding this set.
 *   - `crm_rate_card` — full: the rates are finance's to set.
 *   - `crm_project_budget`, `crm_project_budget_line` — read with the project,
 *     create and edit (hotcrm#2547): finance plans a top-up with the
 *     manager and decides the large ones from the Inbox. No delete, as on
 *     the project. The Approved Budget itself is never typed: it is the
 *     baseline version's total.
 *   - `crm_account`, `crm_opportunity` — read, Own Company; `crm_contract` and
 *     `crm_sales_order` follow the account they hang under.
 *   - `crm_invoice` and its lines — create and edit, ⛔ no delete
 *     (hotcrm#3060, the permissions table on #3050): the controller enters,
 *     corrects and voids invoices as Accounts Receivable does. Invoices are
 *     registered through a request; this is the direct entry the table keeps
 *     for finance (import, catch-up). `crm_billing_info` — create and edit.
 *   - Field rows (protocol 19, where View All casts no field vote): the
 *     account's Order to Cash totals, which `crm_user` hides, and the
 *     project's cost, which `project_member` hides — so a controller who is
 *     also staffed on a project keeps reading it (hotcrm#2820, ruling 1 A).
 */
export const FinanceControllerProfile = {
  name: 'finance_controller',
  label: 'Finance Controller',
  description:
    'Finance: reads the projects of their company with their staffing, time and expenses, edits project budgets, and keeps the rate cards.',
  // Project Delivery, Sales and Order to Cash.
  tabPermissions: { crm_service: 'hidden' as const, crm_marketing: 'hidden' as const },
  objects: {
    crm_project:        { allowCreate: false, allowRead: true, allowEdit: true,  allowDelete: false, ...READS_COMPANY },
    crm_project_member: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_project_task:   { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_project_budget:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_project_budget_line: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_rate_card:      { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: true, modifyAllRecords: true },
    crm_timesheet:      { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_time_entry:     { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // Their own expenses and travel requests, as every internal set (hotcrm#2556, hotcrm#2578, `_expense-grants.ts`).
    crm_expense: EXPENSE_OWN_READ_COMPANY,
    crm_expense_report: EXPENSE_REPORT_OWN_READ_COMPANY,
    crm_expense_request: EXPENSE_OWN_READ_COMPANY,
    crm_expense_request_line: EXPENSE_REQUEST_LINE_EDIT,
    crm_expense_standard: EXPENSE_STANDARD_KEEP, // finance keeps the standards (hotcrm#2616)
    crm_account:        { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_opportunity:    { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_contract:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    crm_contract_change: CONTRACT_CHANGE_READ,
    // Orders (REQ-0010, #2555): read, every record.
    crm_sales_order:      { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    crm_sales_order_line: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The contract's and the account's Order to Cash figures sum these, and a
    // set that reads a roll-up reads its source (`os lint`
    // `security-rollup-source-unreadable`). All three are children of the
    // contract this set reads.
    crm_billing_milestone: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The invoice (hotcrm#3060, the permissions table on #3050, maintainer
    // 2026-12-23): the controller enters and corrects invoices as Accounts
    // Receivable does — create and edit, so also void one and adjust its
    // lines. ⛔ No delete on the invoice and not Modify All (which would grant
    // it): an invoice that should not count is voided or reversed, and stays
    // on record. The invoice is `controlled_by_parent` with
    // `writeRequiresMasterRead`, so this set's read on the company's accounts
    // is enough to write it, as for `ar_accountant`.
    crm_invoice:        { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice: the
    // controller adds, corrects and removes a line while correcting it.
    crm_invoice_line:   { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    crm_payment:        { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The account's billing info (hotcrm#3052). Edit, first granted to tick
    // Verified, which hotcrm#3144 retired; the grant itself is unchanged;
    // create (hotcrm#3060, the permissions table on #3050: every role adds billing info). ⛔ No delete.
    crm_billing_info:   { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The invoice request (hotcrm#3054, `_invoice-request-grants.ts`): read and
    // edit, to cancel one To Invoice and complete its invoicing; lines read.
    crm_invoice_request:   INVOICE_REQUEST_FINANCE,
    crm_invoice_request_line: INVOICE_REQUEST_READ,
    // Red reversal requests (hotcrm#3059).
    crm_invoice_reversal: INVOICE_REVERSAL_REQUESTER,
    sys_attachment:     { allowCreate: true,  allowRead: true, allowEdit: false, allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_comment:        { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_activity:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
  },
  fields: {
    // Ruling 1 A on hotcrm#2820 (comment 7239879200): the account's Order to
    // Cash totals (ruling C, hotcrm#2557, names finance a reader), and the
    // project's cost with the rate card's cost rate still edited.
    ...O2C_ACCOUNT_FIGURE_FIELDS,
    ...PSA_COST_FIELDS,
    // The project's billing block, under the same two-role rule (hotcrm#2622).
    ...PSA_BILLING_FIELDS,
    // Billed On on the time entry and the expense, the same rule (hotcrm#2941).
    ...PSA_BILLED_ON_FIELDS,
    // A deal's line total, which this set reads as Amount already (hotcrm#2952).
    ...PRE_DISCOUNT_AMOUNT_FIELDS,
  },
  // ADR-0058: this set reads other people's opportunities, so it carries the
  // private-deal row filter with it (`_private-opportunity.ts`, hotcrm#2489):
  // a deal its owner flagged Private stays the owner's.
  rowLevelSecurity: [privateOpportunityPolicy('opportunity_private_owner_only_finance')],
};
