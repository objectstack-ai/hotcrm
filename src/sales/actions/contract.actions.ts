// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Print Contract — print the contract to a PDF and hand it to the user who
 * clicks it as a download (REQ-0008 phase 2, #2317).
 *
 * The same door as Print Quote (`src/revenue/actions/quote.actions.ts`, #2312):
 * `@objectstack/service-print`'s `POST /api/v1/print/records`, which
 * `PrintServicePlugin` mounts (composed by this package, `../index.ts`). The
 * door prints the record on `contract_print_page`
 * (`../pages/contract_print.page.ts`) in headless Chromium under the caller's
 * own principal. The body is the door's whole request: the clicked record's id
 * (`recordIdParam`) and the three constant fields (`bodyExtra`); `app` is the
 * console route segment a contract opens in. Since 19.0.0-next.4
 * (objectstack#39076) the door answers the PDF itself and the console saves it
 * as a download; nothing is filed on the contract (through 19.0.0-next.3 the
 * service archived it under the contract's attachments).
 *
 * `contract_print_page` is NOT the contract's default record page: a contract
 * opens on the platform's default record page, since a print page is never
 * the page an object falls back to (objectstack PR #35461; #2740). The door
 * prints any record page of the object that declares `print` (since 18.3.0,
 * objectstack#26583).
 *
 * Printing moves no status. The printed copy is what goes out for signature;
 * what comes back is the Signed Copy (`signed_copy`), which the user uploads
 * and which Activated requires (`contract.object.ts`).
 *
 * No permission gate, as on Print Quote: whoever can read the contract may
 * print it (maintainer, PR #2948). Since 19.0.0-next.4 the door needs read
 * access alone, and it judges every print — an impersonation session, a record
 * the caller cannot read, a print engine that is not configured
 * (`OS_PRINT_CHROMIUM_PATH` or `OS_PRINT_BROWSER_ENDPOINT`, and
 * `OS_PRINT_CONSOLE_URL`, with its `/_console` base) each reach the user as
 * the action's error.
 *
 * `record` draws it on the contract's record page and puts it in the contract
 * list's row menu.
 *
 * TWO ACTIONS, ONE PRINT (hotcrm#3198). The header's button follows the
 * status: Submit for Approval on a Draft, Print Contract once the contract is
 * approved. `actionLayout.record.pinned` names actions, not statuses, so one
 * pinned Print would sit beside Submit for Approval on a Draft (the console
 * draws every pinned action its `visible` offers). Print is therefore split by
 * status: `print_contract`, pinned, on every status from Pending Signature on
 * (and on a record that holds no status yet, as before), and
 * `print_contract_in_menu`, the same print, in ⋯ on Draft and In Approval.
 * Exactly one of the two is offered on every status, so Print Contract is
 * still on every contract, for every reader: each `visible` reads the status
 * alone, never the reader (a deliberate deviation, AGENTS.md rule 11, guarded
 * in `test/record-primary-action.test.ts` and `test/print-read-access.test.ts`).
 */
export const PrintContractAction: Action = {
  name: 'print_contract',
  label: 'Print Contract',
  objectName: 'crm_contract',
  icon: 'printer',
  type: 'api',
  target: '/api/v1/print/records',
  method: 'POST',
  // One print per record: the door takes one record id.
  execution: 'perRecord',
  recordIdParam: 'recordId',
  bodyExtra: { app: 'app.objectstack.hotcrm', object: 'crm_contract', page: 'contract_print_page' },
  successMessage: 'Contract PDF downloaded.',
  locations: ['record'],
  visible: P`!has(record.status) || (record.status != "draft" && record.status != "in_approval")`,
  refreshAfter: true,
};

/**
 * Print Contract in ⋯ (hotcrm#3198): the same print as `print_contract`,
 * offered on the statuses where the header's button is the next step instead
 * — Submit for Approval on a Draft, the approval's Recall while it is In
 * Approval. Not pinned, so the console draws it in the header's ⋯ menu.
 */
export const PrintContractInMenuAction: Action = {
  ...PrintContractAction,
  name: 'print_contract_in_menu',
  visible: P`has(record.status) && (record.status == "draft" || record.status == "in_approval")`,
};

/**
 * Change — makes a change order (hotcrm#3093, Contracts 6 of #3084). The
 * buttons stay where they were (hotcrm#2804); clicking one no longer changes
 * the contract. It makes a change order (`crm_contract_change`,
 * `../objects/contract_change.object.ts`, hotcrm#2809) with the reason and the
 * new terms, which is born In Approval: the contract keeps its values until
 * the change order is approved and the supplementary agreement signed by both
 * sides is uploaded on it, and that save applies the change.
 *
 * Two actions, one per kind of contract, because a framework agreement (and
 * an Other contract) may be given a new value, while an order contract's
 * value is only ever its order's: it is offered Take Order Amount instead.
 * Both ask for the reason, and may give a new end date and new payment
 * terms; an input left empty keeps the term as it is. The amendment is not
 * asked for here: it is signed after the approval and uploaded on the change
 * order.
 *
 * `type: 'api'` on the data route, so the change order is made AS THE CALLER,
 * exactly as its related list's New would make it: the change order's grants
 * and `contract_change_open` judge it, and its approval starts on the insert.
 * The params are the change order's own fields (`objectOverride`), each sent
 * under its field name, and the contract is the clicked record
 * (`recordIdParam`).
 *
 * The old door is closed: a person's write of the contract's change inputs
 * is refused (`contract_form_and_change`, `../objects/contract.hook.ts`),
 * through the API as on the form. Only the change order's apply writes them,
 * as the system.
 *
 * `visible`: activated contracts of the action's kind, for a person who may
 * make change orders and who is the contract's owner, a sales manager or an
 * administrator — the people `contract_change_open` accepts a change order
 * from, which takes over the limit Change had by position (hotcrm#3087).
 * Every predicate is total: a page's first render holds no status, which
 * offers nothing.
 */
export const ChangeContractAction: Action = {
  name: 'change_contract',
  label: 'Change',
  objectName: 'crm_contract',
  icon: 'file-diff',
  type: 'api',
  target: '/api/v1/data/crm_contract_change',
  method: 'POST',
  execution: 'perRecord',
  recordIdParam: 'crm_contract',
  locations: ['record_page'],
  visible: P`has(record.status) && record.status == "activated"
    && !(has(record.contract_form) && record.contract_form == "order") && current_user.can("crm_contract_change", "create")
    && ((has(record.owner_id) && record.owner_id == current_user.id) || "crm_sales_manager" in current_user.positions
      || "platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions)`,
  description: 'Makes a change order for the contract value, the end date or the payment terms, and submits it for approval. The contract keeps its values until the change order is approved and the supplementary agreement is uploaded on it. Leave a field empty to keep it.',
  params: [
    { field: 'reason', objectOverride: 'crm_contract_change', required: true },
    { field: 'new_value', objectOverride: 'crm_contract_change' },
    { field: 'new_end_date', objectOverride: 'crm_contract_change' },
    { field: 'new_payment_terms', objectOverride: 'crm_contract_change' },
  ],
  submitText: 'Submit for Approval',
  successMessage: 'Change order submitted for approval. Contract {{ record.name }} keeps its values until it is approved and the supplementary agreement is uploaded.',
  refreshAfter: true,
};

/** Change on an order contract: as `ChangeContractAction`, with Take Order Amount in place of a value. */
export const ChangeOrderContractAction: Action = {
  name: 'change_order_contract',
  label: 'Change',
  objectName: 'crm_contract',
  icon: 'file-diff',
  type: 'api',
  target: '/api/v1/data/crm_contract_change',
  method: 'POST',
  execution: 'perRecord',
  recordIdParam: 'crm_contract',
  locations: ['record_page'],
  visible: P`has(record.status) && record.status == "activated"
    && has(record.contract_form) && record.contract_form == "order" && current_user.can("crm_contract_change", "create")
    && ((has(record.owner_id) && record.owner_id == current_user.id) || "crm_sales_manager" in current_user.positions
      || "platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions)`,
  description: "Makes a change order for the end date or the payment terms of this order contract, or to take the order's current amount, and submits it for approval. The contract keeps its values until the change order is approved and the supplementary agreement is uploaded on it. Leave a field empty to keep it.",
  params: [
    { field: 'reason', objectOverride: 'crm_contract_change', required: true },
    { field: 'from_order', objectOverride: 'crm_contract_change' },
    { field: 'new_end_date', objectOverride: 'crm_contract_change' },
    { field: 'new_payment_terms', objectOverride: 'crm_contract_change' },
  ],
  submitText: 'Submit for Approval',
  successMessage: 'Change order submitted for approval. Contract {{ record.name }} keeps its values until it is approved and the supplementary agreement is uploaded.',
  refreshAfter: true,
};

/**
 * Void on a change order (hotcrm#3187): Approved → Voided, for one whose
 * supplementary agreement was never uploaded. The patch is written AS THE
 * CALLER, so `contract_change_progress`
 * (`../objects/contract_change.hook.ts`) judges it: its submitter or a sales
 * manager. `visible` draws it for the same people. An administrator who is
 * neither is refused by the rule, so is not offered it. Uploading the
 * agreement makes the change order Applied, so an Approved one is always
 * unsigned.
 */
export const VoidContractChangeAction: Action = {
  name: 'void_contract_change',
  label: 'Void',
  objectName: 'crm_contract_change',
  icon: 'ban',
  operation: 'update',
  patch: { status: 'voided' },
  locations: ['record'],
  visible: P`has(record.status) && record.status == "approved" && current_user.can("crm_contract_change", "edit")
    && ((has(record.submitted_by) && record.submitted_by == current_user.id) || "crm_sales_manager" in current_user.positions)`,
  confirmText: 'Void this change order? Its change is not made, and the contract stays as it is. Voided is final: a new change order can then be made.',
  successMessage: 'Change order {{ record.change_number }} voided. The contract stays as it is.',
  refreshAfter: true,
};

/**
 * The contract's status buttons (hotcrm#3086). Nobody types the status
 * (`crm_contract.status` is `uiReadonly`): these move it, the approval
 * (`../flows/contract-approval.flow.ts`) decides it, and uploading the signed
 * copy on a Pending Signature contract activates it. Each is a declarative
 * update, so it writes AS THE CALLER, judged by the contract's own grants and
 * by `contract_approval_status` (`../objects/contract.hook.ts`), which refuses
 * any other move a person asks for, through the API as well.
 *
 * Recall is the platform's: the submitter withdraws the request from the
 * approval strip on the contract, or from the Inbox, and the approval returns
 * the contract to Draft.
 *
 * `visible`: the status the button moves from, for a person who may edit
 * contracts. Every predicate is total: a page's first render holds no status,
 * which offers nothing.
 */
export const SubmitContractApprovalAction: Action = {
  name: 'submit_contract_approval',
  label: 'Submit for Approval',
  objectName: 'crm_contract',
  icon: 'send',
  operation: 'update',
  patch: { status: 'in_approval' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status == "draft" && current_user.can("crm_contract", "edit")`,
  successMessage: 'Contract {{ record.name }} submitted for approval.',
  refreshAfter: true,
};

/** Pending Signature → Draft: reopen the approved terms, to change them and submit again. */
export const ContractBackToDraftAction: Action = {
  name: 'contract_back_to_draft',
  label: 'Back to Draft',
  objectName: 'crm_contract',
  icon: 'undo-2',
  operation: 'update',
  patch: { status: 'draft' },
  locations: ['record'],
  visible: P`has(record.status) && record.status == "pending_signature" && current_user.can("crm_contract", "edit")`,
  confirmText: 'Send this contract back to Draft? Its terms can be changed again, and it must be approved again before it is signed.',
  successMessage: 'Contract {{ record.name }} is back in Draft.',
  refreshAfter: true,
};

/**
 * Terminate (hotcrm#3279): two actions with one label, by status, and a
 * contract shows one of them at a time.
 *
 * Not active yet (Draft, Pending Signature): the contract is Terminated on the
 * spot, with the reason the dialog asks for (`contract_approval_status` refuses
 * the move without one). Terminated is final. A contract In Approval is
 * recalled first.
 */
export const TerminateContractAction: Action = {
  name: 'terminate_contract',
  label: 'Terminate',
  objectName: 'crm_contract',
  icon: 'circle-x',
  operation: 'update',
  patch: { status: 'terminated' },
  params: [
    { field: 'termination_reason', required: true },
  ],
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "pending_signature")
    && current_user.can("crm_contract", "edit")`,
  description: 'Ends the contract now. Terminated is final: a renewal is a new contract.',
  submitText: 'Terminate',
  successMessage: 'Contract {{ record.name }} terminated.',
  refreshAfter: true,
};

/**
 * Terminate on an Activated contract (hotcrm#3279): makes a change order of the
 * kind Termination, through the same door, as the caller and for the same
 * people as Change above. The contract stays Activated until it is approved.
 */
export const TerminateActiveContractAction: Action = {
  name: 'terminate_active_contract',
  label: 'Terminate',
  objectName: 'crm_contract',
  icon: 'circle-x',
  type: 'api',
  target: '/api/v1/data/crm_contract_change',
  method: 'POST',
  execution: 'perRecord',
  recordIdParam: 'crm_contract',
  bodyExtra: { kind: 'termination' },
  locations: ['record_page'],
  visible: P`has(record.status) && record.status == "activated" && current_user.can("crm_contract_change", "create")
    && ((has(record.owner_id) && record.owner_id == current_user.id) || "crm_sales_manager" in current_user.positions
      || "platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions)`,
  description: 'Makes a change order that ends the contract, and submits it for approval. The contract stays Activated until it is approved, and is then Terminated at once. Terminated is final: a renewal is a new contract.',
  params: [
    { field: 'reason', objectOverride: 'crm_contract_change', required: true },
  ],
  submitText: 'Submit for Approval',
  successMessage: 'Termination submitted for approval. Contract {{ record.name }} stays Activated until it is approved.',
  refreshAfter: true,
};

/**
 * Set Status — the administrator's one hand entry (hotcrm#3086), for
 * importing historical contracts and fixing data. It asks for the new status
 * and the reason; `contract_approval_status` refuses a move off the buttons'
 * path without a new reason, and refuses the reason to anyone but an
 * administrator. The status route still holds (Expired and Terminated stay
 * final), and the status and the reason keep their history: every use is
 * recorded, who and when.
 */
export const SetContractStatusAction: Action = {
  name: 'set_contract_status',
  label: 'Set Status',
  objectName: 'crm_contract',
  icon: 'shield-alert',
  operation: 'update',
  locations: ['record_page'],
  visible: P`"platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions`,
  description: 'Administrators only: set the status by hand, with the reason. For importing historical contracts and fixing data; every use is recorded.',
  params: [
    { field: 'status', required: true },
    { field: 'status_change_reason', required: true },
  ],
  successMessage: 'Contract {{ record.name }} status set.',
  refreshAfter: true,
};
