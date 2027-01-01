// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { HIGH_VALUE_DEAL_AMOUNT, LARGE_DEAL_AMOUNT } from '../objects/_thresholds';
type Flow = Automation.Flow;

/**
 * Large Deal Approval — tiered sign-off for large deals, submitted by the rep
 * (hotcrm#3206, Part of #3205).
 *
 * ## Submitted with Submit for Approval, never by a save
 *
 * A deal at or over `LARGE_DEAL_AMOUNT` shows Submit for Approval
 * (`submit_opportunity_approval`); the rep decides when, at any open stage.
 * The button writes `approval_requested: true` as the rep;
 * `opportunity_lifecycle` judges that write (an open deal at or over the line,
 * no Large Deal Approval already pending, no Qualification or Status Change
 * approval pending, since the platform holds one pending approval per record)
 * and stamps `submitted_by` and `approval_amount` on it. This flow opens the
 * request on that write, and its first write clears the flag again. Before
 * #3206 every save of a deal at or over the line was a submission (#2334, the
 * resubmission after a rejection; #2944, the re-approval of an approved deal
 * raised above its Approved Amount); both are superseded: a save never
 * submits.
 *
 * ## The deal is not locked
 *
 * Both approval nodes declare `lockRecord: false`: while the request is
 * pending the rep keeps working the deal, adds products and changes the
 * Amount. What is approved is the amount at submission: `approval_amount`,
 * which the approval routes on (over `HIGH_VALUE_DEAL_AMOUNT` adds the Sales
 * Director) and which `mark_approved` writes to `approved_amount`. The gates
 * that hold an unapproved large deal are the app's, in `opportunity_lifecycle`
 * (no Proposal, Negotiation or Closed Won) and `quote_workflow` (its quotes are
 * not submitted for review, presented or accepted).
 *
 * ## Who approves (as a contract, `contract-approval.flow.ts`)
 *
 * Level 1, a sales manager: anyone holding `crm_sales_manager`, the first to
 * decide decides. When the submitter holds that position themselves, their
 * direct manager decides instead (`direct_manager_review`), and with no
 * manager, another sales manager. Level 2, over `HIGH_VALUE_DEAL_AMOUNT`, a
 * sales director; skipped when the person who approved level 1 holds the
 * director position. Nobody approves their own deal (`excludeSubmitter`), and
 * an empty position is rescued to an administrator (`admin_rescue`).
 *
 * ## Requests opened before #3206
 *
 * A request opened by the previous version of this flow was opened with
 * `lockRecord: true`, and the platform judges a request's lock off the node
 * configuration it was opened with, so such a deal stays locked until that
 * request is decided or recalled, then unlocks. Its run resumes on the node
 * ids it suspended at (`manager_review`, `director_signoff`), which this
 * version keeps, so the decision lands as before and the result stands.
 * Measured across an upgrade in
 * `test/opportunity-approval-in-flight-upgrade.test.ts`.
 *
 * `approval_status` mirrors the live request (`approvalStatusField`). A
 * rejection or a recall hands the deal back; the rep revises it and submits
 * it again with the button.
 */

/** The write that submits the deal: the button's flag turning on. */
export const OPPORTUNITY_SUBMITTED_NOW = P`has(record.approval_requested) && record.approval_requested == true
  && (!has(previous.approval_requested) || previous.approval_requested != true)
  && has(record.amount) && record.amount != null && record.amount >= ${LARGE_DEAL_AMOUNT}
  && (!has(record.approval_status) || record.approval_status == null || record.approval_status != "pending")
  && (!has(record.stage) || (record.stage != "closed_won" && record.stage != "closed_lost"))`;

/**
 * Whether the deal's owner is the user who submitted it, and so the submitter
 * the platform tells the outcome (#2371 row 5). Each term is guarded, so the
 * pair partitions every run. `record.updated_by` is the submitting write's
 * writer, the person who pressed the button (on a request opened before
 * #3206, whose save sent the deal).
 */
