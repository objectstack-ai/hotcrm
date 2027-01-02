// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Order to Cash flow barrel — the flow that passes an order's contract, set
 * after the fact, to the order's plan steps, invoices and payments
 * (hotcrm#2724), the two that keep a confirmed order's payment plan
 * (hotcrm#2806), and the one that trims it when the order is cancelled
 * (hotcrm#2829), and the screen flow Record Payment opens on a payment plan
 * step (hotcrm#2947), and the one Request Invoice runs on a step (hotcrm#3056).
 * Registered by the module's own stack (`src/o2c/index.ts`).
 */
export { SalesOrderContractFillFlow } from './sales-order-contract-fill.flow';
export { SalesOrderConfirmedPlanStepFlow } from './sales-order-confirmed-plan-step.flow';
export { SalesOrderAmountPlanStepFlow } from './sales-order-amount-plan-step.flow';
export { SalesOrderCancelledPlanTrimFlow } from './sales-order-cancelled-plan-trim.flow';
/** An order's status move refreshes the Order Check on its invoice requests In Approval (hotcrm#3146). */
export { SalesOrderStatusRequestCheckFlow } from './sales-order-status-request-check.flow';
export { BillingMilestoneRecordPaymentFlow } from './billing-milestone-record-payment.flow';
export { BillingMilestoneRequestInvoiceFlow } from './billing-milestone-request-invoice.flow';
/** The two-level approval of an invoice request (hotcrm#3057, #3144). */
export { InvoiceRequestApprovalFlow } from './invoice-request-approval.flow';
/** The notice to the requester when an invoice is registered against their request (hotcrm#3060). */
export { InvoiceRegisteredNoticeFlow } from './invoice-registered-notice.flow';
/** Red reversal (hotcrm#3059): Request Red Reversal on an invoice, and the request's approval, the same two levels. */
export { InvoiceRequestRedReversalFlow } from './invoice-request-red-reversal.flow';

/** Void: the Void button's save on an issued paper invoice (hotcrm#3141). */
export { InvoiceVoidFlow } from './invoice-void.flow';
export { InvoiceReversalApprovalFlow } from './invoice-reversal-approval.flow';
/** The notice to the requester when the red invoice of their red reversal request is registered (hotcrm#3077). */
export { InvoiceReversalRegisteredNoticeFlow } from './invoice-reversal-registered-notice.flow';
/** The contract's own payment plan follows a changed contract value, or its owner is told to adjust it (hotcrm#3094). */
export { ContractValuePlanStepFlow } from './contract-value-plan-step.flow';
/** The rows of an order, a contract and a customer follow its owner (hotcrm#3069). */
export { SalesOrderOwnerFollowFlow, ContractOwnerFollowFlow, AccountOwnerFollowFlow } from './owner-follows-source.flow';
/** Hourly, those of the four that nobody owns get the owner of their order, contract or customer (hotcrm#3069). */
export { BillingOwnerFillFlow } from './billing-owner-fill.flow';
