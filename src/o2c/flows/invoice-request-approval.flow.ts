// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;
type FlowEdge = Flow['edges'][number];
type FlowNode = Flow['nodes'][number];

/**
 * Invoice request approval (hotcrm#3144, part of #3050): two levels — the
 * requester's direct manager, then Accounts Receivable (filed and dispatched
 * by the maintainer on 2026-12-25, replacing the three levels of #3057). The
 * manager is found the way an expense report finds its manager
 * (`src/expense/flows/expense-report-approval.flow.ts`).
 *
 * 1. **Manager Review** — the requester's manager (`sys_user.manager_id` of
 *    Requested By), a `manager` approver on `requested_by`.
 * 2. **Accounts Receivable Review** — the `crm_ar_accountant` position. The
 *    accountant checks the billing details on the request while deciding:
 *    approving confirms them, and a request with a detail wrong is rejected,
 *    corrected by the rep and submitted again. Nobody ticks the Billing Info
 *    any more; the request shows a **Billing Details Reminder** when the
 *    details are used for the first time, differ from the last approved
 *    request, or changed on the account after the submit
 *    (`invoice_request_billing`, `../objects/invoice_request.hook.ts`).
 *
 * ## Missing people
 *
 * With no manager, or a manager who is the requester, the request goes
 * straight to Accounts Receivable (the `check_manager` decision). With nobody
 * in Accounts Receivable, an administrator decides (`onEmptyApprovers:
 * 'admin_rescue'`). Every step sets `excludeSubmitter`, so nobody approves
 * their own request. A manager step whose slate is still empty (the manager
 * left the organization) is rescued to an administrator the same way.
 *
 * ## Requests already in approval at the upgrade
 *
 * A run waits at an approval step under that step's id, and after the
 * upgrade the platform continues it on this definition (a code-loaded flow
 * keeps no earlier version to resume on: `resolveResumeTarget`,
 * `@objectstack/service-automation`; a step id it cannot find fails the run
 * and strands the request In Approval). So the second level of the three
 * stays here, for those requests only — **Senior Manager Review**
 * (`senior_review`, a `field` approver on the request's Senior Approver):
 *
 *   - **Waiting at the second level** — stays with the senior manager who
 *     has it in their Inbox; once they approve, Accounts Receivable decides,
 *     as before.
 *   - **Waiting at the first level** — the request was stamped with its
 *     senior manager when it was submitted, so once the manager approves the
 *     senior manager still decides (`check_senior`), then Accounts
 *     Receivable: a request finishes the route it was submitted into.
 *   - **Waiting at Accounts Receivable** — unchanged.
 *
 * A request submitted after the upgrade carries no Senior Approver (the
 * stamp writes it empty), so it never reaches that step. The step and the
 * field go once no request In Approval names a Senior Approver
 * (deliberate, AGENTS.md rule 11; the upgrade notes in the changeset say so).
 *
 * ## Who decides now
 *
 * **Approver** names the person deciding: stamped with the manager before
 * Manager Review (and, for a request from before the upgrade, with the senior
 * manager before theirs), cleared for the Accounts Receivable step (a
 * position). Awaiting My Approval lists on it.
 *
 * ## The status is written here
 *
 * As the expense report's: `runAs: 'system'` (the closing writes land on a
 * record the approval holds locked), approval nodes with `lockRecord` and
 * `first_response`, and the closing writes setting the status themselves:
 * To Invoice once Accounts Receivable approves, Rejected on any rejection, and
 * Withdrawn when the requester recalls the request from the approval (the
 * recall is told apart from a rejection by the decision the resume lands as).
 * A Withdrawn or Rejected request is corrected and submitted again, which
 * starts a new run.
 *
 * ## Who is told (hotcrm#3060, the parent's 「子单 9」)
 *
 * - **Approved** — once Accounts Receivable approves and the request is To
 *   Invoice, everyone holding Accounts Receivable is told it is in their To
 *   Invoice queue (`notify_to_invoice`, template `crm.invoice_request_to_invoice`).
 * - **Rejected** — at any level, the requester is told, and the owner when that
 *   is somebody else now (the order changed hands, hotcrm#3288), with the comment the
 *   approver gave and the request to correct and send again or cancel
 *   (`notify_rejected`, `crm.invoice_request_rejected`; hotcrm#3229). A
 *   rejected request is sent again, so the request carries one `reject`
 *   action per run: the one read (`get_rejection`) is on the approval step
 *   of this run that rejected (`REJECTING_STEP_REQUEST`).
 * - **Recalled** — nobody by this flow. The platform tells the approver it
 *   waited on, and the submitter when somebody else recalled it (hotcrm#3288).
 *
 * The requester hears of each outcome once (hotcrm#3228). A rejection is this
 * flow's notice alone: every step says `outcomeNotice: 'flow_on_reject'`, so
 * the platform sends no "request rejected" notice of its own. An approval is
 * the platform's "request approved" notice alone, since this flow tells
 * Accounts Receivable, not the requester.
 *
 * Inbox only, as the account's and the opportunity's approval results. The
 * Accounts Receivable holders are read in the request's own organization.
 * Registering an invoice tells the requester too: that is
 * `invoice_registered_notice`, on the invoice. These notices are this flow's
 * own (`afterApproved` / `afterRejected`); the red reversal approval built by
 * the same function passes its own (hotcrm#3077).
 *
 * ## Entry
 *
 * A save that moves the request to In Approval. A request is always born a
 * draft (the state machine's `initialStates`), so there is no insert twin.
 */

