// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { HIGH_VALUE_DEAL_AMOUNT } from '../../sales/objects/_thresholds';
type Flow = Automation.Flow;
type FlowEdge = Flow['edges'][number];

/**
 * Quote approval: by discount and by the excess over the opportunity's
 * approved amount (hotcrm#3207, #3208, Part of #3205). The flow keeps its name
 * `quote_discount_approval` and the node id `manager_review` from #2751, so a
 * request opened before this card resumes on it.
 *
 * ## Which quotes
 *
 * `quote_approval_status` (`../objects/quote.approval.hook.ts`) decides, on
 * the save that submits the quote for review: a line's effective discount
 * against its list price over 30%, a discount that cannot be judged (no list
 * price, no lines), or a subtotal of 100,000 or more above the opportunity's
 * approved amount. It stamps the Approval Reason and the Approval Amount (the
 * Subtotal); this flow starts on a submission that carries an Approval Amount,
 * and a quote that needs nothing carries none.
 *
 * ## Level 1, a sales manager; level 2 over 500,000, a sales director
 *
 * The order approval's steps (`src/sales/flows/sales-order-approval.flow.ts`,
 * the contract approval's): anyone holding `crm_sales_manager`, the first to
 * decide decides; a sales manager's own quote goes to their direct manager
 * (`direct_manager_review`, and with none, another sales manager). Over
 * `HIGH_VALUE_DEAL_AMOUNT` (500,000; exactly that stays at level 1) on the
 * Approval Amount, a sales director too, skipped when the person who approved
 * level 1 holds that position. Nobody approves their own quote
 * (`excludeSubmitter`); an empty position goes to an administrator
 * (`admin_rescue`).
 *
 * ## While it waits, and after
 *
 * Every step locks the quote (`lockRecord`), its lines too (the platform's
 * detail-row lock); the submitter can recall. Each step mirrors its verdict to
 * Discount Approval (`approvalStatusField`). When it reads Approved,
 * `quote_approval_status` stamps the Approved Subtotal and the Approved
 * Discount % from the quote as it stands (as submitted: it was locked). The
 * quote stays In Review, and Mark Presented takes it on. A rejection or a
 * recall at any level sends it back to Draft.
 *
 * ## Requests opened before hotcrm#3207
 *
 * They wait at `manager_review`, which keeps its configuration. Decided after
 * the upgrade, an approval goes on to the end (such a quote carries no
 * Approval Amount, so no director step is added), and the hook stamps what was
 * approved from the quote as it stands; a rejection goes back to Draft.
 * Measured across an upgrade in `test/quote-approval-in-flight-upgrade.test.ts`.
 *
 * Notices: the platform's own (`approval.requested`, `approval.approved`,
 * `approval.rejected`); the submitter's toast on submission is the hook's.
 *
 * `runAs: 'system'`: the closing write lands on a quote the approval holds
 * locked, and the gate must engage whoever submits.
 */

/** The submission needs approval: `quote_approval_status` stamped its Approval Amount. */
export const QUOTE_NEEDS_APPROVAL = P`has(record.approval_amount) && record.approval_amount != null`;

/**
 * A save that moves the quote INTO In Review, or creates it In Review (the New
 * form offers the status). `previous.status` keeps a write that leaves it
 * there (the mirror's own `pending` stamp) from opening a second request; the
 * insert run's null `previous` reads as a submission.
 */
export const QUOTE_SUBMITTED_NOW = P`has(record.status) && record.status == "in_review"
  && (!has(previous.status) || previous.status != "in_review")`;

const both = (a: { source: string }, b: { source: string }) => ({ dialect: 'cel' as const, source: `(${a.source}) && (${b.source})` });

/** The submitter holds the Sales Manager position: their own manager decides level 1. */
const SUBMITTER_IS_MANAGER = 'has(vars.submitterSeat) && vars.submitterSeat != null';

/** Whoever approved level 1 holds the Sales Director position. */
const LEVEL1_IS_DIRECTOR = 'has(vars.level1DirectorSeat) && vars.level1DirectorSeat != null';

