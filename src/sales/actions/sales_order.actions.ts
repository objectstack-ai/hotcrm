// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Draft Contract — the order's contract, on demand (REQ-0010 rule 2,
 * hotcrm#2558).
 *
 * Launches `sales_order_draft_contract` (`../flows/sales-order-draft-contract.flow.ts`),
 * which asks for the contract's form, drafts the contract an accepted quote
 * used to draft by itself — the same type, term and field values — at the
 * order's total, and names it on the order. The flow carries the reasons and the refusals.
 *
 * `visible`: only while the order names no contract — an order placed under a
 * framework contract already names that one, and a drafted order names its
 * draft — never on a cancelled order, whose sale is off (hotcrm#2756), and
 * only to a person who may edit orders, since the draft is named on the
 * order. Draft, Confirmed and Completed orders are all offered it; an order
 * In Approval is not (hotcrm#3090): its approval holds it locked, so the
 * draft could not be named on it. The flow
 * re-judges the contract and the status, so a REST trigger past the button is
 * refused the same way. The predicate is total: a page's first render holds
 * no status, which offers nothing.
 *
 * No `confirmText` (hotcrm#2961): the flow's first screen asks which form
 * the contract takes — Order Contract or Framework Agreement — and says
 * where the amount comes from, so that screen IS the confirmation the
 * action used to ask for (hotcrm#2914): one dialog, not two. Nothing is
 * written until it is submitted; its Cancel, or closing it, leaves the order
 * as it was (`test/sales-order-draft-contract.test.ts`).
 */
export const DraftContractAction: Action = {
  name: 'draft_contract',
  label: 'Draft Contract',
  objectName: 'crm_sales_order',
  icon: 'file-signature',
  type: 'flow',
  target: 'sales_order_draft_contract',
  locations: ['record_page'],
  visible: P`has(record.status) && record.status != "cancelled" && record.status != "in_approval"
    && (!has(record.crm_contract) || record.crm_contract == null || record.crm_contract == "") && current_user.can("crm_sales_order", "edit")`,
  refreshAfter: true,
};

/**
 * The order's lifecycle actions (hotcrm#2716).
 *
 * Before these, an order moved only through Edit and the Status dropdown, and
 * users looking for a Confirm button found none. Each action is one step of
 * `sales_order_status_progression` (`../objects/sales_order.object.ts`) and is
 * offered only on the statuses that step leaves from:
 *
 * | action          | from               | to        |
 * |-----------------|--------------------|-----------|
 * | Confirm Order   | Draft              | Confirmed |
 * | Confirm Order   | Draft, no contract | In Approval (hotcrm#3090) |
 * | Confirm Order   | Draft, a contract  | Confirmed, or In Approval when it needs it (hotcrm#3091) |
 * | Complete Order  | Confirmed          | Completed |
 * | Cancel Order    | Draft, Confirmed   | Cancelled |
 * | Back to Draft   | Confirmed          | Draft     |
 *
 * These are the only way a person moves an order at the console: Status is
 * `uiReadonly` on the object (objectstack#36806), so the form, the record
 * path, the highlight chip, grid inline edit and the Order Board drag do not
 * change it. Back to Draft is the machine's one move back (maintainer ruling
 * A on hotcrm#2716, shaped like the quote's Revise): it is how a person
 * corrects a confirmed order's lines or amount, or removes a confirmed order.
 * `test/sales-order-lifecycle-actions.test.ts` derives every pair from the
 * declared transitions and fails when the two disagree. The machine is
 * unchanged and stays the rule for every door: the actions, the API, a batch
 * update and an import.
 *
 * # A declarative update, as the caller
 *
 * `operation: 'update'` + `patch`, as the quote's actions
 * (`src/revenue/actions/quote.actions.ts`, which gives the reasoning): the
 * platform's action door writes the patch AS THE CALLER, so the order's
 * permissions, the state machine and `sales_order_workflow` judge it exactly
 * as they judge the same status set by Edit. A move the machine does not allow
 * from the status the order holds by then (another person cancelled it a
 * moment ago) is refused with the machine's own message, in the user's
 * language. Each patch is the status alone: what follows from it — the lines
 * locking once the order leaves Draft — is the hook's. Cancel Order also asks
 * for the Cancellation Reason (hotcrm#3278), written beside the status and
 * required by the order's own rule (`cancel_reason_required`). An action that
 * asks for a value has no `confirmText`: its dialog's `description` says what
 * the move does.
 *
 * `current_user.can("crm_sales_order", "edit")` keeps the buttons off a reader
 * who may not edit orders. Every predicate is total: a page's first render
 * holds no status, which offers nothing.
 *
 * # Wording
 *
 * Each asks first and says what the move does to the order, so the rule is
 * read before the attempt rather than after a refusal. Complete and Cancel
 * cannot be undone: both are final in the machine. Back to Draft says what
 * it unlocks and what it keeps: the payment plan stays as it is (no flow
 * trims it on this move), and until the order is confirmed again it is out
 * of the account's Unpaid and Uninvoiced and a framework agreement's Order
 * Amount, which count Confirmed and Completed orders only. Cancel also says what it
 * does to the payment plan (hotcrm#2829): the Order to Cash module's
 * `sales_order_cancelled_plan_trim` deletes the steps with nothing received
 * and lowers a partly received one to what was received, and nothing restores
 * them. An order with an invoice that still counts is not cancelled: that
 * module's rule refuses it with the amount (`cancel_with_invoices`).
 *
 * Confirm's toast names the step after it (hotcrm#3022), following the
 * billing hand-off design (`../flows/billing-handoff-closed-won.flow.ts`
 * header): billing is an external system's job, so finance invoices the
 * order there, and the Order to Cash module only shows the order's payment
 * plan (its first step is generated on this confirmation,
 * `sales_order_confirmed_plan_step`) and the invoices and payments finance
 * records, on the order's tabs. ⛔ No invoicing action is offered here. With
 * the module disabled those tabs are not served; the sentence describes the
 * shipped composition, where it is on.
 */

/**
 * Confirm Order comes in two, one drawn at a time (hotcrm#3090). An order
 * with no contract is confirmed through its approval
 * (`../flows/sales-order-approval.flow.ts`), so on it Confirm Order is
 * `submit_sales_order_approval`, which moves it to In Approval; the approval
 * confirms it. One whose Total Price is not higher than the amount its last
 * approval approved, and an order under a contract, is `confirm_sales_order`.
 * Under a contract, whether the click confirms the order, is refused, or
 * submits it for approval depends on the contract and the order's lines
 * (hotcrm#3091), which a button's predicate cannot read, so the server
 * decides on the click (`sales_order_approval_status`) and its notice says
 * when it submitted the order. A record header pins three buttons at most,
 * so there is no third Confirm Order for that case. The hook judges every
 * door, so the API cannot skip an approval either.
 */
const NO_CONTRACT = '(!has(record.crm_contract) || record.crm_contract == null || record.crm_contract == "")';
const COVERED = `(has(record.approved_amount) && record.approved_amount != null
    && (!has(record.total_price) || record.total_price == null || record.total_price <= record.approved_amount))`;
const EDITOR = 'current_user.can("crm_sales_order", "edit")';
const DRAFT = 'has(record.status) && record.status == "draft"';

export const ConfirmSalesOrderAction: Action = {
  name: 'confirm_sales_order',
  label: 'Confirm Order',
  objectName: 'crm_sales_order',
  icon: 'check-circle',
  operation: 'update',
  patch: { status: 'confirmed' },
  locations: ['record'],
  variant: 'primary',
  // Built from parts, so spelled as the expression object `P` compiles to.
  visible: { dialect: 'cel', source: `${DRAFT} && (!${NO_CONTRACT} || ${COVERED}) && ${EDITOR}` },
  confirmText: 'Confirm this order? When it needs approval, it is submitted for approval instead. Its lines and its amount are then locked: to change them, click Back to Draft.',
  // The title holds for both outcomes on an order under a contract
  // (hotcrm#3091); the server's notice under it says when the order was
  // submitted for approval instead, and why.
  successMessage: 'Order {{ record.name }} is Confirmed, or In Approval when it needs approval first: its Status shows which. Once confirmed, finance invoices it in your billing system, its plan, invoices and payments show on the Payment Plans, Invoices and Payments tabs, and you click Complete Order once it is delivered.',
  refreshAfter: true,
};

export const SubmitSalesOrderApprovalAction: Action = {
  name: 'submit_sales_order_approval',
  label: 'Confirm Order',
  objectName: 'crm_sales_order',
  icon: 'check-circle',
  operation: 'update',
  patch: { status: 'in_approval' },
  locations: ['record'],
  variant: 'primary',
  visible: { dialect: 'cel', source: `${DRAFT} && ${NO_CONTRACT} && !${COVERED} && ${EDITOR}` },
  confirmText: 'This order has no contract, so it is confirmed through approval. Submit it? A sales manager approves it, and a sales director too for the largest orders. Its lines and its amount are locked while it waits; once approved, it is confirmed.',
  successMessage: 'Order {{ record.name }} submitted for approval. It is confirmed once approved.',
  refreshAfter: true,
};

export const CompleteSalesOrderAction: Action = {
  name: 'complete_sales_order',
  label: 'Complete Order',
  objectName: 'crm_sales_order',
  icon: 'circle-check-big',
  operation: 'update',
  patch: { status: 'completed' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status == "confirmed" && current_user.can("crm_sales_order", "edit")`,
  confirmText: 'Complete this order? A completed order is final: its status and its lines can no longer change.',
  successMessage: 'Order {{ record.name }} completed.',
  refreshAfter: true,
};

export const CancelSalesOrderAction: Action = {
  name: 'cancel_sales_order',
  label: 'Cancel Order',
  objectName: 'crm_sales_order',
  icon: 'circle-x',
  operation: 'update',
  patch: { status: 'cancelled' },
  params: [{ field: 'cancel_reason', required: true }],
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "confirmed") && current_user.can("crm_sales_order", "edit")`,
  description: 'Cancel this order? A cancelled order is final: it cannot be reopened, and its lines can no longer change. Its payment plan is trimmed: steps with nothing received are deleted, and a partly received step is lowered to what was received.',
  submitText: 'Cancel Order',
  cancelText: 'Keep Order',
  successMessage: 'Order {{ record.name }} cancelled.',
  refreshAfter: true,
};

export const BackToDraftSalesOrderAction: Action = {
  name: 'back_to_draft_sales_order',
  label: 'Back to Draft',
  objectName: 'crm_sales_order',
  icon: 'rotate-ccw',
  operation: 'update',
  patch: { status: 'draft' },
  locations: ['record'],
  visible: P`has(record.status) && record.status == "confirmed" && current_user.can("crm_sales_order", "edit")`,
  confirmText: 'Send this order back to Draft? Its lines and its amount can then be changed again, and its payment plan is kept as it is. Until it is confirmed again, the order is not counted in the account\'s Unpaid and Uninvoiced or in a framework agreement\'s Order Amount.',
  successMessage: 'Order {{ record.name }} is back at Draft.',
  refreshAfter: true,
};
