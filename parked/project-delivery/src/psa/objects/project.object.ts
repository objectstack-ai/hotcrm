// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { BUDGET_STATUS_OPTIONS, PROJECT_BILLING_TYPE_OPTIONS, PROJECT_KIND_OPTIONS, PROJECT_STATUS_OPTIONS } from './_psa-picklists';

/**
 * Project — one engagement the delivery team runs for a customer
 * (`docs/architecture/psa-module-plan.md`, *The data model — v1*, hotcrm#2316).
 *
 * One object for presales, delivery and internal work (ruling 6, 2026-11-15):
 * time is booked, people are staffed and cost is counted the same way on all
 * three, so `kind` tells them apart rather than three objects duplicating the
 * children. A delivery project points at the presales one it was won from
 * through `source_project`.
 *
 * ## The money
 *
 * Every figure below the plan is a summary or a formula, never typed in:
 *
 *   - `actual_labor_cost` sums the APPROVED timesheets' cost, and each
 *     timesheet sums its entries' cost (two summaries, measured as a working
 *     chain on 18.4.0 in phase 0). An entry's cost is its hours at the cost
 *     rate copied from the staffing's rate card when the hours were written
 *     (`time_entry.hook.ts`), so a rate change never rewrites past cost.
 *   - `actual_expense_cost` sums the approved expenses.
 *   - `billable_amount` is the approved amount to bill: approved billable hours
 *     at their bill rate plus approved billable expenses. Invoicing it is Order
 *     to Cash's (ruling 4); this module only produces the figure.
 *   - `actual_cost`, `cost_variance`, `budget_consumed_percent`,
 *     `gross_margin` and `gross_margin_percent` are formulas over those.
 *
 * Amounts are in the organization's currency, as every amount in HotCRM is.
 * A summary over a `Field.currency` says so with `currencyMode: 'dynamic'`
 * (hotcrm#2569). `approved_budget`, `actual_labor_cost` and
 * `billable_labor_amount` total other summaries, which the platform does not
 * yet let declare a currency, so they read as bare numbers until
 * objectstack#39070 ships (docs/developers/number-formats.md).
 * `budget_consumed_percent` and `gross_margin_percent` are `percent` formulas
 * in percentage points, as `percent_complete` is.
 *
 * `approved_budget` is the baseline budget version's total (hotcrm#2547):
 * the budget is planned in versions (`project_budget.object.ts`), version 1 is
 * approved with the project, and an approved top-up becomes the new baseline.
 *
 * ## Who sees a project
 *
 * `private`: the owner, the people staffed on it (`team_members`, kept by
 * `project_member.hook.ts`) and its project manager reach it through the two
 * record-relative rules in `../sharing/project.sharing.ts`; the delivery
 * leadership sets read every project.
 */
