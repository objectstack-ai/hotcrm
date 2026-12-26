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
 * No `visible` gate, as on Print Quote: whoever can read the contract may
 * print it (maintainer, PR #2948). Since 19.0.0-next.4 the door needs read
 * access alone, and it judges every print — an impersonation session, a record
 * the caller cannot read, a print engine that is not configured
 * (`OS_PRINT_CHROMIUM_PATH` or `OS_PRINT_BROWSER_ENDPOINT`, and
 * `OS_PRINT_CONSOLE_URL`, with its `/_console` base) each reach the user as
 * the action's error.
 *
 * `record` draws it beside Edit on the contract's record page and puts it
 * in the contract list's row menu.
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
  refreshAfter: true,
};

/**
 * Change — the one way an activated contract's value, end date and payment
 * terms change (hotcrm#2804, maintainer ruling 2026-11-26).
 *
 * Two actions, one per kind of contract, because the ruling gives them
 * different inputs: a framework contract (and an Other one) may be given a
 * new value; an order contract is offered no value at all, only Update from
 * Order, which takes the order's amount. Both ask for the reason and the
 * signed amendment, and may give a new end date and new payment terms; an
 * input left empty keeps the field as it is.
 *
 * A declarative update (`operation: 'update'`, the dialog's `params`), so it
 * writes AS THE CALLER: the contract's own grants judge it, as Edit would. It
 * cannot write the three fields itself — on an activated contract
 * `readonlyWhen` drops every caller's write to them — so it writes the reason,
 * the amendment and the `change_new_*` inputs, and
 * `contract_form_and_change` (`../objects/contract.hook.ts`) refuses a
 * change without a reason or a newly signed amendment, moves each input
 * onto its field, and clears the inputs, in the same write. The field history
 * keeps every value before and after, who and when. The status stays
 * Activated, so the renewal and expiry sweeps go on reading the contract;
 * no change order is created, the order is not changed and the payment plan
 * is not re-planned.
 *
 * `visible`: activated contracts of the action's kind, for a person who may
 * edit contracts and holds a sales-manager, sales-director or administrator
 * position. A sales rep may edit contracts since hotcrm#3087, but not an
 * activated one (`contract_approval_status` refuses their write): Change is
 * not offered to them. Every predicate is total: a page's first render holds
 * no status, which offers nothing.
 */
export const ChangeContractAction: Action = {
  name: 'change_contract',
  label: 'Change',
  objectName: 'crm_contract',
  icon: 'file-diff',
  operation: 'update',
  locations: ['record_page'],
  visible: P`has(record.status) && record.status == "activated"
    && !(has(record.contract_form) && record.contract_form == "order") && current_user.can("crm_contract", "edit")
    && ("crm_sales_manager" in current_user.positions || "crm_sales_director" in current_user.positions
      || "platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions)`,
  description: 'Changes the contract value, the end date or the payment terms of this activated contract. Leave a field empty to keep it.',
  params: [
    { field: 'change_reason', required: true },
    { field: 'change_amendment', required: true },
    { field: 'change_new_value' },
    { field: 'change_new_end_date' },
    { field: 'change_new_payment_terms' },
  ],
  successMessage: 'Contract {{ record.name }} changed.',
  refreshAfter: true,
};

/** Change on an order contract: as `ChangeContractAction`, with Update from Order in place of a value. */
export const ChangeOrderContractAction: Action = {
  name: 'change_order_contract',
  label: 'Change',
  objectName: 'crm_contract',
  icon: 'file-diff',
  operation: 'update',
  locations: ['record_page'],
  visible: P`has(record.status) && record.status == "activated"
    && has(record.contract_form) && record.contract_form == "order" && current_user.can("crm_contract", "edit")
    && ("crm_sales_manager" in current_user.positions || "crm_sales_director" in current_user.positions
      || "platform_admin" in current_user.positions || "org_owner" in current_user.positions || "org_admin" in current_user.positions)`,
  description: "Changes the end date or the payment terms of this activated order contract, or takes the order's current amount. Leave a field empty to keep it.",
  params: [
    { field: 'change_reason', required: true },
    { field: 'change_amendment', required: true },
    { field: 'change_from_order' },
    { field: 'change_new_end_date' },
    { field: 'change_new_payment_terms' },
  ],
  successMessage: 'Contract {{ record.name }} changed.',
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

/** Draft, Pending Signature or Activated → Terminated. Terminated is final. */
export const TerminateContractAction: Action = {
  name: 'terminate_contract',
  label: 'Terminate',
  objectName: 'crm_contract',
  icon: 'circle-x',
  operation: 'update',
  patch: { status: 'terminated' },
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "pending_signature" || record.status == "activated")
    && current_user.can("crm_contract", "edit")`,
  confirmText: 'Terminate this contract? Terminated is final: a renewal is a new contract.',
  successMessage: 'Contract {{ record.name }} terminated.',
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
