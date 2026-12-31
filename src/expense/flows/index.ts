// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The expense module's flows (hotcrm#2559): the approval of an expense report
 * (the submitter's manager), replacing the per-expense approval hotcrm#2556
 * shipped, and of a travel request (the traveler's manager, hotcrm#2578). A
 * reassign of the first step of either writes the new approver back
 * (hotcrm#2972).
 */
export { ExpenseReportApprovalFlow } from './expense-report-approval.flow';
export { ExpenseRequestApprovalFlow } from './expense-request-approval.flow';
export { ExpenseApproverReassignFlow } from './expense-approver-reassign.flow';