/** Entry: a save that moves the request to In Approval. */
export const INVOICE_REQUEST_SUBMITTED_NOW = P`has(record.status) && record.status == "in_approval"
  && (!has(previous.status) || previous.status != "in_approval")`;

/** The requester has a manager who is not themselves. */
export const HAS_MANAGER = P`has(vars.requesterRecord) && vars.requesterRecord != null
  && has(vars.requesterRecord.manager_id) && vars.requesterRecord.manager_id != null && vars.requesterRecord.manager_id != ""
  && (!has(vars.requesterRecord.id) || vars.requesterRecord.manager_id != vars.requesterRecord.id)`;
export const NO_MANAGER = P`!has(vars.requesterRecord) || vars.requesterRecord == null
  || !has(vars.requesterRecord.manager_id) || vars.requesterRecord.manager_id == null || vars.requesterRecord.manager_id == ""
  || (has(vars.requesterRecord.id) && vars.requesterRecord.manager_id == vars.requesterRecord.id)`;

/**
 * A request submitted before the upgrade to two levels (hotcrm#3144), whose
 * run was waiting at Manager Review: the three-level approval stamped its
 * senior manager on submit. Read off the request as stamped, so the decision
 * and the field approver read the same value. A request submitted since
 * carries none.
 */
export const HAS_SENIOR = P`has(vars.requestRecord) && vars.requestRecord != null
  && has(vars.requestRecord.senior_approver) && vars.requestRecord.senior_approver != null && vars.requestRecord.senior_approver != ""`;
export const NO_SENIOR = P`!has(vars.requestRecord) || vars.requestRecord == null
  || !has(vars.requestRecord.senior_approver) || vars.requestRecord.senior_approver == null || vars.requestRecord.senior_approver == ""`;

