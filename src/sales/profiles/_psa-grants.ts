// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { READS_COMPANY } from './_company-scope';

/**
 * Project Delivery grant rows shared by the sets that only READ the module's
 * objects (hotcrm#2316 phase 1). Three sets carry the delivery work itself —
 * `project_manager`, `project_member`, `finance_controller` — and author their
 * rows in full; the sales sets that read projects take these.
 *
 * `crm_timesheet` and `crm_time_entry` are read beside `crm_project` because
 * the project's and the timesheet's summaries sum them, and a set that reads a
 * summary must read its source (`os lint` `security-rollup-source-unreadable`).
 * The timesheet is `private`, so the grant opens a member's own rows and the
 * ones shared to them, nothing more. The project's expense figures sum
 * `crm_expense`, which every set grants on its own since it became the expense
 * module's (`_expense-grants.ts`, hotcrm#2556). `crm_project_budget` and
 * `crm_project_budget_line` are read for the same reason since hotcrm#2547:
 * the project's Approved Budget sums the baseline version, which sums its
 * lines. Both are `controlled_by_parent`, so they open with the project.
 */

const READ_OWN = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const };
// A `controlled_by_parent` child: whoever reads the timesheet reads its entries.
const READ_CHILD = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false };
const READ_COMPANY = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY };

/** A rep: the projects shared to them, and the rows behind their figures. */
export const PSA_READ_OWN_OBJECTS = {
  crm_project: READ_OWN,
  crm_timesheet: READ_OWN,
  crm_time_entry: READ_CHILD,
  crm_project_budget: READ_CHILD,
  crm_project_budget_line: READ_CHILD,
};

/** A sales manager: the company's projects (`_company-scope.ts`), and every row behind their figures. */
export const PSA_READ_COMPANY_OBJECTS = {
  crm_project: READ_COMPANY,
  crm_timesheet: READ_COMPANY,
  crm_time_entry: READ_CHILD,
  crm_project_budget: READ_CHILD,
  crm_project_budget_line: READ_CHILD,
};

/**
 * The project's cost, as field rows: the 14 fields `project_member` hides
 * (`project-member.profile.ts`), for the sets that read them when held beside
 * it. Ruled 2026-11-28 (hotcrm#2820, comment 7239879200, ruling 1 A part 2):
 * `finance_controller` and `system_admin` carry them.
 *
 * Why rows. Since protocol 19 View All and Modify All widen which records a
 * set reaches and cast no field vote, so a person holding `project_member`
 * beside one of those sets read the cost through View All or Modify All on
 * 18.6 and reads none of it on 19 without a row that votes for it.
 *
 * Why three of them edit. An omitted `editable` votes `false`, and a set that
 * names a field locks its edit for every holder, alone or not. The three
 * writable fields here — the project's opportunity and order links and the
 * rate card's cost rate — are edited by both sets on 18.6 (measured with each
 * evaluator, holder alone and with `project_member`), so their rows say
 * `editable: true`. The other eleven are summaries, formulas or `readonly`
 * stamps nobody types, so their rows read only.
 */
const COST_READ = { readable: true } as const;
const COST_EDIT = { readable: true, editable: true } as const;

export const PSA_COST_FIELDS = {
  'crm_project.approved_budget':         COST_READ,
  'crm_project.actual_labor_cost':       COST_READ,
  'crm_project.actual_expense_cost':     COST_READ,
  'crm_project.actual_cost':             COST_READ,
  'crm_project.cost_variance':           COST_READ,
  'crm_project.budget_consumed_percent': COST_READ,
  'crm_project.gross_margin':            COST_READ,
  'crm_project.gross_margin_percent':    COST_READ,
  'crm_project.crm_opportunity':         COST_EDIT,
  'crm_project.crm_sales_order':         COST_EDIT,
  'crm_rate_card.cost_rate':             COST_EDIT,
  'crm_time_entry.cost_rate':            COST_READ,
  'crm_time_entry.cost_amount':          COST_READ,
  'crm_timesheet.total_cost':            COST_READ,
};

/**
 * The project's billing block, as field rows (hotcrm#2622): the seven fields
 * `project_member` hides since that card (Approved to Bill and its two halves,
 * Billed and its two halves, Not Yet Billed). The maintainer's ruling on PR
 * #2933 (「旁证补上」) puts them under the #2820 two-role rule the cost fields
 * follow, for the same reason: on protocol 19 only a held set's own row votes
 * a field readable beside `project_member`'s `readable: false`. Carried by
 * `finance_controller` and `system_admin`, as the cost is, and by
 * `project_manager`, the set that bills (Prepare Billing), so a project
 * manager who is also staffed as a team member elsewhere still reads them.
 * All seven are summaries, formulas or a stored computed column nobody
 * types, so the rows read only.
 */
const BILLING_READ = { readable: true } as const;

export const PSA_BILLING_FIELDS = {
  'crm_project.billable_labor_amount':   BILLING_READ,
  'crm_project.billable_expense_amount': BILLING_READ,
  'crm_project.billable_amount':         BILLING_READ,
  'crm_project.billed_labor_amount':     BILLING_READ,
  'crm_project.billed_expense_amount':   BILLING_READ,
  'crm_project.billed_amount':           BILLING_READ,
  'crm_project.unbilled_amount':         BILLING_READ,
};

/**
 * Billed On, as field rows (hotcrm#2941): which payment plan step an entry's
 * hours and an expense were billed on (hotcrm#2621, step 3a), the two fields
 * `project_member` hides. Ruled A on hotcrm#2941 (comment 7763928438): the
 * same three sets as the billing block above carry them, for the same reason,
 * so a person who holds one of them beside `project_member` reads where each
 * billed row went as well as the project's Billed total. Both are `readonly`
 * stamps Prepare Billing writes as the system, so the rows read only. Kept
 * apart from `PSA_BILLING_FIELDS`, which is the project's own block.
 */
export const PSA_BILLED_ON_FIELDS = {
  'crm_time_entry.crm_billing_milestone': BILLING_READ,
  'crm_expense.crm_billing_milestone':    BILLING_READ,
};
