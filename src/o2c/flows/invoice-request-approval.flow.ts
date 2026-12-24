// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;
type FlowEdge = Flow['edges'][number];
type FlowNode = Flow['nodes'][number];

/**
 * Invoice request approval (hotcrm#3057, part of #3050): three levels by
 * reporting line — sales manager → senior manager → finance (the maintainer,
 * 2026-12-22), found the way an expense report finds its manager (2026-12-23,
 * option A; `src/expense/flows/expense-report-approval.flow.ts`).
 *
 * 1. **Manager Review** — the requester's manager (`sys_user.manager_id` of
 *    Requested By), a `manager` approver on `requested_by`.
 * 2. **Senior Manager Review** — that manager's own manager. The platform's
 *    `manager` approver resolves the submitter's manager only, so the flow
 *    reads the first manager's user record, stamps their manager into the
 *    request's Senior Approver, and the step is a `field` approver on it.
 * 3. **Accounts Receivable Review** — the `crm_ar_accountant` position.
 *
 * ## Missing people
 *
 * A level with no manager, or whose manager is the requester, is skipped
 * (the `check_manager` and `check_senior` decisions): with neither manager
 * the request goes straight to finance. With nobody in Accounts Receivable,
 * an administrator decides (`onEmptyApprovers: 'admin_rescue'`). Every step
 * sets `excludeSubmitter`, so nobody approves their own request. A manager
 * step whose slate is still empty (the manager left the organization) is
 * rescued to an administrator the same way.
 *
 * ## Who decides now
 *
 * **Approver** names the person deciding: stamped with the manager before
 * Manager Review and with the senior manager before theirs, cleared for the
 * finance step (a position). Awaiting My Approval lists on it.
 *
 * ## The status is written here
 *
 * As the expense report's: `runAs: 'system'` (the closing writes land on a
 * record the approval holds locked), approval nodes with `lockRecord` and
 * `first_response`, and the closing writes setting the status themselves:
 * To Invoice once finance approves, Rejected on any rejection, and Withdrawn
 * when the requester recalls the request from the approval (the recall is
 * told apart from a rejection by the decision the resume lands as). A
 * Withdrawn or Rejected request is corrected and submitted again, which
 * starts a new run.
 *
 * ## Who is told (hotcrm#3060, the parent's 「子单 9」)
 *
 * - **Approved** — once finance's level approves and the request is To
 *   Invoice, everyone holding Accounts Receivable is told it is in their To
 *   Invoice queue (`notify_to_invoice`, template `crm.invoice_request_to_invoice`).
 * - **Rejected** — at any level, the requester is told, with the request to
 *   correct and send again or cancel (`notify_rejected`,
 *   `crm.invoice_request_rejected`).
 * - **Recalled** — nobody: the requester withdrew it themselves, as on the
 *   account and the opportunity approvals.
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
 * The first manager has a manager of their own who is neither the requester
 * nor the first manager. Read off the request as stamped, so the decision and
 * the field approver read the same value.
 */
export const HAS_SENIOR = P`has(vars.requestRecord) && vars.requestRecord != null
  && has(vars.requestRecord.senior_approver) && vars.requestRecord.senior_approver != null && vars.requestRecord.senior_approver != ""`;
export const NO_SENIOR = P`!has(vars.requestRecord) || vars.requestRecord == null
  || !has(vars.requestRecord.senior_approver) || vars.requestRecord.senior_approver == null || vars.requestRecord.senior_approver == ""`;

/** The senior manager to stamp: the first manager's manager, unless that is the requester or the first manager. */
const SENIOR = cel`has(vars.managerRecord) && vars.managerRecord != null
  && has(vars.managerRecord.manager_id) && vars.managerRecord.manager_id != null && vars.managerRecord.manager_id != ""
  && (!has(vars.requesterRecord.id) || vars.managerRecord.manager_id != vars.requesterRecord.id)
  && (!has(vars.managerRecord.id) || vars.managerRecord.manager_id != vars.managerRecord.id)
  ? vars.managerRecord.manager_id : null`;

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

const review = (approvers: Array<{ type: 'manager' | 'field' | 'position'; value: string }>) => ({
  approvers,
  excludeSubmitter: true,
  onEmptyApprovers: 'admin_rescue' as const,
  behavior: 'first_response' as const,
  lockRecord: true,
});

/**
 * What differs between the two flows that run these three levels: the
 * object, its entry, and the status written once finance approves. A red
 * reversal request (hotcrm#3059, `./invoice-reversal-approval.flow.ts`) goes
 * through the same approval as an invoice request (maintainer, 2026-12-18:
 * 「红冲走同样审批」), so both are built here and cannot drift. Each object
 * carries the same `requested_by`, `approver` and `senior_approver` fields.
 *
 * `afterApproved` and `afterRejected` are nodes run in order after that
 * closing write and before the end: the invoice request's notices
 * (hotcrm#3060), the red reversal request's (hotcrm#3077). A flow that names
 * none goes from the closing write straight to the end.
 */