const STEPS = ['manager_review', 'senior_review', 'finance_review'] as const;
type Step = (typeof STEPS)[number];
const RECALLED: Record<Step, ReturnType<typeof P>> = {
  manager_review: P`has(vars.manager_review) && has(vars.manager_review.decision) && vars.manager_review.decision == "recall"`,
  senior_review: P`has(vars.senior_review) && has(vars.senior_review.decision) && vars.senior_review.decision == "recall"`,
  finance_review: P`has(vars.finance_review) && has(vars.finance_review.decision) && vars.finance_review.decision == "recall"`,
};
const NOT_RECALLED: Record<Step, ReturnType<typeof P>> = {
  manager_review: P`!has(vars.manager_review) || !has(vars.manager_review.decision) || vars.manager_review.decision != "recall"`,
  senior_review: P`!has(vars.senior_review) || !has(vars.senior_review.decision) || vars.senior_review.decision != "recall"`,
  finance_review: P`!has(vars.finance_review) || !has(vars.finance_review.decision) || vars.finance_review.decision != "recall"`,
};
const rejectEdges = (node: Step): FlowEdge[] => [
  { id: `e_${node}_reject`, source: node, target: 'mark_rejected', type: 'conditional', label: 'reject', condition: NOT_RECALLED[node] },
  { id: `e_${node}_recall`, source: node, target: 'mark_withdrawn', type: 'conditional', label: 'reject', condition: RECALLED[node] },
];

const review = (approvers: Array<{ type: 'manager' | 'field' | 'position'; value: string }>, recallBy: TwoLevelApproval['recallBy']) => ({
  approvers,
  ...(recallBy ? { recallBy } : {}),
  excludeSubmitter: true,
  onEmptyApprovers: 'admin_rescue' as const,
  behavior: 'first_response' as const,
  // hotcrm#3040 ruling A, on every approval of this app: a reject or a recall
  // does not put back the values from before the submitting save. The flow
  // writes the outcome itself, and what was submitted stays, as on 19.0.
  restorePriorValues: false,
  lockRecord: true,
  // hotcrm#3228: a rejection is told to the requester by this flow's own
  // `notify_rejected` (with the approver's comment and what to do next), so
  // the platform's generic "request rejected" notice would be a second notice
  // about the same event. An approval is still told by the platform: the
  // flow's approved notice goes to Accounts Receivable, not to the requester,
  // so the platform's is the requester's one notice then. Read on the step
  // whose decision ends the approval, which for a rejection is any of the three.
  outcomeNotice: 'flow_on_reject' as const,
});

/**
 * What differs between the two flows that run these two levels: the
 * object, its entry, and the status written once Accounts Receivable approves. A red
 * reversal request (hotcrm#3059, `./invoice-reversal-approval.flow.ts`) goes
 * through the same approval as an invoice request (maintainer, 2026-12-18:
 * 「红冲走同样审批」), so both are built here and cannot drift. Each object
 * carries the same `requested_by`, `approver` and `senior_approver` fields
 * (the last only for the requests from before the upgrade, above).
 *
 * `afterApproved` and `afterRejected` are nodes run in order after that
 * closing write and before the end: the invoice request's notices
 * (hotcrm#3060), the red reversal request's (hotcrm#3077). A flow that names
 * none goes from the closing write straight to the end.
 *
 * `handOff` is written with the Approver as the approval goes from one step
 * to the next (`stamp_senior`, `clear_approver`). The invoice request writes
 * its Quota Check empty there (hotcrm#3227), so `invoice_request_quota`
 * decides it again: between a decision and the approval's judgement of it the
 * request is held, and a quota refresh that came then skipped it.
 *
 * `recallBy` says who beside the submitter may recall. The invoice request
 * opens it to whoever may edit the request (`record_editors`, hotcrm#3288): a
 * request In Approval follows its order to a new owner, who must be able to
 * take it back, and the platform knows no narrower answer than that. So
 * everybody else who may edit it can recall it as well: the sales reps and
 * sales managers who open its account, finance, and an administrator
 * (`test/3288-invoice-request-new-owner.test.ts` lists them).
 */
export interface TwoLevelApproval {
  name: string;
  label: string;
  description: string;
  objectName: string;
  startLabel: string;
  triggerType: 'record-after-update' | 'record-after-create';
  condition: ReturnType<typeof P>;
  getRecordLabel: string;
  approved: { id: string; label: string; status: string };
  afterApproved?: FlowNode[];
  afterRejected?: FlowNode[];
  handOff?: Record<string, unknown>;
  recallBy?: 'record_editors';
}

