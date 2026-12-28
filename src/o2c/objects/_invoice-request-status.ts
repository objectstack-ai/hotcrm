// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The statuses of an invoice request (hotcrm#3054, part of #3050), one list
 * shared by the request (`invoice_request.object.ts`) and its lines
 * (`invoice_request_line.object.ts`, whose lock reads the request's status),
 * so the two cannot drift.
 *
 *   Draft → In Approval → To Invoice → Partly Invoiced → Invoiced
 *   side states: Rejected, Withdrawn, Cancelled
 *
 * Who moves a request between them is `invoice_request_status_guard`
 * (`invoice_request.hook.ts`); which moves exist at all is the object's
 * `invoice_request_status_progression` state machine.
 */
export const INVOICE_REQUEST_STATUS_OPTIONS = [
  { label: 'Draft', value: 'draft', color: '#6B7280', default: true },
  { label: 'In Approval', value: 'in_approval', color: '#D97706' },
  { label: 'To Invoice', value: 'to_invoice', color: '#2563EB' },
  { label: 'Partly Invoiced', value: 'partly_invoiced', color: '#7C3AED' },
  { label: 'Invoiced', value: 'invoiced', color: '#16A34A' },
  { label: 'Rejected', value: 'rejected', color: '#DC2626' },
  { label: 'Withdrawn', value: 'withdrawn', color: '#9CA3AF' },
  { label: 'Cancelled', value: 'cancelled', color: '#666666' },
];

/**
 * How the request's chosen Billing Info stands against what the request
 * carries (hotcrm#3054): written by `invoice_request_billing` on every save
 * that touches the billing details, and refreshed on the open requests when
 * the Billing Info itself changes (`billing_info_request_check`,
 * `billing_info.hook.ts`). Finance's highlight: anything but Matches is
 * coloured on the request and on the To Invoice queue.
 */
export const BILLING_CHECK_OPTIONS = [
  { label: 'Matches', value: 'matches', color: '#16A34A' },
  { label: 'Differs from Billing Info', value: 'differs', color: '#DC2626' },
  { label: 'Billing Info Not Verified', value: 'not_verified', color: '#D97706' },
  { label: 'Differs, and Not Verified', value: 'differs_not_verified', color: '#DC2626' },
];

/**
 * The statuses in which a request holds part of its deal's invoice quota
 * (hotcrm#3055, the maintainer 2026-12-22: 「申请中金额只算审批中、待开票、部分开票」):
 * its not-yet-registered amount counts in the order's and the contract's
 * Requested (`../extensions/contract-account.extension.ts`). Rejected,
 * Withdrawn and Cancelled release all of it, Invoicing Complete (Invoiced)
 * the remainder; a Draft holds nothing yet. Read by the summaries and by
 * `invoice_request_quota` (`invoice_request.hook.ts`), which spells the same
 * list inside its sandboxed body.
 */
export const INVOICE_REQUEST_HOLDING_STATUSES = ['in_approval', 'to_invoice', 'partly_invoiced'] as const;

/**
 * Whether a request In Approval still fits its deal's Available to Request
 * (hotcrm#3055, the maintainer 2026-12-23: no automatic rejection; finance's
 * page shows the figure and marks it when it is exceeded). Written by
 * `invoice_request_quota` on submit and whenever the deal's figures move while
 * the request is In Approval; Over is red on the request and on the approval
 * queue, and finance decides.
 */
export const QUOTA_CHECK_OPTIONS = [
  { label: 'Within Available', value: 'within', color: '#16A34A' },
  { label: 'Over Available', value: 'over', color: '#DC2626' },
];

/**
 * The reminder on a request In Approval whose order moved after the submit
 * (hotcrm#3146): the submit needs the order Confirmed or Completed, and an
 * order that then went back to Draft (or into its own approval) reads Order
 * Not Confirmed, a cancelled one Order Cancelled. Written by
 * `invoice_request_quota` (`invoice_request.hook.ts`) on the same refresh as
 * the Quota Check; empty while the order stands. Nothing is rejected
 * automatically: the approver decides.
 */
export const ORDER_CHECK_OPTIONS = [
  { label: 'Order Not Confirmed', value: 'not_confirmed', color: '#D97706' },
  { label: 'Order Cancelled', value: 'cancelled', color: '#DC2626' },
];