export interface ThreeLevelApproval {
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
}

/** `head` → each of `tail` in order → `end`; the last edge keeps `endId`. */
const chainToEnd = (head: string, tail: FlowNode[], endId: string): FlowEdge[] => {
  const ids = [head, ...tail.map((n) => n.id)];
  return ids.map((source, i) => (i === ids.length - 1
    ? { id: endId, source, target: 'end', type: 'default' as const }
    : { id: `e_${source}_${ids[i + 1]}`, source, target: ids[i + 1]!, type: 'default' as const }));
};

export const threeLevelApprovalFlow = (o: ThreeLevelApproval): Flow => {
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
        id: 'get_manager',
        type: 'get_record',
        label: 'Get Manager',
        config: { objectName: 'sys_user', filter: { id: cel`vars.requesterRecord.manager_id` }, outputVariable: 'managerRecord' },
      },
      {
        id: 'stamp_approvers',
        type: 'update_record',
        label: 'Stamp the Manager and the Senior Manager',
        config: setRecord({ approver: cel`vars.requesterRecord.manager_id`, senior_approver: SENIOR }),
      },
      {
        id: 'manager_review',
        type: 'approval',
        label: 'Manager Review',
        config: review([{ type: 'manager', value: 'requested_by' }]),
      },
      {
        id: 'get_request',
        type: 'get_record',
        label: o.getRecordLabel,
        config: { objectName: o.objectName, filter: { id: cel`record.id` }, outputVariable: 'requestRecord' },
      },
      { id: 'check_senior', type: 'decision', label: 'Has a Senior Manager?' },
      {
        id: 'stamp_senior',
        type: 'update_record',
        label: 'Stamp the Senior Manager as Approver',
        config: setRecord({ approver: cel`vars.requestRecord.senior_approver` }),
      },
      {
        id: 'senior_review',
        type: 'approval',
        label: 'Senior Manager Review',
        config: review([{ type: 'field', value: 'senior_approver' }]),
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
        config: setRecord({ approver: null }),
      },
      {
        id: 'finance_review',
        type: 'approval',
        label: 'Accounts Receivable Review',
        config: review([{ type: 'position', value: 'crm_ar_accountant' }]),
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
      { id: 'e_has_manager', source: 'check_manager', target: 'get_manager', type: 'conditional', label: 'Has a manager', condition: HAS_MANAGER },
      { id: 'e_no_manager', source: 'check_manager', target: 'clear_stamps', type: 'conditional', label: 'No manager', condition: NO_MANAGER },
      { id: 'e_manager', source: 'get_manager', target: 'stamp_approvers', type: 'default' },
      { id: 'e_stamped', source: 'stamp_approvers', target: 'manager_review', type: 'default' },
      { id: 'e_manager_approve', source: 'manager_review', target: 'get_request', type: 'default', label: 'approve' },
      ...rejectEdges('manager_review'),
      { id: 'e_request', source: 'get_request', target: 'check_senior', type: 'default' },
      { id: 'e_has_senior', source: 'check_senior', target: 'stamp_senior', type: 'conditional', label: 'Has a senior manager', condition: HAS_SENIOR },
      { id: 'e_no_senior', source: 'check_senior', target: 'clear_approver', type: 'conditional', label: 'No senior manager', condition: NO_SENIOR },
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

/** The request, by its number, for the notices. */
const NOTICE_DATA = { number: cel`has(record.request_number) ? record.request_number : ""` };

export const InvoiceRequestApprovalFlow: Flow = threeLevelApprovalFlow({
  name: 'invoice_request_approval',
  label: 'Invoice Request Approval',
  description: "When an invoice request is submitted: the requester's manager, then that manager's manager, then Accounts Receivable decide it. A level with no manager is skipped; with nobody in Accounts Receivable an administrator decides. Once approved Accounts Receivable is told; a rejection tells the requester.",
  objectName: 'crm_invoice_request',
  startLabel: 'Start (invoice request submitted)',
  triggerType: 'record-after-update',
  condition: INVOICE_REQUEST_SUBMITTED_NOW,
  getRecordLabel: 'Get Request',
  approved: { id: 'mark_to_invoice', label: 'Mark To Invoice', status: 'to_invoice' },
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
      id: 'notify_rejected',
      type: 'notify',
      label: 'Notify Requester — Rejected',
      config: {
        recipients: [cel`has(record.requested_by) ? record.requested_by : null`],
        channels: ['inbox'],
        severity: 'warning',
        topic: 'invoice_request_rejected',
        template: 'crm.invoice_request_rejected',
        templateData: NOTICE_DATA,
        actionUrl: '/crm_invoice_request/{{record.id}}',
      },
    },
  ],
});