/** `head` → each of `tail` in order → `end`; the last edge keeps `endId`. */
const chainToEnd = (head: string, tail: FlowNode[], endId: string): FlowEdge[] => {
  const ids = [head, ...tail.map((n) => n.id)];
  return ids.map((source, i) => (i === ids.length - 1
    ? { id: endId, source, target: 'end', type: 'default' as const }
    : { id: `e_${source}_${ids[i + 1]}`, source, target: ids[i + 1]!, type: 'default' as const }));
};

export const twoLevelApprovalFlow = (o: TwoLevelApproval): Flow => {
  const setRecord = (fields: Record<string, unknown>) => ({
    objectName: o.objectName,
    filter: { id: cel`record.id` },
    fields,
  });
  return {
    name: o.name,
    label: o.label,
    description: o.description,
    type: 'record_change',
    status: 'active',
    // Elevated for the reasons `expense_report_approval` gives: the gate must
    // engage whoever submits, and the closing writes land on a record the
    // approval node holds locked, which only a platform write may. The decider
    // is still attributed.
    runAs: 'system',
    variables: [],
    nodes: [
      {
        id: 'start',
        type: 'start',
        label: o.startLabel,
        config: { objectName: o.objectName, triggerType: o.triggerType, condition: o.condition },
      },
      {
        id: 'get_requester',
        type: 'get_record',
        label: 'Get Requester',
        config: { objectName: 'sys_user', filter: { id: cel`record.requested_by` }, outputVariable: 'requesterRecord' },
      },
      // The branches are on the edges, where the engine reads them.
      { id: 'check_manager', type: 'decision', label: 'Has a Manager?' },
      {
        // Senior Approver written empty: a resubmitted request from before the
        // upgrade drops the second level its first run stamped.
        id: 'stamp_approvers',
        type: 'update_record',
        label: 'Stamp the Manager as Approver',
        config: setRecord({ approver: cel`vars.requesterRecord.manager_id`, senior_approver: null }),
      },
      {
        id: 'manager_review',
        type: 'approval',
        label: 'Manager Review',
        config: review([{ type: 'manager', value: 'requested_by' }], o.recallBy),
      },
      {
        id: 'get_request',
        type: 'get_record',
        label: o.getRecordLabel,
        config: { objectName: o.objectName, filter: { id: cel`record.id` }, outputVariable: 'requestRecord' },
      },
      // The requests from before the upgrade only (above).
      { id: 'check_senior', type: 'decision', label: 'Submitted with a Senior Manager?' },
      {
        id: 'stamp_senior',
        type: 'update_record',
        label: 'Stamp the Senior Manager as Approver',
        config: setRecord({ approver: cel`vars.requestRecord.senior_approver`, ...o.handOff }),
      },
      {
        id: 'senior_review',
        type: 'approval',
        label: 'Senior Manager Review (requests from before two levels)',
        config: review([{ type: 'field', value: 'senior_approver' }], o.recallBy),
      },
      {
        // No manager: neither level runs, and a resubmitted request drops what
        // an earlier run stamped.
        id: 'clear_stamps',
        type: 'update_record',
        label: 'Straight to Accounts Receivable',
        config: setRecord({ approver: null, senior_approver: null }),
      },
      {
        id: 'clear_approver',
        type: 'update_record',
        label: 'Hand to Accounts Receivable',
        config: setRecord({ approver: null, ...o.handOff }),
      },
      {
        id: 'finance_review',
        type: 'approval',
        label: 'Accounts Receivable Review',
        config: review([{ type: 'position', value: 'crm_ar_accountant' }], o.recallBy),
      },
      {
        id: o.approved.id, type: 'update_record', label: o.approved.label,
        config: setRecord({ status: o.approved.status }),
      },
      ...(o.afterApproved ?? []),
      {
        id: 'mark_rejected', type: 'update_record', label: 'Mark Rejected',
        config: setRecord({ status: 'rejected' }),
      },
      ...(o.afterRejected ?? []),
      {
        id: 'mark_withdrawn', type: 'update_record', label: 'Mark Withdrawn (recalled)',
        config: setRecord({ status: 'withdrawn' }),
      },
      { id: 'end', type: 'end', label: 'End' },
    ],
    edges: [
      { id: 'e_start', source: 'start', target: 'get_requester', type: 'default' },
      { id: 'e_requester', source: 'get_requester', target: 'check_manager', type: 'default' },
      { id: 'e_has_manager', source: 'check_manager', target: 'stamp_approvers', type: 'conditional', label: 'Has a manager', condition: HAS_MANAGER },
      { id: 'e_no_manager', source: 'check_manager', target: 'clear_stamps', type: 'conditional', label: 'No manager', condition: NO_MANAGER },
      { id: 'e_stamped', source: 'stamp_approvers', target: 'manager_review', type: 'default' },
      { id: 'e_manager_approve', source: 'manager_review', target: 'get_request', type: 'default', label: 'approve' },
      ...rejectEdges('manager_review'),
      { id: 'e_request', source: 'get_request', target: 'check_senior', type: 'default' },
      { id: 'e_has_senior', source: 'check_senior', target: 'stamp_senior', type: 'conditional', label: 'Submitted with a senior manager', condition: HAS_SENIOR },
      { id: 'e_no_senior', source: 'check_senior', target: 'clear_approver', type: 'conditional', label: 'Two levels', condition: NO_SENIOR },
      { id: 'e_senior_stamped', source: 'stamp_senior', target: 'senior_review', type: 'default' },
      { id: 'e_senior_approve', source: 'senior_review', target: 'clear_approver', type: 'default', label: 'approve' },
      ...rejectEdges('senior_review'),
      { id: 'e_to_finance', source: 'clear_approver', target: 'finance_review', type: 'default' },
      { id: 'e_straight_to_finance', source: 'clear_stamps', target: 'finance_review', type: 'default' },
      { id: 'e_finance_approve', source: 'finance_review', target: o.approved.id, type: 'default', label: 'approve' },
      ...rejectEdges('finance_review'),
      ...chainToEnd(o.approved.id, o.afterApproved ?? [], 'e_approved_end'),
      ...chainToEnd('mark_rejected', o.afterRejected ?? [], 'e_rejected_end'),
      { id: 'e_withdrawn_end', source: 'mark_withdrawn', target: 'end', type: 'default' },
    ],
  };
};

