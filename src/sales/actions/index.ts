// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Action Definitions Barrel
 *
 * Exports CRM action metadata. Every action ships an inline metadata
 * `body` (sandboxed JS) so the AppPlugin auto-binds the handler at
 * boot — no imperative `engine.registerAction(...)` wiring is needed.
 *
 * `ConvertLeadAction` is the only exception: it is a `flow`-typed
 * action and the screen flow under `src/sales/flows/lead-conversion.flow.ts`
 * carries the implementation.
 */
export { AddContactToCampaignAction, MarkPrimaryContactAction, SendEmailAction } from './contact.actions';
// Activity logging: one registration per (kind × object). Every export
// forwarded from here must be ONE Action — the stack is built from
// `Object.values(actions)`, so an exported array arrives as a nested list and
// fails the schema parse. ⛔ Never re-export `activityActionsFor` (the factory)
// from here; the `crm_case` triple it also builds is service's and is forwarded
// by `src/service/actions/index.ts`.
export {
  LeadLogCallAction, LeadLogMeetingAction, LeadScheduleMeetingAction,
  ContactLogCallAction, ContactLogMeetingAction, ContactScheduleMeetingAction,
  AccountLogCallAction, AccountLogMeetingAction, AccountScheduleMeetingAction,
  OpportunityLogCallAction, OpportunityLogMeetingAction, OpportunityScheduleMeetingAction,
} from './activity-actions';
export { ConvertLeadAction, CreateCampaignAction, QualifyLeadAction, ScheduleFollowUpAction } from './lead.actions';
export { CloneOpportunityAction, MassUpdateStageAction, GenerateQuoteAction, SubmitOpportunityApprovalAction } from './opportunity.actions';
// Resubmit for Approval (#2979): a rejected account's way back into review.
export { ResubmitAccountApprovalAction } from './account.actions';
// A declarative update (`operation: 'update'`): no body, the platform writes
// its `patch` as the caller.
export { CompleteTaskAction } from './task.actions';
// Print Contract (#2317): an `api` action on the print service's door, as two
// actions by status so the header pins the next step (hotcrm#3198).
// Change (#2804): declarative updates the contract hook applies.
export {
  PrintContractAction, PrintContractInMenuAction, ChangeContractAction, ChangeOrderContractAction,
  SubmitContractApprovalAction, ContractBackToDraftAction, TerminateContractAction, TerminateActiveContractAction, SetContractStatusAction,
} from './contract.actions';
// Void on an approved change order (hotcrm#3187).
export { VoidContractChangeAction } from './contract.actions';
// Draft Contract (#2558): the order's contract, drafted on demand by a flow.
// Confirm / Complete / Cancel Order and Back to Draft (#2716): declarative
// updates of the status, the only console way to move it (Status is uiReadonly).
export {
  DraftContractAction, ConfirmSalesOrderAction, CompleteSalesOrderAction, CancelSalesOrderAction,
  BackToDraftSalesOrderAction,
  // Confirm Order on an order with no contract: submits it for approval (hotcrm#3090).
  SubmitSalesOrderApprovalAction,
} from './sales_order.actions';
