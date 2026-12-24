// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The expense module's flows (hotcrm#2559): the approval of an expense report
 * with no project (the submitter's manager), replacing the per-expense
 * approval hotcrm#2556 shipped, and of a travel request with no project (the
 * traveler's manager, hotcrm#2578). A report or a
 * request on a project goes to its Project Manager through Project
 * Delivery's flows (`src/psa/flows/`, hotcrm#2575). A reassign of the first
 * step of any of them writes the new approver back (hotcrm#2972).
 */
export { ExpenseReportApprovalFlow } from './expense-report-approval.flow';
export { ExpenseRequestApprovalFlow } from './expense-request-approval.flow';
export { ExpenseApproverReassignFlow } from './expense-approver-reassign.flow';