/**
 * Who hears of a request: Requested By and its owner (hotcrm#3288); the
 * platform tells a person named twice once. `requestRecord` holds the request as it is now.
 */
export const REQUESTER_AND_OWNER = cel`!has(vars.requestRecord) || vars.requestRecord == null ? []
  : !has(vars.requestRecord.owner_id) || vars.requestRecord.owner_id == null || vars.requestRecord.owner_id == "" ? [vars.requestRecord.requested_by]
  : !has(vars.requestRecord.requested_by) || vars.requestRecord.requested_by == null || vars.requestRecord.requested_by == "" ? [vars.requestRecord.owner_id]
  : [vars.requestRecord.requested_by, vars.requestRecord.owner_id]`;

/** The request, by its number, for the notices. */
const NOTICE_DATA = { number: cel`has(record.request_number) ? record.request_number : ""` };

/**
 * The approval request of the step that rejected, in this run: the first
 * rejection ends the run, so exactly one step of it decided `reject`. A step
 * that approved before it carries `approve`, and a run before it (the request
 * sent again) is another run's variables, so neither is picked.
 */
export const REJECTING_STEP_REQUEST = cel`has(vars.finance_review) && has(vars.finance_review.decision) && vars.finance_review.decision == "reject" && has(vars.finance_review.requestId) ? vars.finance_review.requestId
  : has(vars.senior_review) && has(vars.senior_review.decision) && vars.senior_review.decision == "reject" && has(vars.senior_review.requestId) ? vars.senior_review.requestId
  : has(vars.manager_review) && has(vars.manager_review.decision) && vars.manager_review.decision == "reject" && has(vars.manager_review.requestId) ? vars.manager_review.requestId
  : ""`;