/**
 * Level 2 is due: the Approval Amount, read off the quote after level 1, is
 * over the line. A request opened before hotcrm#3207 carries none, so it is
 * decided at level 1, as it was opened.
 */
const DIRECTOR_DUE = `has(vars.quoteRecord) && vars.quoteRecord != null
  && has(vars.quoteRecord.approval_amount) && vars.quoteRecord.approval_amount != null
  && vars.quoteRecord.approval_amount > ${HIGH_VALUE_DEAL_AMOUNT}`;

/** Level 2 runs: due, and level 1 was not approved by a director. */
export const QUOTE_NEEDS_DIRECTOR = `(${DIRECTOR_DUE}) && !(${LEVEL1_IS_DIRECTOR})`;

/** The request the level-1 approval opened, whichever of its two nodes ran. */
const LEVEL1_REQUEST = cel`has(vars.manager_review) && has(vars.manager_review.requestId) ? vars.manager_review.requestId
  : (has(vars.direct_manager_review) && has(vars.direct_manager_review.requestId) ? vars.direct_manager_review.requestId : "")`;

/** One step, the order approval's, mirrored to Discount Approval. */
const review = (approvers: Array<{ type: 'manager' | 'position'; value: string }>, fallback?: string) => ({
  approvers,
  excludeSubmitter: true,
  ...(fallback
    ? { onEmptyApprovers: 'fallback' as const, fallbackApprovers: [{ type: 'position' as const, value: fallback }] }
    : { onEmptyApprovers: 'admin_rescue' as const }),
  behavior: 'first_response' as const,
  // hotcrm#3040 ruling A, on every approval of this app: a reject or a recall
  // does not put back the values from before the submitting save. The flow
  // writes the outcome itself, and what was submitted stays, as on 19.0.
  restorePriorValues: false,
  lockRecord: true,
  approvalStatusField: 'discount_approval_status',
});

/** A rejection and a recall both resume down `reject` (#2349), and both go back to Draft. */
const rejectEdge = (node: string): FlowEdge =>
  ({ id: `e_${node}_reject`, source: node, target: 'back_to_draft', type: 'default', label: 'reject' });