const OWNER_SUBMITTED = P`has(vars.oppRecord) && has(vars.oppRecord.owner_id) && vars.oppRecord.owner_id != null
  && has(record.updated_by) && record.updated_by != null && record.updated_by == vars.oppRecord.owner_id`;
const OWNER_DID_NOT_SUBMIT = P`!has(vars.oppRecord) || !has(vars.oppRecord.owner_id) || vars.oppRecord.owner_id == null
  || !has(record.updated_by) || record.updated_by == null || record.updated_by != vars.oppRecord.owner_id`;

/**
 * The amount the request decides on, read off the deal as the run started:
 * `approval_amount`, stamped with the submission. A run opened before #3206
 * has none, and its deal was locked since, so its Amount is that figure.
 * TOTALITY: `vars.`-scoped `has` + `!= null` on each read; an unreadable
 * amount is `null`.
 */
const SUBMITTED_AMOUNT = `(has(vars.oppRecord) && vars.oppRecord != null && has(vars.oppRecord.approval_amount) && vars.oppRecord.approval_amount != null
  ? vars.oppRecord.approval_amount
  : (has(vars.oppRecord) && vars.oppRecord != null && has(vars.oppRecord.amount) && vars.oppRecord.amount != null ? vars.oppRecord.amount : null))`;

/** The submitter holds the Sales Manager position: their own manager decides level 1. */
const SUBMITTER_IS_MANAGER = 'has(vars.submitterSeat) && vars.submitterSeat != null';

/** Whoever approved level 1 holds the Sales Director position. */
const LEVEL1_IS_DIRECTOR = 'has(vars.level1DirectorSeat) && vars.level1DirectorSeat != null';

/** The deal carries the amount it was submitted at (every request opened since #3206). */
const SUBMITTED_SET = 'has(vars.oppRecord) && vars.oppRecord != null && has(vars.oppRecord.approval_amount) && vars.oppRecord.approval_amount != null';

/**
 * Level 2 is due: the amount submitted is over the director line, and level 1
 * was not approved by a director. A request opened before #3206 carries no
 * submitted amount, and its deal was locked since, so its Amount is that
 * figure. The two edges are written in opposite polarity and partition every
 * run (`test/deal-threshold-parity.test.ts` holds the pair); an unreadable
 * amount lands on `mark_approved`: the manager has already approved it.
 */
export const OPPORTUNITY_NEEDS_DIRECTOR = `!(${LEVEL1_IS_DIRECTOR}) && (((${SUBMITTED_SET}) && vars.oppRecord.approval_amount > ${HIGH_VALUE_DEAL_AMOUNT})
  || (!(${SUBMITTED_SET}) && has(vars.oppRecord) && vars.oppRecord != null && has(vars.oppRecord.amount) && vars.oppRecord.amount != null
    && vars.oppRecord.amount > ${HIGH_VALUE_DEAL_AMOUNT}))`;
export const OPPORTUNITY_LEVEL1_DECIDES = `(${LEVEL1_IS_DIRECTOR}) || ((${SUBMITTED_SET}) && vars.oppRecord.approval_amount <= ${HIGH_VALUE_DEAL_AMOUNT})
  || (!(${SUBMITTED_SET}) && (!has(vars.oppRecord) || vars.oppRecord == null || !has(vars.oppRecord.amount) || vars.oppRecord.amount == null
    || vars.oppRecord.amount <= ${HIGH_VALUE_DEAL_AMOUNT}))`;

/** The request the level-1 approval opened, whichever of its two nodes ran. */
const LEVEL1_REQUEST = cel`has(vars.manager_review) && has(vars.manager_review.requestId) ? vars.manager_review.requestId
  : (has(vars.direct_manager_review) && has(vars.direct_manager_review.requestId) ? vars.direct_manager_review.requestId : "")`;

/** A recall resumes down `reject` too (#2349); its decision reads `recall`. */
// Spliced with `expression()`: the `P` tag JSON-quotes an interpolated string.
const RECALLED = (node: string) => `has(vars.${node}) && has(vars.${node}.decision) && vars.${node}.decision == "recall"`;
const recalled = (node: string) => expression(RECALLED(node), 'cel');
const notRecalled = (node: string) => expression(`!(${RECALLED(node)})`, 'cel');

