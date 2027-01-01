// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';
import { QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../../sales/objects/_thresholds';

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
 * | Revise               | In Review, Presented, Rejected | Draft |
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
 * # While a quote approval is pending (#2751, #2850, hotcrm#3207)
 *
 * A quote that needs approval (`quote_approval_status`, `../objects/quote.approval.hook.ts`)
 * waits for a sales manager when it is submitted for review
 * (`quote_discount_approval`), and the approval locks it, so
 * every write of its status is refused `RECORD_LOCKED` until the request is
 * decided. Mark Presented, Reject and Revise are therefore not offered while
 * Discount Approval reads Pending (each `visible`'s last term): the
 * submitter takes a quote back with the approval's own Recall, which returns
 * it to Draft. ⛔ Hiding them is the courtesy half, never the control: the
 * lock refuses the same writes at every door, and `quote_approval_status`
 * refuses to present a quote that needs an approval it does not have. An absent verdict (a quote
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
 * Accept's confirmation leads with its question and what it does (the
 * opportunity won, an order created), then states what it needs in short
 * sentences (hotcrm#3022): the Signed Copy (`requiredWhen` on the field); on
 * a large deal, the opportunity's Large Deal Approval (`quote_workflow`'s
 * held-deal refusal, judged on the larger of the deal's Amount and the
 * quote's subtotal); and any other approval on the opportunity still pending
 * or rejected (the status-change or qualification approval an administrator
 * may arm), named as a class rather than counted. A rep used to learn the
 * approval only from a 409 after confirming. It is a sentence, not a greyed
 * button: `disabled` binds the quote and `current_user` only, and the
 * approvals live on the opportunity, so no predicate here can read them. It
 * names the approval and the field, not the line's figure: the manuals name
 * the flow that holds a value rather than copy it (`crm_revenue_quotes`).
 * The contract is left to the manuals: the order flow ships on and the
 * contract flow off (#2752, #2558), so the order is what is announced.
 *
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
  // Says who reviews (#2946 item 7). Whether THIS quote went for approval is
  // the server's to say (hotcrm#3207): `quote_approval_status` judges the
  // lines against their list price and the subtotal against the opportunity,
  // which no predicate here can read, and its notice under this toast gives
  // the card's sentence for the outcome.
  successMessage: `Quote {{ record.name }} submitted for review. A discount above ${QUOTE_DISCOUNT_APPROVAL_PERCENT}% against the list price, a discount that cannot be judged, or a subtotal above the opportunity's approved amount goes to a sales manager for approval; otherwise nobody else reviews the quote, so click Mark Presented when you send it.`,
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
    'Accept this quote? It cannot be undone: its opportunity is closed as won and an order is created. Upload the customer\'s signed copy to Signed Copy first. A quote that needs approval must be approved first (Discount Approval: Approved). On a large deal, the opportunity must have passed its Large Deal Approval (Approval Status: Approved). Another approval still pending or rejected on the opportunity also blocks Accept.',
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
  // Presented too (hotcrm#3207 rule 7): the customer counters, the quote goes
  // back to Draft, is changed and submitted again.
  visible: P`has(record.status) && (record.status == "in_review" || record.status == "presented" || record.status == "rejected") && current_user.can("crm_quote", "edit")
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
 * the quote's attachments, and that attachment write moved the quote to
 * Presented through a flow, `quote_print_presented`. That flow is retired
 * (maintainer, PR #2948: 「删掉那条流程。」): printing moves no status, and
 * Mark Presented (`mark_quote_presented` above) is the one way a quote is
 * presented.
 *
 * `quote_print_page` is deliberately NOT the quote's default record page (the
 * maintainer's ruling on #2312: the working page stays as it is). The door
 * prints any record page of the object that declares `print` since 18.3.0
 * (objectstack#26583); on 18.2.0 it refused every page but the default.
 *
 * Whoever can read the quote may print it (maintainer, PR #2948: 「只有查看权限的人能不能打印
 * B」), so `visible` reads no permission. Since 19.0.0-next.4 the door needs
 * read access alone; through 19.0.0-next.3 it also needed edit access and the
 * right to create an attachment, which the button used to mirror.
 *
 * What `visible` reads is the approval (hotcrm#3209, Part of #3205): the
 * button is not offered while Print Status holds the quote, its opportunity
 * awaiting its Large Deal Approval or the quote awaiting its own approval
 * (`print_status`, written by `quote_approval_status`,
 * `../objects/quote.approval.hook.ts`), for everyone, administrators included.
 * The record says why in Print Status. Hiding the button is the whole of it, as ruled
 * (2026-12-30, 「页面和列表上看不到打印按钮就够了」): the door is not refused,
 * so a direct call still prints. A quote with no Print Status (saved before
 * the field existed) keeps the button, as before, unless its quote approval is
 * pending. The list's query selects the fields the button's predicate names
 * (measured on 19.1.0: the All Quotes grid's `select` carries `print_status`
 * and `discount_approval_status`); the list's side panel reads the whole record.
 *
 * The door judges every print — an impersonation session, a record the
 * caller cannot read, a print engine that is not configured
 * (`OS_PRINT_CHROMIUM_PATH` or `OS_PRINT_BROWSER_ENDPOINT`, and
 * `OS_PRINT_CONSOLE_URL`, which names the console with its `/_console` base)
 * each reach the user as the action's error. `test/print-read-access.test.ts`
 * drives the door as a reader and as a non-reader.
 *
 * `record` puts it in the quote record page's ⋯ menu (the quote's one header
 * button is its status step, `actionLayout` in `../objects/quote.object.ts`)
 * and, from the quote list, in the ⋯ menu of the side panel a row opens
 * (measured on 19.1.0: the All Quotes grid draws no row menu of its own).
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
  // hotcrm#3209: hidden while an approval holds the quote (above). Total: a
  // page's first render holds no record yet, which offers nothing, and a
  // quote saved before the field holds no Print Status, which offers it
  // unless its quote approval is pending.
  visible: P`has(record.id) && (((!has(record.print_status) || record.print_status == null)
      && !(has(record.discount_approval_status) && record.discount_approval_status == "pending"))
    || (has(record.print_status) && record.print_status != null
      && record.print_status != "opportunity_unapproved" && record.print_status != "quote_unapproved"))`,
  successMessage: 'Quote PDF downloaded.',
  locations: ['record'],
  refreshAfter: true,
};
