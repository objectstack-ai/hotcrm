// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Sales flow barrel.
 *
 * A flow lives with the object its start node names (plan item 5: an item
 * lives with the object it is authored against), so the four directories each
 * carry their own. The registration ORDER — which used to be the `allFlows`
 * array at the bottom of `src/flows/index.ts` — is not here: the order flows
 * reach a package's `defineStack()` is written straight into the artifact, and
 * the app package registers three directories' flows (sales, revenue,
 * marketing) in one interleaved order no per-directory list can reproduce, so
 * that list — `appFlows` — lives in `objectstack.composition.ts`, where all
 * three are visible. The service module orders its own, in
 * `src/service/index.ts`.
 *
 * `_billing-endpoint.ts` and `_guarded-iteration.ts` are the shared flow
 * sources every package reads along its edge into sales.
 */
export { LeadConversionFlow } from './lead-conversion.flow';
export { LeadConversionAccountRevenueFlow } from './lead-conversion-account-revenue.flow';
export { LeadConversionApprovalFlow } from './lead-conversion-approval.flow';
export { AccountApprovalFlow, AccountResubmitApprovalFlow } from './account-approval.flow';
export { AccountApprovalReminderFlow } from './account-approval-reminder.flow';
export { ScheduleFollowUpFlow } from './schedule-followup.flow';
export { OpportunityApprovalFlow } from './opportunity-approval.flow';
export { OpportunityStatusChangeApprovalFlow } from './opportunity-status-change-approval.flow';
export { OpportunityQualificationApprovalFlow } from './opportunity-qualification-approval.flow';
export { OpportunityStagnationFlow } from './opportunity-stagnation.flow';
export { ForecastSnapshotFlow } from './forecast-snapshot.flow';
export { ForecastOwnerRenameFlow } from './forecast-owner-rename.flow';
export { LeadAssignmentFlow } from './lead-assignment.flow';
export { PhoneMatchFillFlow } from './phone-match-fill.flow';
export { ContactWelcomeFlow } from './contact-welcome.flow';
export { OpportunityWonAlertFlow } from './opportunity-won-alert.flow';
export { TaskUrgentAlertFlow } from './task-urgent-alert.flow';
export { TaskDueReminderFlow } from './task-due-reminder.flow';
export { BillingHandoffClosedWonFlow } from './billing-handoff-closed-won.flow';
export { ContractRenewalFlow } from './contract-renewal.flow';
export { ContractApprovalFlow } from './contract-approval.flow';
export { SalesOrderApprovalFlow } from './sales-order-approval.flow';
export { ContractChangeApprovalFlow } from './contract-change-approval.flow';
export { ContractChangeAppliedNoticeFlow } from './contract-change-applied-notice.flow';
export { ContractActivatedNoticeFlow } from './contract-activated-notice.flow';
export { ContractExpirationFlow } from './contract-expiration.flow';
export { BillingHandoffContractActivatedFlow } from './billing-handoff-contract-activated.flow';
export { ContractDraftedNoticeFlow } from './contract-drafted-notice.flow';
export { SalesOrderDraftContractFlow, SalesOrderDraftContractWriteFlow, SalesOrderDraftContractAccountFlow } from './sales-order-draft-contract.flow';