const review = (approvers: Array<{ type: 'manager' | 'position'; value: string }>, fallback?: string) => ({
  approvers,
  excludeSubmitter: true,
  ...(fallback
    ? { onEmptyApprovers: 'fallback' as const, fallbackApprovers: [{ type: 'position' as const, value: fallback }] }
    // ⛔ Never an org-owner approver as an empty-bench workaround: with
    // `first_response` it makes an org owner a routine approver of every deal.
    // `admin_rescue` is the rescue when the position is empty.
    : { onEmptyApprovers: 'admin_rescue' as const }),
  behavior: 'first_response' as const,
  // hotcrm#3040 ruling A, extended to this flow: no restore of the prior
  // values on reject or recall. The rejection's own writes stand, as on 19.0,
  // and a deal sent back keeps the figures it was sent with.
  restorePriorValues: false,
  // hotcrm#3206: the deal is worked while its approval is pending.
  lockRecord: false,
  approvalStatusField: 'approval_status',
});

export const OpportunityApprovalFlow: Flow = {
  name: 'opportunity_approval',
  label: 'Large Deal Approval',
  // No amounts in the description or a step's name (#2706): the docs embed draws both, and the amounts
  // live in the conditions below, which the embed draws too.
  description: 'Tiered approval for large opportunities, submitted with Submit for Approval: a sales manager reviews each one (a sales manager\'s own manager, when a sales manager submits), and a sales director also signs off the largest. The deal stays editable while it is pending, and the amount it was submitted at is what is approved.',
  type: 'record_change',
  status: 'active',
  // Elevated: the gate must engage whoever submits, and `mark_approved`
  // stamps readonly audit columns (#1666), which only a platform write lands.
  // The approval node opens its request under the platform identity and
  // re-attaches the deciding user for attribution; the submitter is still the
  // person whose write started the run.
  runAs: 'system',

  variables: [
    { name: 'opportunityId', type: 'text', isInput: true, isOutput: false },
  ],

  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (submitted for approval)',
      // An update only: a deal is never created submitted (the flag defaults
      // to false and the button acts on a saved deal).
      config: { objectName: 'crm_opportunity', triggerType: 'record-after-update', condition: OPPORTUNITY_SUBMITTED_NOW },
    },
    {
      id: 'get_opportunity',
      type: 'get_record',
      label: 'Get Opportunity',
      config: { objectName: 'crm_opportunity', filter: { id: cel`record.id` }, outputVariable: 'oppRecord' },
    },
    {
      // The flag is a pulse: true only between the click and this write, so
      // the next Submit for Approval turns it on again.
      id: 'clear_request',
      type: 'update_record',
      label: 'Clear the Submission',
      config: { objectName: 'crm_opportunity', filter: { id: cel`record.id` }, fields: { approval_requested: false } },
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
    // The branches are on the edges, where the engine reads them.
    { id: 'check_submitter', type: 'decision', label: 'Submitted by a Sales Manager?' },

    // ── Level 1 ──
    { id: 'manager_review', type: 'approval', label: 'Sales Manager Review', config: review([{ type: 'position', value: 'crm_sales_manager' }]) },
    {
      id: 'direct_manager_review',
      type: 'approval',
      label: 'Direct Manager Review',
      config: review([{ type: 'manager', value: 'submitted_by' }], 'crm_sales_manager'),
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

    // ── Level 2 ──
    { id: 'check_high_value', type: 'decision', label: 'Over the Director Sign-off Threshold?' },
    { id: 'director_signoff', type: 'approval', label: 'Sales Director Sign-off', config: review([{ type: 'position', value: 'crm_sales_director' }]) },

    // ── Approved: the verdict, the date and the amount submitted ──
    {
      // From 18.0.0 the nodes after a decision run as the person who decided
      // (objectstack changeset `24321-resume-as-decider`), so this stamps the
      // approver as `updated_by`.
      id: 'mark_approved',
      type: 'update_record',
      label: 'Mark Approved',
      config: {
        objectName: 'crm_opportunity',
        filter: { id: cel`record.id` },
        // `approved_amount`: the amount submitted (hotcrm#3206), not the
        // Amount as it stands now: the deal stayed editable while pending.
        fields: {
          approval_status: 'approved',
          approved_date: cel`isoDatetime(now())`,
          approved_amount: expression(SUBMITTED_AMOUNT, 'cel'),
        },
      },
    },
    {
      // ── One notice per decision (#2371 row 5) ──
      // The platform tells the SUBMITTER the outcome in the inbox
      // (`approval.approved` / `approval.rejected`). The owner's email stays
      // here (the platform sends none), and the owner's inbox notice is sent
      // only when the platform's does not reach them: when someone else
      // submitted the deal (`check_owner_submitted_*`).
      id: 'notify_approved',
      type: 'notify',
      label: 'Email Owner — Approved',
      config: {
        recipients: [cel`has(oppRecord.owner_id) ? oppRecord.owner_id : null`],
        channels: ['email'],
        topic: 'opportunity_approved',
        template: 'crm.opportunity_approved',
        templateData: { name: cel`oppRecord.name` },
        actionUrl: '/crm_opportunity/{{record.id}}',
      },
    },

    // ── Rejection: notify owner ──
    // The approval node's mirror has already written `rejected`, as the person
    // who decided. ⛔ No `update_record` here restates it (#2061).
    {
      id: 'notify_rejected',
      type: 'notify',
      label: 'Email Owner — Rejected',
      config: {
        recipients: [cel`has(oppRecord.owner_id) ? oppRecord.owner_id : null`],
        channels: ['email'],
        severity: 'warning',
        topic: 'opportunity_rejected',
        template: 'crm.opportunity_rejected',
        templateData: { name: cel`oppRecord.name` },
        actionUrl: '/crm_opportunity/{{record.id}}',
      },
    },

    { id: 'check_owner_submitted_approved', type: 'decision', label: 'Owner Submitted?' },
    {
      id: 'notify_approved_inbox',
      type: 'notify',
      label: 'Notify Owner — Approved',
      config: {
        recipients: [cel`has(oppRecord.owner_id) ? oppRecord.owner_id : null`],
        channels: ['inbox'],
        topic: 'opportunity_approved',
        template: 'crm.opportunity_approved',
        templateData: { name: cel`oppRecord.name` },
        actionUrl: '/crm_opportunity/{{record.id}}',
      },
    },
    { id: 'check_owner_submitted_rejected', type: 'decision', label: 'Owner Submitted?' },
    {
      id: 'notify_rejected_inbox',
      type: 'notify',
      label: 'Notify Owner — Rejected',
      config: {
        recipients: [cel`has(oppRecord.owner_id) ? oppRecord.owner_id : null`],
        channels: ['inbox'],
        severity: 'warning',
        topic: 'opportunity_rejected',
        template: 'crm.opportunity_rejected',
        templateData: { name: cel`oppRecord.name` },
        actionUrl: '/crm_opportunity/{{record.id}}',
      },
    },

    { id: 'end', type: 'end', label: 'End' },
  ],

  edges: [
    { id: 'e1', source: 'start', target: 'get_opportunity', type: 'default' },
    { id: 'e2', source: 'get_opportunity', target: 'clear_request', type: 'default' },
    { id: 'e_clear', source: 'clear_request', target: 'get_submitter_seat', type: 'default' },
    { id: 'e_seat', source: 'get_submitter_seat', target: 'check_submitter', type: 'default' },
    // The pair partitions: the same predicate, in both polarities.
    { id: 'e_submitter_manager', source: 'check_submitter', target: 'direct_manager_review', type: 'conditional',
      label: 'A sales manager submitted', condition: expression(SUBMITTER_IS_MANAGER, 'cel') },
    { id: 'e_submitter_other', source: 'check_submitter', target: 'manager_review', type: 'conditional',
      label: 'Someone else submitted', condition: expression(`!(${SUBMITTER_IS_MANAGER})`, 'cel') },

    // Level-1 decisions. ── A recall is not a rejection (#2349) ── The
    // platform resumes a RECALLED request down the `reject` edge; the decision
    // the resume lands as `vars.<nodeId>.decision` tells them apart. Both
    // edges carry the label (the resume picks among them by it), and their
    // conditions partition in opposite polarity. A decision that cannot be
    // read notifies.
    { id: 'e3', source: 'manager_review', target: 'get_level1_decision', type: 'default', label: 'approve' },
    { id: 'e4', source: 'manager_review', target: 'notify_rejected', type: 'conditional', label: 'reject', condition: notRecalled('manager_review') },
    { id: 'e4_recall', source: 'manager_review', target: 'end', type: 'conditional', label: 'reject', condition: recalled('manager_review') },
    { id: 'e_direct_approve', source: 'direct_manager_review', target: 'get_level1_decision', type: 'default', label: 'approve' },
    { id: 'e_direct_reject', source: 'direct_manager_review', target: 'notify_rejected', type: 'conditional', label: 'reject', condition: notRecalled('direct_manager_review') },
    { id: 'e_direct_recall', source: 'direct_manager_review', target: 'end', type: 'conditional', label: 'reject', condition: recalled('direct_manager_review') },
    { id: 'e_level1_decision', source: 'get_level1_decision', target: 'get_level1_director_seat', type: 'default' },
    { id: 'e_level1_seat', source: 'get_level1_director_seat', target: 'check_high_value', type: 'default' },

    // Tier gate: the edges are the live sites, and they partition.
    { id: 'e5', source: 'check_high_value', target: 'director_signoff', type: 'conditional',
      condition: expression(OPPORTUNITY_NEEDS_DIRECTOR, 'cel'), label: 'Over the threshold' },
    { id: 'e6', source: 'check_high_value', target: 'mark_approved', type: 'conditional',
      condition: expression(OPPORTUNITY_LEVEL1_DECIDES, 'cel'), label: 'Standard' },

    // Director decision. A recall here ends the run the same way.
    { id: 'e7', source: 'director_signoff', target: 'mark_approved', type: 'default', label: 'approve' },
    { id: 'e8', source: 'director_signoff', target: 'notify_rejected', type: 'conditional', label: 'reject', condition: notRecalled('director_signoff') },
    { id: 'e8_recall', source: 'director_signoff', target: 'end', type: 'conditional', label: 'reject', condition: recalled('director_signoff') },

    // Terminal branches
    { id: 'e9', source: 'mark_approved', target: 'notify_approved', type: 'default' },
    { id: 'e10', source: 'notify_approved', target: 'check_owner_submitted_approved', type: 'default' },
    { id: 'e12', source: 'notify_rejected', target: 'check_owner_submitted_rejected', type: 'default' },

    // The owner's inbox notice (#2371 row 5): partitioned in opposite polarity.
    { id: 'e13', source: 'check_owner_submitted_approved', target: 'end', type: 'conditional',
      label: 'Owner submitted', condition: OWNER_SUBMITTED },
    { id: 'e14', source: 'check_owner_submitted_approved', target: 'notify_approved_inbox', type: 'conditional',
      label: 'Someone else submitted', condition: OWNER_DID_NOT_SUBMIT },
    { id: 'e15', source: 'notify_approved_inbox', target: 'end', type: 'default' },
    { id: 'e16', source: 'check_owner_submitted_rejected', target: 'end', type: 'conditional',
      label: 'Owner submitted', condition: OWNER_SUBMITTED },
    { id: 'e17', source: 'check_owner_submitted_rejected', target: 'notify_rejected_inbox', type: 'conditional',
      label: 'Someone else submitted', condition: OWNER_DID_NOT_SUBMIT },
    { id: 'e18', source: 'notify_rejected_inbox', target: 'end', type: 'default' },
  ],
};
