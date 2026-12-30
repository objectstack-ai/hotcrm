// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Expense views (hotcrm#2556; moved here from Project Delivery with the
 * object, names unchanged, so a saved view or a bookmark keeps working).
 *
 *   • All Expenses — every expense the reader may see, newest first.
 *   • My Expenses — the reader's own, where they select expenses and Submit
 *     for Reimbursement (hotcrm#2559).
 *
 * Expenses to Approve retired with per-expense approval (hotcrm#2559): an
 * approver decides a report, from the Inbox (hotcrm#3024).
 *
 * No Project column is authored here: the field is Project Delivery's
 * (`src/psa/extensions/`), and since 19.x `pnpm validate` refuses a column
 * naming a field the object lacks (`list-view-field-unknown`), which is what
 * the default build, without Project Delivery, would carry (hotcrm#3214). A
 * build that carries it adds the column, where it always stood, through the
 * add-ons Project Delivery supplies (`../_add-ons.ts`).
 */

/**
 * The selection bar of My Expenses: one Submit for Reimbursement for the
 * whole selection (`execution: 'aggregate'`, one report per project), its
 * Submit for a Trip twin, and
 * Delete, which any authored bar entry would otherwise hide.
 */
const MY_EXPENSES_BAR = [
  { name: 'submit_for_reimbursement', operation: 'custom', execution: 'aggregate' },
  // The same, against one approved travel request picked in its dialog
  // (hotcrm#2580).
  { name: 'submit_trip_for_reimbursement', operation: 'custom', execution: 'aggregate' },
  {
    name: 'delete',
    label: 'Delete',
    icon: 'trash-2',
    variant: 'danger',
    operation: 'delete',
    confirmText: 'Delete {{count}} expense(s)? They go to the recycle bin, where an administrator can restore them.',
    confirmLabel: 'Delete',
  },
] as const;

export const ExpenseViews = defineView({
  list: {
    type: 'grid',
    name: 'all_expenses',
    label: 'All Expenses',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_expense' },
    columns: [
      { field: 'name', width: 240, link: true, pinned: 'left' },
      { field: 'owner_id', width: 160 },
      { field: 'expense_date', width: 120, sortable: true },
      { field: 'category', width: 120 },
      { field: 'amount', width: 130, align: 'right' },
      { field: 'paid_by', width: 110 },
      { field: 'is_billable', width: 100, align: 'center' },
      { field: 'status', width: 110 },
      { field: 'crm_expense_report', width: 200 },
    ],
    sort: [{ field: 'expense_date', order: 'desc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    my_expenses: {
      name: 'my_expenses',
      type: 'grid',
      label: 'My Expenses',
      bulkActionDefs: [...MY_EXPENSES_BAR],
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_expense' },
      columns: ['name', 'expense_date', 'category', 'amount', 'paid_by', 'status', 'crm_expense_report'],
      filter: [
        { field: 'owner_id', operator: 'equals', value: '{current_user_id}' },
      ],
      sort: [{ field: 'expense_date', order: 'desc' }],
    },
  },
});
