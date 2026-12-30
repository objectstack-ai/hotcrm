// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';

/**
 * What this module adds to the expense module beyond the Project field
 * (`./expense-project.extension.ts`), as data the expense module's stack
 * takes (`src/expense/_add-ons.ts`, hotcrm#3214). `objectstack.composition.ts`
 * hands it over only in a build that carries this module (`HOTCRM_PSA=on`);
 * the default build ships without it, and the expense module, which knows
 * nothing of projects, then carries neither.
 *
 * Shaped as plain data rather than typed by the expense module's type: a file
 * here may not import sideways from another module (AGENTS.md *Project
 * Architecture* rule 2), so the composition, which sees both, checks the
 * shape where it joins them.
 */

/** No project on the record: the exact complement of this module's two project approvals' entries. */
export const EXPENSE_NO_PROJECT_CONDITION = P`(!has(record.crm_project) || record.crm_project == null || record.crm_project == "")`;

export const PsaExpenseAddOns = {
  /**
   * The expense module's two approvals start only on a record with no
   * project; this module's `expense_report_project_approval` and
   * `expense_request_project_approval` take a record on one (hotcrm#2575,
   * #2581). Two paths, never both.
   */
  entryGuards: {
    expense_report_approval: EXPENSE_NO_PROJECT_CONDITION,
    expense_request_approval: EXPENSE_NO_PROJECT_CONDITION,
  },
  /**
   * The Project column, where it stood in 7.1.0 (hotcrm#2556): after the
   * owner in All Expenses and the two report lists that show the owner, after
   * the name in My Expenses and My Reports.
   */
  columns: [
    { object: 'crm_expense', view: 'list', after: 'owner_id', column: { field: 'crm_project', width: 220 } },
    { object: 'crm_expense', view: 'my_expenses', after: 'name', column: { field: 'crm_project' } },
    { object: 'crm_expense_report', view: 'list', after: 'owner_id', column: { field: 'crm_project', width: 220 } },
    { object: 'crm_expense_report', view: 'my_expense_reports', after: 'name', column: { field: 'crm_project' } },
    { object: 'crm_expense_report', view: 'expense_reports_to_approve', after: 'owner_id', column: { field: 'crm_project' } },
  ],
} as const;