export const InvoiceRequestApprovalFlow: Flow = twoLevelApprovalFlow({
  name: 'invoice_request_approval',
  label: 'Invoice Request Approval',
  description: "When an invoice request is submitted: the requester's direct manager, then Accounts Receivable decide it; Accounts Receivable confirms the billing details by approving. With no manager it goes straight to Accounts Receivable; with nobody in Accounts Receivable an administrator decides. Once approved Accounts Receivable is told; a rejection tells the requester.",
  objectName: 'crm_invoice_request',
  startLabel: 'Start (invoice request submitted)',
  triggerType: 'record-after-update',
  condition: INVOICE_REQUEST_SUBMITTED_NOW,
  getRecordLabel: 'Get Request',
  approved: { id: 'mark_to_invoice', label: 'Mark To Invoice', status: 'to_invoice' },
  // A quota refresh that came while the request was held skipped it
  // (hotcrm#3227); the hand-off to the next step decides the check again.
  handOff: { quota_check: null },
  recallBy: 'record_editors',
  afterApproved: [
    {
      id: 'get_receivables',
      type: 'get_record',
      label: 'Get Accounts Receivable',
      config: {
        objectName: 'sys_user_position',
        filter: { position: 'crm_ar_accountant', organization_id: cel`record.organization_id` },
        fields: ['id', 'user_id'],
        limit: 200,
        outputVariable: 'receivablesHolders',
      },
    },
    {
      id: 'notify_to_invoice',
      type: 'notify',
      label: 'Notify Accounts Receivable — To Invoice',
      config: {
        recipients: [cel`has(vars.receivablesHolders) && vars.receivablesHolders != null ? vars.receivablesHolders.map(h, h.user_id) : []`],
        channels: ['inbox'],
        topic: 'invoice_request_to_invoice',
        template: 'crm.invoice_request_to_invoice',
        templateData: NOTICE_DATA,
        actionUrl: '/crm_invoice_request/{{record.id}}',
      },
    },
  ],
  afterRejected: [
    {
      id: 'get_rejection',
      type: 'get_record',
      label: 'Get the Rejection',
      config: {
        objectName: 'sys_approval_action',
        filter: { request_id: REJECTING_STEP_REQUEST, action: 'reject', organization_id: cel`record.organization_id` },
        fields: ['id', 'comment'],
        outputVariable: 'rejectionRecord',
      },
    },
    {
      // Read back: `record` is the request as submitted, and its order may
      // have changed hands since (hotcrm#3288).
      id: 'get_people',
      type: 'get_record',
      label: 'Get Requester and Owner',
      config: {
        objectName: 'crm_invoice_request',
        filter: { id: cel`record.id`, organization_id: cel`record.organization_id` },
        fields: ['id', 'requested_by', 'owner_id'],
        outputVariable: 'requestRecord',
      },
    },
    {
      id: 'notify_rejected',
      type: 'notify',
      label: 'Notify Requester — Rejected',
      config: {
        recipients: [REQUESTER_AND_OWNER],
        channels: ['inbox'],
        severity: 'warning',
        topic: 'invoice_request_rejected',
        template: 'crm.invoice_request_rejected',
        templateData: {
          ...NOTICE_DATA,
          comment: cel`has(vars.rejectionRecord) && vars.rejectionRecord != null && has(vars.rejectionRecord.comment) && vars.rejectionRecord.comment != null && vars.rejectionRecord.comment != "" ? vars.rejectionRecord.comment : "-"`,
        },
        actionUrl: '/crm_invoice_request/{{record.id}}',
      },
    },
  ],
});
