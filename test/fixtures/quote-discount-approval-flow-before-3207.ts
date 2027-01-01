// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

// The Quote Discount Approval flow exactly as it shipped before hotcrm#3207 (hotcrm 47b52ca05),
// kept only so `test/quote-approval-in-flight-upgrade.test.ts` can open a request on it
// and decide it after an upgrade to the shipped flow. Not registered by any package.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../../src/sales/objects/_thresholds';
type Flow = Automation.Flow;

/**
 * Quote discount approval (#2751, the maintainer's ruling A of 2026-11-25).
 *
 * Submit for Review used to set a quote to In Review and nothing else: no
 * approver, nothing in anyone's approvals Inbox, the quote still editable,
 * and anyone who could edit it (its submitter too) could present it. Now a
 * quote whose Discount %, or any line's, is above
 * `QUOTE_DISCOUNT_APPROVAL_PERCENT` opens an approval request for the Sales
 * Managers when it is submitted:
 *
 * - **Who decides:** the `crm_sales_manager` position, first answer wins. The
 *   submitter is never among the approvers (`excludeSubmitter`), so a manager
 *   who submits their own quote waits for another manager; when that leaves
 *   nobody, the request goes to the organization's administrators
 *   (`onEmptyApprovers: 'admin_rescue'`, as `opportunity_approval`'s), never
 *   through on its own.
 * - **While it waits:** the quote is locked (`lockRecord`), so neither its
 *   prices nor its status move — Mark Presented, Reject, Revise and Edit are
 *   all refused `RECORD_LOCKED`. So are its lines: from ObjectStack 19 the
 *   platform's detail-row lock (`bindDetailRowLockHook`, bound by
 *   `@objectstack/plugin-approvals` beside the record lock) refuses adding,
 *   changing, removing or moving a master-detail line of a held record, the
 *   last line included. ⛔ HotCRM writes no line freeze of its own for it
 *   (AGENTS.md Scope rule 2: this card waited for that lock, ruling
 *   7157473292 item 4).
 * - **Approved:** the platform's mirror writes `approved` to Discount Approval,
 *   and `stamp_approved_discount` records the discount the manager approved
 *   (the deeper of the quote's Discount % and Highest Line Discount % as
 *   submitted). The quote stays In Review; Mark Presented then passes
 *   `discount_approval_before_presented`, for that discount or a smaller one.
 * - **Rejected, or recalled by the submitter:** the quote goes back to Draft.
 *   A recall is not an approval, so it lands where a rejection does, as a
 *   recalled travel request does (`expense_request_approval`).
 *
 * A quote at or under the line on its own discount and on every line opens
 * nothing: the start condition does not hold, so it is In Review with no
 * request and is presented as before. That is "skip", not "auto-pass": no
 * request row is written for a decision nobody had to take, and Discount
 * Approval stays Not Required.
 *
 * Notices: the platform tells the submitter the outcome in their Inbox
 * (`approval.approved` / `approval.rejected`), and the approvers get the
 * request in theirs. This flow sends nothing of its own.
 *
 * `runAs: 'system'`: the rationale is beside the declaration below.
 */

/** Discount %, or the deepest line's, above the line. Total: an absent figure is no discount. */
export const QUOTE_DISCOUNT_NEEDS_APPROVAL = P`((has(record.discount) && record.discount != null && record.discount > ${QUOTE_DISCOUNT_APPROVAL_PERCENT})
  || (has(record.max_line_discount) && record.max_line_discount != null && record.max_line_discount > ${QUOTE_DISCOUNT_APPROVAL_PERCENT}))`;

/**
 * A save that moves the quote INTO In Review, or creates it In Review (the New
 * form offers the status). `previous.status` keeps a write that leaves it
 * there (the mirror's own `pending` stamp, `stamp_approved_discount`) from
 * opening a second request; the insert run's null `previous` reads as a
 * submission. A new quote has no lines yet, so on that run only its own
 * Discount % can put it over the line.
 */
export const QUOTE_SUBMITTED_NOW = P`has(record.status) && record.status == "in_review"
  && (!has(previous.status) || previous.status != "in_review")`;

const both = (a: { source: string }, b: { source: string }) => ({ dialect: 'cel' as const, source: `(${a.source}) && (${b.source})` });

export const QuoteDiscountApprovalFlowBefore3207: Flow = {
  name: 'quote_discount_approval',
  label: 'Quote Discount Approval',
  // Drawn as the subtitle of the manual's embed (hotcrm#2913), so it names the
  // line rather than its value: the start condition carries the value.
  description: "When a quote whose discount, or any line's, is above the approval line is submitted for review: a sales manager approves or rejects it. Rejected goes back to Draft.",
  type: 'record_change',
  status: 'active',
  // Elevated for the reasons `opportunity_approval` gives: the gate must engage
  // for a submission written by any writer, a user-less one included, and the
  // closing writes land on a record the approval node held locked. The
  // approval node still records the user whose save started the run as the
  // submitter, so `excludeSubmitter` judges the person, not the platform.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (quote over the discount line submitted for review)',
      config: {
        objectName: 'crm_quote',
        // One flow for both events (protocol 19, `flow-create-update-pair`):
        // a quote edited into In Review, and one created In Review.
        triggerType: 'record-after-write',
        condition: both(QUOTE_SUBMITTED_NOW, QUOTE_DISCOUNT_NEEDS_APPROVAL),
      },
    },
    {
      id: 'manager_review',
      type: 'approval',
      label: 'Sales Manager Review',
      config: {
        approvers: [{ type: 'position', value: 'crm_sales_manager' }],
        excludeSubmitter: true,
        // Explicit, as on `opportunity_approval`: the mechanism the node
        // depends on when the bench is empty (or holds only the submitter).
        onEmptyApprovers: 'admin_rescue',
        behavior: 'first_response',
        lockRecord: true,
        approvalStatusField: 'discount_approval_status',
      },
    },
    {
      id: 'stamp_approved_discount',
      type: 'update_record',
      label: 'Record the Approved Discount',
      config: {
        objectName: 'crm_quote',
        filter: { id: cel`record.id` },
        // The deeper of the two discounts as submitted; an absent one is no discount.
        fields: {
          approved_discount: cel`(has(record.max_line_discount) && record.max_line_discount != null
            && (!has(record.discount) || record.discount == null || record.max_line_discount > record.discount))
            ? record.max_line_discount : (has(record.discount) && record.discount != null ? record.discount : 0)`,
        },
      },
    },
    {
      id: 'back_to_draft',
      type: 'update_record',
      label: 'Back to Draft',
      config: { objectName: 'crm_quote', filter: { id: cel`record.id` }, fields: { status: 'draft' } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'manager_review', type: 'default' },
    { id: 'e_approve', source: 'manager_review', target: 'stamp_approved_discount', type: 'default', label: 'approve' },
    // A rejection and a recall both resume down `reject` (#2349); both go back to Draft.
    { id: 'e_reject', source: 'manager_review', target: 'back_to_draft', type: 'default', label: 'reject' },
    { id: 'e_stamped_end', source: 'stamp_approved_discount', target: 'end', type: 'default' },
    { id: 'e_draft_end', source: 'back_to_draft', target: 'end', type: 'default' },
  ],
};
