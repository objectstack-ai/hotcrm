// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Quote lifecycle actions (#2366 row 9).
 *
 * Before these, a quote's status moved only through Edit and the Status
 * dropdown. Each action is one step of `quote_status_progression`
 * (`quote.object.ts`) and is offered only on the statuses that step leaves
 * from:
 *
 * | action               | from                 | to          |
 * |----------------------|----------------------|-------------|
 * | Submit for Review    | Draft                | In Review   |
 * | Mark Presented       | In Review            | Presented   |
 * | Accept               | Presented            | Accepted    |
 * | Reject               | In Review, Presented | Rejected    |
 * | Revise               | In Review, Rejected  | Draft       |
 *
 * Expired has no action: the `quote_expiration` sweep is its writer. Each
 * `visible` is the machine's own row for that move, read the other way round,
 * so a button never offers a move the machine would flag;
 * `test/quote-lifecycle-actions.test.ts` derives every pair from the declared
 * transitions and fails when the two disagree. The machine is unchanged.
 *
 * # A declarative update, as the caller
 *
 * `operation: 'update'` + `patch`, as `complete_task` (`task.actions.ts`, which
 * gives the reasoning in full): the platform's action door writes the patch AS
 * THE CALLER, so the quote's permissions, `quote_workflow`'s freeze and the
 * acceptance gates (`requiredWhen` on the contact, #2014's held-deal refusal)
 * judge it exactly as they judge the same status set by Edit. Each patch is the
 * status alone: what follows from an acceptance is not the action's — the
 * frozen quote and the won deal are the hooks' (`quote.hook.ts`), the order is
 * `quote_accepted_order`'s and a contract, only where an administrator has
 * switched it on, `quote_accepted_contract_draft`'s (`../flows/`).
 *
 * `current_user.can("crm_quote", "edit")` keeps the buttons off a reader who
 * may not edit quotes, by the rule `case.actions.ts` states: `visible` mirrors
 * the grant. Every predicate is total: a page's first render holds no status,
 * which offers nothing.
 *
 * # While a discount approval is pending (#2751, #2850)
 *
 * A quote over the discount line that is submitted for review waits for a
 * sales manager (`quote_discount_approval`), and the approval locks it, so
 * every write of its status is refused `RECORD_LOCKED` until the request is
 * decided. Mark Presented, Reject and Revise are therefore not offered while
 * Discount Approval reads Pending (each `visible`'s last term): the
 * submitter takes a quote back with the approval's own Recall, which returns
 * it to Draft. ⛔ Hiding them is the courtesy half, never the control: the
 * lock refuses the same writes at every door, and
 * `discount_approval_before_presented` (`quote.object.ts`) refuses to present
 * an over-the-line quote no manager approved. An absent verdict (a quote
 * saved before the field existed) reads as not pending, so those quotes keep
 * their buttons.
 *
 * # Wording
 *
 * Each success message names the quote by its title, its name (`{{ record.name }}`,
 * the action's own record). Accept alone asks first: it cannot be undone from
 * the quote — the quote freezes, its opportunity closes as won and its order is
 * created. Every other move can be walked back by another action.
 *
 * Accept's two sentences say what the shipped switches do (#2752): the order
 * flow ships on and the contract flow off (#2558), so the order is announced
 * and the contract is offered from the order. An action's copy cannot read
 * whether a flow is switched on — `confirmText` binds `record` (and static
 * `params`) only, `visible` `record` and `current_user` — so the switched-on
 * contract draft is named as a condition rather than as a second wording.
 * The success message cannot name the order either: an `operation: 'update'`
 * answers with the quote, which holds no link to its order (the order holds
 * the Source Quote), so it points to the quote's Orders list, which shows the
 * order once the page refreshes — the order is created inside the accepting
 * write, before the action answers (`test/quote-accept-copy.test.ts`).
 */

export const SubmitQuoteForReviewAction: Action = {
  name: 'submit_quote_for_review',
  label: 'Submit for Review',
  objectName: 'crm_quote',
  icon: 'send',
  operation: 'update',
  patch: { status: 'in_review' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status == "draft" && current_user.can("crm_quote", "edit")`,
  successMessage: 'Quote {{ record.name }} submitted for review.',
  refreshAfter: true,
};

export const MarkQuotePresentedAction: Action = {
  name: 'mark_quote_presented',
  label: 'Mark Presented',
  objectName: 'crm_quote',
  icon: 'presentation',
  operation: 'update',
  patch: { status: 'presented' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status == "in_review" && current_user.can("crm_quote", "edit")
    && (!has(record.discount_approval_status) || record.discount_approval_status != "pending")`,
  successMessage: 'Quote {{ record.name }} marked as presented.',
  refreshAfter: true,
};

export const AcceptQuoteAction: Action = {
  name: 'accept_quote',
  label: 'Accept',
  objectName: 'crm_quote',
  icon: 'check-circle',
  operation: 'update',
  patch: { status: 'accepted' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && record.status == "presented" && current_user.can("crm_quote", "edit")`,
  confirmText:
    'Accept this quote? It is frozen, its opportunity is closed as won and an order is created; if the sale needs a contract, draft it from the order. Where an administrator has switched on automatic contract drafting, a contract is drafted as well.',
  successMessage: 'Quote {{ record.name }} accepted. Its order has been created: find it under Orders on this quote.',
  refreshAfter: true,
};

export const RejectQuoteAction: Action = {
  name: 'reject_quote',
  label: 'Reject',
  objectName: 'crm_quote',
  icon: 'x-circle',
  operation: 'update',
  patch: { status: 'rejected' },
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "in_review" || record.status == "presented") && current_user.can("crm_quote", "edit")
    && (!has(record.discount_approval_status) || record.discount_approval_status != "pending")`,
  successMessage: 'Quote {{ record.name }} rejected. Revise it to make a new offer.',
  refreshAfter: true,
};

export const ReviseQuoteAction: Action = {
  name: 'revise_quote',
  label: 'Revise',
  objectName: 'crm_quote',
  icon: 'rotate-ccw',
  operation: 'update',
  patch: { status: 'draft' },
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "in_review" || record.status == "rejected") && current_user.can("crm_quote", "edit")
    && (!has(record.discount_approval_status) || record.discount_approval_status != "pending")`,
  successMessage: 'Quote {{ record.name }} is back at Draft.',
  refreshAfter: true,
};

/**
 * Print Quote — print the quote to a PDF and hand it to the rep who clicks it
 * as a download (REQ-0008 phase 1, #2312).
 *
 * The target is `@objectstack/service-print`'s door, `POST
 * /api/v1/print/records`, which `PrintServicePlugin` mounts (composed by the
 * app package, `src/sales/index.ts`, beside Print Contract). The door prints the record on `quote_print_page`
 * (`../pages/quote_print.page.ts`) in headless Chromium under the caller's own
 * principal. The body is the door's whole request: the clicked record's id
 * (`recordIdParam`) and the three constant fields (`bodyExtra`); `app` is the
 * console route segment a quote opens in.
 *
 * Since 19.0.0-next.4 (objectstack#39076) the door answers the PDF itself,
 * the console saves it as a download named `<quote name>.pdf`, and NOTHING is
 * stored on the quote: through 19.0.0-next.3 the service filed the PDF under
 * the quote's attachments, and that attachment write was what moved the quote
 * to Presented. Printing therefore no longer presents a quote. The rep sends
 * the PDF and clicks Mark Presented (`mark_quote_presented` above); an upload
 * of the printed PDF to the quote's attachments still presents it through
 * `quote_print_presented` (`../flows/quote-print-presented.flow.ts`).
 *
 * `quote_print_page` is deliberately NOT the quote's default record page (the
 * maintainer's ruling on #2312: the working page stays as it is). The door
 * prints any record page of the object that declares `print` since 18.3.0
 * (objectstack#26583); on 18.2.0 it refused every page but the default.
 *
 * `visible` keeps the gate it had through 19.0.0-next.3, when the door judged
 * EDIT access to the quote and the right to CREATE an attachment: `crm_user`
 * reads quotes and attachments and holds neither, so the button is not drawn
 * for it. Since 19.0.0-next.4 the door needs read access alone, so the gate is
 * now HotCRM's own choice, not the door's; whether readers may print is left
 * to the maintainer (hotcrm#2943) rather than widened by a version bump. The
 * door re-judges every print anyway — an impersonation session, a record the
 * caller cannot read, a print engine that is not configured
 * (`OS_PRINT_CHROMIUM_PATH` or `OS_PRINT_BROWSER_ENDPOINT`, and
 * `OS_PRINT_CONSOLE_URL`) each reach the user as the action's error.
 *
 * `record` puts it in the quote record page's ⋯ menu (the quote's one header
 * button is its status step, `actionLayout` in `../objects/quote.object.ts`)
 * and in the quote list's row menu.
 */
export const PrintQuoteAction: Action = {
  name: 'print_quote',
  label: 'Print Quote',
  objectName: 'crm_quote',
  icon: 'printer',
  type: 'api',
  target: '/api/v1/print/records',
  method: 'POST',
  // One print per record: the door takes one record id.
  execution: 'perRecord',
  recordIdParam: 'recordId',
  bodyExtra: { app: 'app.objectstack.hotcrm', object: 'crm_quote', page: 'quote_print_page' },
  visible: P`current_user.can("crm_quote", "edit") && current_user.can("sys_attachment", "create")`,
  successMessage: 'Quote PDF downloaded.',
  locations: ['record'],
  refreshAfter: true,
};
