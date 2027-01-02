// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT } from '../objects/_thresholds';
import { contractLabel } from './_contract-label';
type Flow = Automation.Flow;
type FlowEdge = Flow['edges'][number];

/**
 * Change order approval (hotcrm#2809, Contracts 5 of #3084; the scope of
 * 2026-12-24). A change order is born In Approval, and this flow decides it
 * in the contract's own two levels (`./contract-approval.flow.ts`,
 * hotcrm#3086), with the same people:
 *
 * ## Level 1 — a sales manager
 *
 * Anyone holding the Sales Manager position may approve, the first to decide
 * decides. When the submitter holds that position, their direct manager
 * approves instead; with no manager (or themselves), another sales manager,
 * and with no other one an administrator.
 *
 * ## Level 2 — a sales director
 *
 * Added when the Value After Change is over CONTRACT_DIRECTOR_APPROVAL_AMOUNT
 * (exactly that amount stays at level 1), or when a framework agreement is set
 * to 0 (no ceiling, hotcrm#3089). Skipped when the person who approved level 1
 * holds the Sales Director position. There is no finance level (rule 1 of
 * the scope): once the change applies, Accounts Receivable is told
 * (`./contract-change-applied-notice.flow.ts`).
 *
 * Every step sets `excludeSubmitter`; an empty position goes to an
 * administrator.
 *
 * ## The outcome is written here
 *
 * `runAs: 'system'`, as the contract's approval: the closing writes land on a
 * change order the approval holds locked. Approved — the status, and who
 * approved each level (Approved By); the contract does not change yet: the
 * supplementary agreement signed by both sides is uploaded next, and that
 * save applies it (`contract_change_progress`). Rejected at any level, or
 * Recalled when the submitter withdraws it (told apart by the decision the
 * resume lands as, as on the invoice request): the change order is final and
 * stays on record, and the contract is unchanged.
 *
 * ## A termination (hotcrm#3279)
 *
 * A change order of the kind Termination takes the same levels, on the
 * contract's value. Once approved it does not wait for an agreement: the flow
 * moves it on to Applied itself, and that save makes the contract Terminated
 * (`contract_change_effect`), or Voided when the contract is no longer
 * Activated.
 *
 * ## Who is told
 *
 * The platform tells each approver a request is waiting, and the submitter
 * the outcome. On top of that, the submitter is told on approval to upload
 * the supplementary agreement (`notify_approved`), and on a rejection, with
 * the comment (`notify_rejected`). A recall tells nobody.
 *
 * ## Entry
 *
 * A change order's insert (born In Approval).
 */

/** Entry: a change order made, In Approval. */
export const CONTRACT_CHANGE_SUBMITTED = P`has(record.status) && record.status == "in_approval"`;

const SUBMITTER_IS_MANAGER = 'has(vars.submitterSeat) && vars.submitterSeat != null';

/**
 * Level 2 is due: the value after the change is over the line, or a framework
 * agreement goes to 0. Read off the change order as `get_change` re-reads it,
 * so the guard holds on every shape a `get_record` output can take.
 */
const DIRECTOR_DUE = `has(vars.changeRecord) && vars.changeRecord != null
  && has(vars.changeRecord.approval_amount) && vars.changeRecord.approval_amount != null
  && (vars.changeRecord.approval_amount > ${CONTRACT_DIRECTOR_APPROVAL_AMOUNT}
    || (has(vars.changeRecord.contract_form) && vars.changeRecord.contract_form == "framework"
      && vars.changeRecord.approval_amount <= 0))`;

const LEVEL1_IS_DIRECTOR = 'has(vars.level1DirectorSeat) && vars.level1DirectorSeat != null';

/** Level 2 runs: due, and level 1 was not approved by a director. */
export const CONTRACT_CHANGE_NEEDS_DIRECTOR = `(${DIRECTOR_DUE}) && !(${LEVEL1_IS_DIRECTOR})`;

const IS_TERMINATION = 'has(record.kind) && record.kind == "termination"';

const LEVEL1_REQUEST = cel`has(vars.manager_review) && has(vars.manager_review.requestId) ? vars.manager_review.requestId
  : (has(vars.direct_manager_review) && has(vars.direct_manager_review.requestId) ? vars.direct_manager_review.requestId : "")`;

const STEPS = ['manager_review', 'direct_manager_review', 'director_review'] as const;
type Step = (typeof STEPS)[number];
const recalled = (node: Step): string =>
  `has(vars.${node}) && has(vars.${node}.decision) && vars.${node}.decision == "recall"`;