export const QuoteDiscountApprovalFlow: Flow = {
  name: 'quote_discount_approval',
  label: 'Quote Approval',
  // Drawn as the subtitle of the manual's embed (hotcrm#2913), so it names the
  // lines rather than their values: the hook and the branch carry the values.
  description: "When a quote that needs approval is submitted for review (a discount against the list price over the approval line or not judgeable, or a subtotal above the opportunity's approved amount): a sales manager approves it (a sales manager's own manager, when a sales manager submits), and a sales director also approves the largest quotes. Rejected or recalled, it goes back to Draft.",
  type: 'record_change',
  status: 'active',
  // Elevated for the reasons `sales_order_approval` gives: the gate must
  // engage whoever submits, and the closing write (Back to Draft) lands on a
  // quote the approval holds locked, which only a platform write may. The
  // approval nodes still record the person whose save started the run as the
  // submitter, so `excludeSubmitter` judges the person, not the platform.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (quote that needs approval submitted for review)',
      config: {
        objectName: 'crm_quote',
        // One flow for both events (protocol 19, `flow-create-update-pair`):
        // a quote edited into In Review, and one created In Review.
        triggerType: 'record-after-write',
        condition: both(QUOTE_SUBMITTED_NOW, QUOTE_NEEDS_APPROVAL),
      },
    },
    {
      id: 'get_submitter_seat',
      type: 'get_record',
      label: 'Is the Submitter a Sales Manager?',
      config: {
        objectName: 'sys_user_position',
        filter: { user_id: cel`has(record.submitted_by) && record.submitted_by != null ? record.submitted_by : ""`, position: 'crm_sales_manager', organization_id: cel`record.organization_id` },
        fields: ['id', 'user_id'],
        outputVariable: 'submitterSeat',
      },
    },
    { id: 'check_submitter', type: 'decision', label: 'Submitted by a Sales Manager?' },
    {
      id: 'manager_review',
      type: 'approval',
      label: 'Sales Manager Review',
      config: review([{ type: 'position', value: 'crm_sales_manager' }]),
    },
    {
      id: 'direct_manager_review',
      type: 'approval',
      label: 'Direct Manager Review',
      config: review([{ type: 'manager', value: 'submitted_by' }], 'crm_sales_manager'),
    },
    {
      id: 'get_quote',
      type: 'get_record',
      label: 'Get Quote',
      config: { objectName: 'crm_quote', filter: { id: cel`record.id` }, outputVariable: 'quoteRecord' },
    },
    {
      id: 'get_level1_decision',
      type: 'get_record',
      label: 'Who Approved Level 1',
      config: {
        objectName: 'sys_approval_action',
        filter: { request_id: LEVEL1_REQUEST, action: 'approve', organization_id: cel`record.organization_id` },
        fields: ['id', 'actor_id'],
        outputVariable: 'level1Decision',
      },
    },
    {
      id: 'get_level1_director_seat',
      type: 'get_record',
      label: 'Is That Approver a Sales Director?',
      config: {
        objectName: 'sys_user_position',
        filter: {
          user_id: cel`has(vars.level1Decision) && vars.level1Decision != null && has(vars.level1Decision.actor_id) && vars.level1Decision.actor_id != null ? vars.level1Decision.actor_id : ""`,
          position: 'crm_sales_director',
          organization_id: cel`record.organization_id`,
        },
        fields: ['id', 'user_id'],
        outputVariable: 'level1DirectorSeat',
      },
    },
    { id: 'check_director', type: 'decision', label: 'Sales Director Approval Needed?' },
    {
      id: 'director_review',
      type: 'approval',
      label: 'Sales Director Review',
      config: review([{ type: 'position', value: 'crm_sales_director' }]),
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
    { id: 'e_start', source: 'start', target: 'get_submitter_seat', type: 'default' },
    { id: 'e_seat', source: 'get_submitter_seat', target: 'check_submitter', type: 'default' },
    // The pair partitions: the same predicate, in both polarities.
    { id: 'e_submitter_manager', source: 'check_submitter', target: 'direct_manager_review', type: 'conditional',
      label: 'A sales manager submitted', condition: expression(SUBMITTER_IS_MANAGER, 'cel') },
    { id: 'e_submitter_other', source: 'check_submitter', target: 'manager_review', type: 'conditional',
      label: 'Someone else submitted', condition: expression(`!(${SUBMITTER_IS_MANAGER})`, 'cel') },
    // `e_approve` and `e_reject` keep #2751's edge ids off `manager_review`.
    { id: 'e_approve', source: 'manager_review', target: 'get_quote', type: 'default', label: 'approve' },
    { id: 'e_reject', source: 'manager_review', target: 'back_to_draft', type: 'default', label: 'reject' },
    { id: 'e_direct_manager_approve', source: 'direct_manager_review', target: 'get_quote', type: 'default', label: 'approve' },
    rejectEdge('direct_manager_review'),
    { id: 'e_quote', source: 'get_quote', target: 'get_level1_decision', type: 'default' },
    { id: 'e_level1_decision', source: 'get_level1_decision', target: 'get_level1_director_seat', type: 'default' },
    { id: 'e_level1_seat', source: 'get_level1_director_seat', target: 'check_director', type: 'default' },
    { id: 'e_director_due', source: 'check_director', target: 'director_review', type: 'conditional',
      label: 'Over the line', condition: expression(QUOTE_NEEDS_DIRECTOR, 'cel') },
    { id: 'e_director_not_due', source: 'check_director', target: 'end', type: 'conditional',
      label: 'Level 1 decides', condition: expression(`!(${QUOTE_NEEDS_DIRECTOR})`, 'cel') },
    { id: 'e_director_approve', source: 'director_review', target: 'end', type: 'default', label: 'approve' },
    rejectEdge('director_review'),
    { id: 'e_draft_end', source: 'back_to_draft', target: 'end', type: 'default' },
  ],
};
