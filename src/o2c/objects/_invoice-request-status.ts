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
 * The order statuses an invoice request may be submitted on (hotcrm#3146, the
 * rule settled on 2026-12-22): Confirmed and Completed. The request's Order
 * picker lists only these (hotcrm#3224), so a rep is not offered an order the
 * submit then refuses. `invoice_request_quota` (`invoice_request.hook.ts`)
 * spells the same two inside its sandboxed body;
 * `test/o2c-invoice-request-order-picker.test.ts` pins what the picker admits
 * equal to what the submit accepts, status by status.
 */
export const INVOICEABLE_ORDER_STATUSES = ['confirmed', 'completed'] as const;

/**
 * The contract statuses an invoice request may be submitted on, with no order
 * (hotcrm#3146): Activated, Expired and Terminated; an Expired or Terminated
 * contract may still have invoicing left. The request's Contract picker lists
 * only these (hotcrm#3249), so a rep is not offered a Draft, In Approval or
 * Pending Signature contract the submit then refuses (`contract_not_active`).
 * `invoice_request_quota` (`invoice_request.hook.ts`) spells the same three
 * inside its sandboxed body; `test/o2c-invoice-request-contract-picker.test.ts`
 * pins what the picker admits equal to what the submit accepts, status by
 * status.
 */
export const INVOICEABLE_CONTRACT_STATUSES = ['activated', 'expired', 'terminated'] as const;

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

/**
 * The Billing Details Reminder on a request (hotcrm#3144): what the Accounts
 * Receivable accountant should look at while approving. It only reminds and
 * never blocks; empty — and not shown — when there is nothing to say.
 *
 *   - **First Use** — this Billing Info has not yet been used on a request
 *     Accounts Receivable approved.
 *   - **Differs from the Last Invoice** — the buyer's name, taxpayer ID,
 *     address, phone, bank or account differs from the last approved request
 *     on this Billing Info; {@link BILLING_DETAIL_OPTIONS} lists which.
 *   - **Billing Info Changed After Submit** — the account's Billing Info was
 *     changed after the request was submitted and before it was invoiced; the
 *     request keeps the details it was submitted with.
 *   - **Details Incomplete** — a fully digital special invoice submitted
 *     without the address, phone, bank or account: allowed, since the buyer
 *     on such an invoice carries only the name and taxpayer ID, and named.
 *
 * Written by `invoice_request_billing` (`invoice_request.hook.ts`) while the
 * request is open and on submit; the third by `billing_info_request_check`
 * (`billing_info.hook.ts`) when the Billing Info changes.
 */
export const BILLING_REMINDER_OPTIONS = [
  { label: 'First Use', value: 'first_use', color: '#D97706' },
  { label: 'Differs from the Last Invoice', value: 'differs_from_last', color: '#DC2626' },
  { label: 'Billing Info Changed After Submit', value: 'changed_after_submit', color: '#DC2626' },
  { label: 'Details Incomplete', value: 'incomplete', color: '#D97706' },
];

/**
 * The six buyer details on an invoice (hotcrm#3144), which the reminder names
 * when they differ from the last invoice or are missing: one value per field
 * of the request, its label the field's.
 */
export const BILLING_DETAIL_OPTIONS = [
  { label: 'Buyer Name', value: 'invoice_title' },
  { label: 'Buyer Taxpayer ID', value: 'tax_id' },
  { label: 'Buyer Address', value: 'billing_address' },
  { label: 'Buyer Phone', value: 'billing_phone' },
  { label: 'Buyer Bank', value: 'bank_name' },
  { label: 'Buyer Bank Account', value: 'bank_account' },
];