/** A rejection and a recall both resume down `reject` (#2349); the decision tells them apart. */
const rejectEdges = (node: Step): FlowEdge[] => [
  { id: `e_${node}_reject`, source: node, target: 'mark_rejected', type: 'conditional', label: 'reject',
    condition: expression(`!(${recalled(node)})`, 'cel') },
  { id: `e_${node}_recall`, source: node, target: 'mark_recalled', type: 'conditional', label: 'reject',
    condition: expression(recalled(node), 'cel') },
];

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
});

const setChange = (fields: Record<string, unknown>) => ({
  objectName: 'crm_contract_change',
  filter: { id: cel`record.id` },
  fields,
});

/** Who approved each level, from the approval's own trail. */
const LEVEL1_ACTOR = cel`has(vars.level1Decision) && vars.level1Decision != null && has(vars.level1Decision.actor_id) && vars.level1Decision.actor_id != null ? vars.level1Decision.actor_id : null`;
const LEVEL2_ACTOR = cel`has(vars.level2Decision) && vars.level2Decision != null && has(vars.level2Decision.actor_id) && vars.level2Decision.actor_id != null ? vars.level2Decision.actor_id : null`;

/** The change order by its number and its contract by its label, for the notices. */
const NOTICE_DATA = {
  number: cel`has(record.change_number) && record.change_number != null ? string(record.change_number) : ""`,
  contract: contractLabel('vars.contractRecord'),
};