export const Project = ObjectSchema.create({
  name: 'crm_project',
  label: 'Project',
  pluralLabel: 'Projects',
  icon: 'briefcase',
  color: 'teal',
  // The record header draws one button (#2720 item 3): Prepare Billing
  // (hotcrm#2621), shown only to the people who may bill the project.
  actionLayout: { record: { pinned: ['prepare_billing'] } },
  description: 'A customer engagement the delivery team runs, with its staffing, time, expenses, cost and margin',

  sharingModel: 'private',
  nameField: 'name',
  // The approval inbox shows the first NUMERIC entry beside each request
  // (objectstack#36698), and nothing when it is empty. Planned Revenue stands
  // ahead of Gross Margin: before any cost is booked the margin is the same
  // number under the wrong name, and 0 on a project with no revenue
  // (hotcrm#3044).
  highlightFields: ['crm_account', 'kind', 'status', 'project_manager', 'planned_revenue', 'gross_margin'],

  fieldGroups: [
    { key: 'identity',   label: 'Project',     icon: 'briefcase' },
    { key: 'provenance', label: 'Customer',    icon: 'building' },
    { key: 'plan',       label: 'Plan',        icon: 'calendar' },
    { key: 'financials', label: 'Financials',  icon: 'dollar-sign' },
    { key: 'team',       label: 'Team',        icon: 'users', collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'crm_expense.crm_project', columns: ['name', 'owner_id', 'expense_date', 'category', 'amount', 'status'] },
    { list: 'crm_expense_report.crm_project', columns: ['report_number', 'name', 'owner_id', 'total_amount', 'status'] },
    { list: 'crm_expense_request.crm_project', columns: ['request_number', 'name', 'owner_id', 'destination', 'start_date', 'end_date', 'estimated_amount', 'status'] },
    { list: 'crm_billing_milestone.crm_project', columns: ['name', 'planned_date', 'planned_amount', 'received_amount', 'open_amount'] },
    { list: 'crm_project', columns: ['project_number', 'name', 'kind', 'status'] },
    { list: 'crm_project_budget', columns: ['name', 'version', 'status', 'is_baseline', 'total_cost', 'reason'] },
    { list: 'crm_project_member', columns: ['person', 'responsibility', 'rate_card', 'allocation_percent', 'start_date', 'end_date', 'is_billable'] },
    { list: 'crm_project_task', columns: ['name', 'parent_task', 'task_owner', 'planned_start', 'planned_end', 'planned_hours', 'status', 'percent_complete'] },
    { list: 'crm_timesheet', columns: ['name', 'owner_id', 'period_start', 'period_end', 'status', 'total_hours', 'total_cost'] },
    { list: 'crm_time_entry', columns: ['entry_date', 'crm_project_task', 'hours', 'is_billable', 'notes'] },
    '*',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `src/sales/objects/account.object.ts`.
    owner_id: Field.lookup('sys_user', {
      label: 'Project Owner',
      group: 'team',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    project_number: Field.autonumber({
      label: 'Project Number',
      group: 'identity',
      format: 'PRJ-{00000}',
    }),

    name: Field.text({
      label: 'Project Name',
      group: 'identity',
      required: true,
      maxLength: 200,
    }),

    kind: Field.select({
      label: 'Kind',
      group: 'identity',
      required: true,
      options: PROJECT_KIND_OPTIONS.map((o) => (o.value === 'delivery' ? { ...o, default: true } : o)),
    }),

    billing_type: Field.select({
      label: 'Billing Type',
      group: 'identity',
      options: PROJECT_BILLING_TYPE_OPTIONS,
      description: 'How the customer pays for the work. Invoicing itself is done in Order to Cash.',
    }),

    status: Field.select({
      label: 'Status',
      group: 'identity',
      required: true,
      trackHistory: true,
      options: PROJECT_STATUS_OPTIONS.map((o) => (o.value === 'draft' ? { ...o, default: true } : o)),
    }),

    description: Field.textarea({
      label: 'Description',
      group: 'identity',
    }),

    crm_account: Field.lookup('crm_account', {
      label: 'Account',
      group: 'provenance',
      required: true,
    }),

    crm_opportunity: Field.lookup('crm_opportunity', {
      label: 'Opportunity',
      group: 'provenance',
      dependsOn: ['crm_account'],
    }),

    crm_contract: Field.lookup('crm_contract', {
      label: 'Contract',
      group: 'provenance',
      dependsOn: ['crm_account'],
    }),

    // The sale the project delivers, for a project sold on an order with no
    // contract (hotcrm#2561, REQ-0010 stage 2). Optional, as the contract is.
    // The order page's Projects list is the one this lookup derives; it leaves
    // with this module, since the field is on the module's own object.
    crm_sales_order: Field.lookup('crm_sales_order', {
      label: 'Order',
      group: 'provenance',
      description: 'The sales order this project delivers.',
      dependsOn: ['crm_account'],
    }),

    source_project: Field.lookup('crm_project', {
      label: 'Won From',
      group: 'provenance',
      description: 'For a delivery project: the presales project it was won from.',
    }),

    planned_start: Field.date({ label: 'Planned Start', group: 'plan' }),
    planned_end: Field.date({ label: 'Planned End', group: 'plan' }),
    actual_start: Field.date({ label: 'Actual Start', group: 'plan' }),
    actual_end: Field.date({ label: 'Actual End', group: 'plan' }),

    // Computed, not typed (hotcrm#2545): `project_task.hook.ts` keeps it from
    // the project's tasks with no subtasks, weighted by their planned hours,
    // cancelled tasks left out, Completed counted as 100. Empty while the
    // project has no task to count.
    percent_complete: Field.percent({
      label: 'Percent Complete',
      group: 'plan',
      min: 0,
      max: 100,
      readonly: true,
      description: 'Computed from the project\'s tasks, weighted by their planned hours. A task with subtasks counts through them.',
    }),

    planned_revenue: Field.currency({
      label: 'Planned Revenue',
      group: 'financials',
      min: 0,
      description: 'What the customer pays for this project. Gross margin is measured against it.',
    }),

    // The baseline budget version's total (hotcrm#2547): never typed. Version 1
    // is approved with the project; a top-up version, once approved, takes
    // the baseline over (`project_budget.hook.ts`), and this follows.
    approved_budget: Field.summary({
      label: 'Approved Budget',
      group: 'financials',
      scale: 2,
      readonly: true,
      description: 'The total of the project\'s baseline budget version: version 1 once the project is approved, then each approved top-up.',
      summaryOperations: {
        object: 'crm_project_budget',
        field: 'total_cost',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { is_baseline: true },
      },
    }),

    actual_labor_cost: Field.summary({
      label: 'Labor Cost',
      group: 'financials',
      scale: 2,
      readonly: true,
      summaryOperations: {
        object: 'crm_timesheet',
        field: 'total_cost',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { status: 'approved' },
      },
    }),

    actual_expense_cost: Field.summary({
      label: 'Expense Cost',
      group: 'financials',
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_expense',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { status: 'approved' },
      },
    }),

    billable_labor_amount: Field.summary({
      label: 'Billable Labor',
      group: 'financials',
      scale: 2,
      readonly: true,
      summaryOperations: {
        object: 'crm_timesheet',
        field: 'total_bill_amount',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { status: 'approved' },
      },
    }),

    billable_expense_amount: Field.summary({
      label: 'Billable Expenses',
      group: 'financials',
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_expense',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { status: 'approved', is_billable: true },
      },
    }),

    billable_amount: Field.formula({
      label: 'Approved to Bill',
      group: 'financials',
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.billable_labor_amount, 0) + coalesce(record.billable_expense_amount, 0)`,
      description: 'Approved billable hours at their bill rate, plus approved billable expenses. Order to Cash invoices it.',
    }),

    // What Prepare Billing has put on payment plan steps (hotcrm#2622, phase 3
    // step 3b): the rows stamped Billed On, read one hop from the project, each
    // under the same terms its Approved to Bill half reads them, so Billed is
    // always a part of Approved to Bill. No stored flag was needed: the
    // filter reads the Billed On lookup itself. ⛔ Not a summary over the plan
    // steps: that figure would be a summary of Order to Cash's step, which a
    // person may edit and which leaves with Order to Cash; the stamped rows are
    // this module's and stay readable while Order to Cash is off.
    billed_labor_amount: Field.summary({
      label: 'Billed Labor',
      group: 'financials',
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_time_entry',
        field: 'bill_amount',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { is_billable: true, crm_billing_milestone: { $null: false } },
      },
    }),

    billed_expense_amount: Field.summary({
      label: 'Billed Expenses',
      group: 'financials',
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_expense',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_project',
        filter: { status: 'approved', is_billable: true, crm_billing_milestone: { $null: false } },
      },
    }),

    billed_amount: Field.formula({
      label: 'Billed',
      group: 'financials',
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.billed_labor_amount, 0) + coalesce(record.billed_expense_amount, 0)`,
      description: 'The part of Approved to Bill that Prepare Billing has taken: the billable time and expenses a run billed, at the amounts it billed them. It is not what the payment plans hold now: a payment plan lowered or edited later (as when its order is cancelled after a partial receipt) does not change it. Invoices and payments are recorded on each payment plan.',
    }),

    // Approved to Bill minus Billed. Stored, not a formula, so a query can
    // filter and sort on it (the Projects Overview's Billing by Project table
    // keeps the projects with something left to bill): the engine computes it
    // from the row each write stores, and the summaries it reads are written
    // to this row whenever a timesheet, an entry or an expense moves them.
    // ⛔ No list view filters or sorts on it: it is hidden from
    // `project_member`, and a view that queries a masked field breaks for its
    // holders (`test/authorization-coverage.test.ts`), so the maintainer ruled
    // the list view out on PR #2933 (Q3 E).
    unbilled_amount: Field.currency({
      label: 'Not Yet Billed',
      group: 'financials',
      readonly: true,
      expression: F`coalesce(record.billable_labor_amount, 0) + coalesce(record.billable_expense_amount, 0) - coalesce(record.billed_labor_amount, 0) - coalesce(record.billed_expense_amount, 0)`,
      description: 'Approved to Bill minus Billed: the approved billable time and expenses the next Prepare Billing can take.',
    }),

    actual_cost: Field.formula({
      label: 'Actual Cost',
      group: 'financials',
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.actual_labor_cost, 0) + coalesce(record.actual_expense_cost, 0)`,
    }),

    cost_variance: Field.formula({
      label: 'Budget Remaining',
      group: 'financials',
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.approved_budget, 0) - coalesce(record.actual_labor_cost, 0) - coalesce(record.actual_expense_cost, 0)`,
    }),

    // A share, so a `percent` formula (hotcrm#2569), in percentage points: the
    // expression keeps `* 100` and `max: 100` is the platform's statement that
    // the value is points, not a fraction (`percentScaleOf`, max above 1), so
    // the API reads 14.5 and the field `14.5%` (maintainer ruling B on #2910).
    // A formula is never written, so `max` bounds nothing: an overspent budget
    // reads above 100. `project.hook.ts` works out the same share itself for
    // Budget Status and does not read this.
    budget_consumed_percent: Field.formula({
      label: 'Budget Used %',
      group: 'financials',
      returnType: 'percent',
      max: 100,
      scale: 1,
      expression: F`coalesce(record.approved_budget, 0) > 0 ? (coalesce(record.actual_labor_cost, 0) + coalesce(record.actual_expense_cost, 0)) * 100 / record.approved_budget : null`,
    }),

    // A machine signal (#2316 phase 1b), kept by `project.hook.ts` on every
    // save from Budget Used %: warning at BUDGET_WARNING_PERCENT, exceeded at
    // BUDGET_EXCEEDED_PERCENT (`_thresholds.ts`). Stored, not a formula, so
    // `project_budget_alert` can see it cross and notify once per crossing.
    budget_status: Field.select({
      label: 'Budget Status',
      group: 'financials',
      readonly: true,
      options: BUDGET_STATUS_OPTIONS,
      description: 'On Track below 80 % of the Approved Budget, Warning from 80 %, Exceeded from 100 %.',
    }),

    // A person's decision, never set by the system (#2316 phase 1b): while it
    // is ticked, a timesheet or an expense on this project cannot be submitted
    // (`timesheet.hook.ts`, `expense.hook.ts`). Drafts can still be written.
    // The budget notice proposes it; the project manager or finance ticks it.
    time_entry_locked: Field.boolean({
      label: 'Lock Time and Expenses',
      group: 'financials',
      defaultValue: false,
      trackHistory: true,
      description: 'While ticked, no timesheet or expense on this project can be submitted. Drafts can still be written.',
    }),

    gross_margin: Field.formula({
      label: 'Gross Margin',
      group: 'financials',
      returnType: 'currency',
      scale: 2,
      expression: F`coalesce(record.planned_revenue, 0) - coalesce(record.actual_labor_cost, 0) - coalesce(record.actual_expense_cost, 0)`,
    }),

    // Percentage points like Budget Used % (`max: 100` says so, and bounds
    // nothing on a formula). A rate, not progress, and it goes below zero on a
    // loss: the plain face, with no progress bar (hotcrm#2569).
    gross_margin_percent: Field.formula({
      label: 'Gross Margin %',
      group: 'financials',
      returnType: 'percent',
      max: 100,
      scale: 1,
      percentDisplay: 'plain',
      expression: F`coalesce(record.planned_revenue, 0) > 0 ? (record.planned_revenue - coalesce(record.actual_labor_cost, 0) - coalesce(record.actual_expense_cost, 0)) * 100 / record.planned_revenue : null`,
    }),

    // Kept by `project_member.hook.ts` from the staffing rows: the member
    // whose responsibility is Project Manager. Read-only to people, so the approver is
    // never typed twice.
    project_manager: Field.lookup('sys_user', {
      label: 'Project Manager',
      group: 'team',
      readonly: true,
      description: 'The person staffed on this project as its project manager.',
    }),

    // Every person staffed on the project, its manager included, kept by
    // `project_member.hook.ts`. The sharing rule `project_team_read` reads it;
    // the manager also has `project_manager_edit`, and the wider grant wins.
    team_members: Field.lookup('sys_user', {
      label: 'Team',
      group: 'team',
      multiple: true,
      readonly: true,
    }),
  },

  validations: [
    {
      name: 'project_planned_dates',
      type: 'script',
      severity: 'error',
      message: 'Planned End must be on or after Planned Start.',
      condition: P`has(record.planned_start) && record.planned_start != null && has(record.planned_end) && record.planned_end != null && record.planned_end < record.planned_start`,
    },
    {
      // A transition gate, not an invariant (AGENTS.md rule 7): rows created
      // in any state (seed, import) pass untouched; only a CHANGE of status is
      // judged.
      name: 'project_status_progression',
      type: 'state_machine',
      severity: 'error',
      message:
        'This status change is not allowed. A project moves Draft → In Approval → Approved → Active → Completed → Closed; Active and On Hold switch back and forth, a rejected project goes back to Draft, and an open project can be Cancelled.',
      field: 'status',
      // Protocol 19 asks for an entry contract (`state-machine-no-initial-states`). Every state is listed: a
      // record (an import or an integration included) may still be created in any of them, as on 18.6.
      // Narrowing this to the first state is a product decision of its own, not part of the upgrade.
      initialStates: ['draft', 'in_approval', 'approved', 'rejected', 'active', 'on_hold', 'completed', 'closed', 'cancelled'],
      transitions: {
        draft: ['in_approval', 'cancelled'],
        in_approval: ['approved', 'rejected', 'draft', 'cancelled'],
        approved: ['active', 'cancelled'],
        rejected: ['draft', 'cancelled'],
        active: ['on_hold', 'completed', 'cancelled'],
        on_hold: ['active', 'cancelled'],
        completed: ['closed', 'active'],
        closed: [],
        cancelled: [],
      },
    },
  ],

  // The company that delivers is the one of the order, the contract or the
  // deal the project comes from (hotcrm#3067); with none, the project owner's.
  owningCompany: { inheritFrom: ['crm_sales_order', 'crm_contract', 'crm_opportunity'] },

  indexes: [
    { fields: ['owner_id'] },
    { fields: ['crm_account'] },
    { fields: ['crm_opportunity'] },
    { fields: ['crm_contract'] },
    { fields: ['crm_sales_order'] },
    { fields: ['status'] },
    { fields: ['project_manager'] },
  ],

  enable: {
    trackHistory: true,
    files: true,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