export const ContractChangeApprovalFlow: Flow = {
  name: 'contract_change_approval',
  label: 'Change Order Approval',
  description: "When a change order is made on an activated contract: a sales manager approves it (a sales manager's own manager, when a sales manager submits), and a sales director also approves when the value after the change is over the line or a framework agreement is set to 0. Approved, the submitter is told to upload the supplementary agreement; rejected, the submitter is told why. The contract changes only once the agreement is uploaded. A termination ends the contract as soon as it is approved.",
  type: 'record_change',
  status: 'active',
  // Elevated for the reasons `contract_approval` gives: the gate must engage
  // whoever submits, and the closing writes land on a change order the
  // approval holds locked, which only a platform write may. The decider is
  // still attributed (Approved By reads the approval action's actor).
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (change order made)',
      config: { objectName: 'crm_contract_change', triggerType: 'record-after-create', condition: CONTRACT_CHANGE_SUBMITTED },
    },
    {
      id: 'get_contract',
      type: 'get_record',
      label: 'Get Contract',
      config: {
        objectName: 'crm_contract',
        filter: { id: cel`record.crm_contract`, organization_id: cel`record.organization_id` },
        fields: ['id', 'contract_number', 'name'],
        outputVariable: 'contractRecord',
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
    {
      id: 'get_change',
      type: 'get_record',
      label: 'Get Change Order',
      config: {
        objectName: 'crm_contract_change',
        filter: { id: cel`record.id`, organization_id: cel`record.organization_id` },
        fields: ['id', 'approval_amount', 'contract_form'],
        outputVariable: 'changeRecord',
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
      id: 'get_level2_decision',
      type: 'get_record',
      label: 'Who Approved Level 2',
      config: {
        objectName: 'sys_approval_action',
        filter: {
          request_id: cel`has(vars.director_review) && has(vars.director_review.requestId) ? vars.director_review.requestId : ""`,
          action: 'approve',
          organization_id: cel`record.organization_id`,
        },
        fields: ['id', 'actor_id'],
        outputVariable: 'level2Decision',
      },
    },
    {
      id: 'mark_approved', type: 'update_record', label: 'Mark Approved',
      config: setChange({
        status: 'approved',
        manager_approver: LEVEL1_ACTOR,
        director_approver: LEVEL2_ACTOR,
      }),
    },
    { id: 'check_termination', type: 'decision', label: 'Is It a Termination?' },
    {
      // Becomes Voided instead when the contract is no longer Activated.
      id: 'apply_termination', type: 'update_record', label: 'Terminate the Contract',
      config: setChange({ status: 'applied' }),
    },
    {
      id: 'notify_approved',
      type: 'notify',
      label: 'Notify Submitter — Upload the Agreement',
      config: {
        recipients: [cel`has(record.submitted_by) ? record.submitted_by : null`],
        channels: ['inbox'],
        topic: 'contract_change_approved',
        template: 'crm.contract_change_approved',
        templateData: NOTICE_DATA,
        actionUrl: '/crm_contract_change/{{record.id}}',
      },
    },
    {
      id: 'mark_rejected', type: 'update_record', label: 'Mark Rejected',
      config: setChange({ status: 'rejected' }),
    },
    {
      id: 'get_rejection',
      type: 'get_record',
      label: 'Get the Rejection',
      config: {
        objectName: 'sys_approval_action',
        filter: { object_name: 'crm_contract_change', record_id: cel`record.id`, action: 'reject', organization_id: cel`record.organization_id` },
        fields: ['id', 'comment'],
        outputVariable: 'rejectionRecord',
      },
    },
    {
      id: 'notify_rejected',
      type: 'notify',
      label: 'Notify Submitter — Rejected',
      config: {
        recipients: [cel`has(record.submitted_by) ? record.submitted_by : null`],
        channels: ['inbox'],
        severity: 'warning',
        topic: 'contract_change_rejected',
        template: 'crm.contract_change_rejected',
        templateData: {
          ...NOTICE_DATA,
          comment: cel`has(vars.rejectionRecord) && vars.rejectionRecord != null && has(vars.rejectionRecord.comment) && vars.rejectionRecord.comment != null ? vars.rejectionRecord.comment : "-"`,
        },
        actionUrl: '/crm_contract_change/{{record.id}}',
      },
    },
    {
      id: 'mark_recalled', type: 'update_record', label: 'Mark Recalled',
      config: setChange({ status: 'recalled' }),
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_contract', type: 'default' },
    { id: 'e_contract', source: 'get_contract', target: 'get_submitter_seat', type: 'default' },
    { id: 'e_seat', source: 'get_submitter_seat', target: 'check_submitter', type: 'default' },
    { id: 'e_submitter_manager', source: 'check_submitter', target: 'direct_manager_review', type: 'conditional',
      label: 'A sales manager submitted', condition: expression(SUBMITTER_IS_MANAGER, 'cel') },
    { id: 'e_submitter_other', source: 'check_submitter', target: 'manager_review', type: 'conditional',
      label: 'Someone else submitted', condition: expression(`!(${SUBMITTER_IS_MANAGER})`, 'cel') },
    { id: 'e_manager_approve', source: 'manager_review', target: 'get_level1_decision', type: 'default', label: 'approve' },
    ...rejectEdges('manager_review'),
    { id: 'e_direct_manager_approve', source: 'direct_manager_review', target: 'get_level1_decision', type: 'default', label: 'approve' },
    ...rejectEdges('direct_manager_review'),
    { id: 'e_level1_decision', source: 'get_level1_decision', target: 'get_level1_director_seat', type: 'default' },
    { id: 'e_level1_seat', source: 'get_level1_director_seat', target: 'get_change', type: 'default' },
    { id: 'e_change', source: 'get_change', target: 'check_director', type: 'default' },
    { id: 'e_director_due', source: 'check_director', target: 'director_review', type: 'conditional',
      label: 'Over the line, or no ceiling', condition: expression(CONTRACT_CHANGE_NEEDS_DIRECTOR, 'cel') },
    { id: 'e_director_not_due', source: 'check_director', target: 'mark_approved', type: 'conditional',
      label: 'Level 1 decides', condition: expression(`!(${CONTRACT_CHANGE_NEEDS_DIRECTOR})`, 'cel') },
    { id: 'e_director_approve', source: 'director_review', target: 'get_level2_decision', type: 'default', label: 'approve' },
    ...rejectEdges('director_review'),
    { id: 'e_level2_decision', source: 'get_level2_decision', target: 'mark_approved', type: 'default' },
    { id: 'e_approved_kind', source: 'mark_approved', target: 'check_termination', type: 'default' },
    { id: 'e_termination', source: 'check_termination', target: 'apply_termination', type: 'conditional',
      label: 'A termination', condition: expression(IS_TERMINATION, 'cel') },
    { id: 'e_approved_notify', source: 'check_termination', target: 'notify_approved', type: 'conditional',
      label: 'A change of terms', condition: expression(`!(${IS_TERMINATION})`, 'cel') },
    { id: 'e_termination_end', source: 'apply_termination', target: 'end', type: 'default' },
    { id: 'e_approved_end', source: 'notify_approved', target: 'end', type: 'default' },
    { id: 'e_rejected_get', source: 'mark_rejected', target: 'get_rejection', type: 'default' },
    { id: 'e_rejected_notify', source: 'get_rejection', target: 'notify_rejected', type: 'default' },
    { id: 'e_rejected_end', source: 'notify_rejected', target: 'end', type: 'default' },
    { id: 'e_recalled_end', source: 'mark_recalled', target: 'end', type: 'default' },
  ],
};
