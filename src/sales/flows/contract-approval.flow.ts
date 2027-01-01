// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT } from '../objects/_thresholds';
import { contractLabel } from './_contract-label';
type Flow = Automation.Flow;
type FlowEdge = Flow['edges'][number];

/**
 * Contract approval (hotcrm#3086, Contracts 2 of #3084; the contract-approval
 * plan the maintainer agreed on 2026-12-24). Submit for Approval moves a
 * Draft contract to In Approval, and this flow decides it in up to two
 * levels; an approved contract waits for its signature in Pending Signature,
 * and uploading the signed copy activates it (`contract_approval_status`,
 * `../objects/contract.hook.ts`).
 *
 * ## Level 1 — a sales manager
 *
 * Anyone holding the Sales Manager position (`crm_sales_manager`) may
 * approve, the first to decide decides (`manager_review`). When the
 * submitter holds that position themselves, their direct manager
 * (`sys_user.manager_id` of Submitted By) approves instead
 * (`direct_manager_review`). A submitter with no manager, or who is their own
 * manager, goes to another sales manager (`fallback`), and with no other one
 * to an administrator (the platform's rescue when the fallback resolves to
 * no one).
 *
 * ## Level 2 — a sales director
 *
 * Added when the Approval Amount is over CONTRACT_DIRECTOR_APPROVAL_AMOUNT
 * (exactly that amount stays at level 1), and for a framework agreement whose
 * value is 0 (no ceiling, hotcrm#3089). Anyone holding the Sales Director
 * position (`crm_sales_director`) may approve. Skipped when the person who
 * approved level 1 holds that position: the same person never approves twice
 * in a row. Who approved is read from the approval's own trail
 * (`sys_approval_action`, the request's `approve` row), which is how the
 * platform names a request's decider. Skipped too for an order contract
 * drafted from an order that was approved first (hotcrm#3091), while the
 * contract's Approval Amount is not higher than the order's Approved Amount:
 * a sales manager alone approves it (`get_source_order`).
 *
 * ## Nobody approves their own contract; an empty position goes to an administrator
 *
 * Every step sets `excludeSubmitter` (the submitter is the person whose save
 * submitted the contract). A position with nobody in it, or only the
 * submitter, is rescued to an administrator (`admin_rescue`).
 *
 * ## The status is written here
 *
 * As the invoice request's (`src/o2c/flows/invoice-request-approval.flow.ts`):
 * `runAs: 'system'`, approval nodes with `lockRecord` and `first_response`, and
 * the closing writes setting the status: Pending Signature once the last
 * level approves, Draft on a rejection or a recall at any level, so the
 * contract can be corrected and submitted again (a new run). A recall and a
 * rejection land the same, so they are not told apart here. Every review node
 * sets `restorePriorValues: false` (hotcrm#3040 ruling A): the platform does
 * not put the submitted record's prior values back, and Draft is this flow's
 * own write.
 *
 * ## Who is told (hotcrm#3088)
 *
 * HotCRM adds a notice only where it says something the platform's does not
 * (the #2371 row 5 ruling: one notice, and HotCRM's own is dropped when it
 * adds nothing the platform's carries). Measured on 19.0.0, the platform's
 * approval service already sends, in the recipient's language, by inbox and
 * email:
 *
 * - **Submitted** — every approver on the open step's slate (`approval.requested`),
 *   level 1 and, when it opens, level 2;
 * - **Rejected** — the submitter, with the approver's comment (`approval.rejected`);
 * - **Approved** — the submitter (`approval.approved`).
 *
 * So the submission and the rejection carry no notice of this flow's. The
 * approval does: Pending Signature asks the submitter for something the
 * platform's notice does not say, the copy signed by both sides, and opens
 * the contract where it is uploaded (`notify_signature_due`, template
 * `crm.contract_signature_due`, inbox only). The submitter therefore reads
 * two inbox notices on an approval, the platform's and this one; the
 * platform has no switch on an approval node that silences its own.
 * A recall tells nobody: the submitter did it. Activation tells the
 * submitter and Accounts Receivable (`contract_activated_notice`,
 * `./contract-activated-notice.flow.ts`).
 *
 * ## Entry
 *
 * A save that moves the contract to In Approval. A contract is never created
 * In Approval (the status route's `initialStates`), so there is no insert twin.
 */

/** Entry: a save that moves the contract to In Approval. */
export const CONTRACT_SUBMITTED_NOW = P`has(record.status) && record.status == "in_approval"
  && (!has(previous.status) || previous.status != "in_approval")`;

/** The submitter holds the Sales Manager position: their own manager decides level 1. */
const SUBMITTER_IS_MANAGER = 'has(vars.submitterSeat) && vars.submitterSeat != null';

/**
 * Level 2 is due: over the line, or a framework agreement of 0. Read off the
 * contract as submitted (it is locked since), the figure the Approval Center
 * shows.
 */
const DIRECTOR_DUE = `has(vars.contractRecord) && vars.contractRecord != null
  && has(vars.contractRecord.approval_amount) && vars.contractRecord.approval_amount != null
  && (vars.contractRecord.approval_amount > ${CONTRACT_DIRECTOR_APPROVAL_AMOUNT}
    || (has(vars.contractRecord.contract_form) && vars.contractRecord.contract_form == "framework"
      && vars.contractRecord.approval_amount <= 0))`;

/** Whoever approved level 1 holds the Sales Director position. */
const LEVEL1_IS_DIRECTOR = 'has(vars.level1DirectorSeat) && vars.level1DirectorSeat != null';

/**
 * An order contract added after its order was approved (hotcrm#3091): the
 * contract is still approved, but by a sales manager alone while its Approval
 * Amount is not higher than the amount the order's own approval approved
 * (`approved_amount`, `./sales-order-approval.flow.ts`).
 */
const ORDER_APPROVED_COVERS = `has(vars.contractRecord) && vars.contractRecord != null
  && has(vars.contractRecord.contract_form) && vars.contractRecord.contract_form == "order"
  && has(vars.sourceOrder) && vars.sourceOrder != null
  && has(vars.sourceOrder.approved_amount) && vars.sourceOrder.approved_amount != null
  && has(vars.contractRecord.approval_amount) && vars.contractRecord.approval_amount != null
  && vars.contractRecord.approval_amount <= vars.sourceOrder.approved_amount`;

/** Level 2 runs: due, level 1 was not approved by a director, and no approved order covers it. */
export const CONTRACT_NEEDS_DIRECTOR = `(${DIRECTOR_DUE}) && !(${LEVEL1_IS_DIRECTOR}) && !(${ORDER_APPROVED_COVERS})`;

/** The request the level-1 approval opened, whichever of its two nodes ran. */
const LEVEL1_REQUEST = cel`has(vars.manager_review) && has(vars.manager_review.requestId) ? vars.manager_review.requestId
  : (has(vars.direct_manager_review) && has(vars.direct_manager_review.requestId) ? vars.direct_manager_review.requestId : "")`;

const review = (approvers: Array<{ type: 'manager' | 'position'; value: string }>, fallback?: string) => ({
  // hotcrm#3040 ruling A, extended to this flow: no restore of the prior
  // values on reject or recall. `back_to_draft` writes the Draft itself, as it
  // did on 19.0; a restore would put back what the contract held before the
  // submitting save instead.
  restorePriorValues: false,
  approvers,
  excludeSubmitter: true,
  ...(fallback
    ? { onEmptyApprovers: 'fallback' as const, fallbackApprovers: [{ type: 'position' as const, value: fallback }] }
    : { onEmptyApprovers: 'admin_rescue' as const }),
  behavior: 'first_response' as const,
  lockRecord: true,
});

const setContract = (fields: Record<string, unknown>) => ({
  objectName: 'crm_contract',
  filter: { id: cel`record.id` },
  fields,
});

/** A rejection and a recall both resume down `reject` (#2349), and both go back to Draft. */
const rejectEdge = (node: string): FlowEdge =>
  ({ id: `e_${node}_reject`, source: node, target: 'back_to_draft', type: 'default', label: 'reject' });

export const ContractApprovalFlow: Flow = {
  name: 'contract_approval',
  label: 'Contract Approval',
  // No amount here (#2706): the docs embed draws the description, and the
  // amount lives in the branch condition, which the embed draws too.
  description: 'When a contract is submitted for approval: a sales manager approves it (a sales manager\'s own manager, when a sales manager submits), and a sales director also approves the largest contracts and framework agreements of 0. Approved, it waits for its signature and the submitter is asked for the signed copy; rejected or recalled, it goes back to Draft.',
  type: 'record_change',
  status: 'active',
  // Elevated for the reasons `invoice_request_approval` gives: the gate must
  // engage whoever submits, and the closing writes land on a contract the
  // approval holds locked, which only a platform write may. The decider is
  // still attributed, and the submitter is still the person whose save
  // started the run.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (contract submitted for approval)',
      config: { objectName: 'crm_contract', triggerType: 'record-after-update', condition: CONTRACT_SUBMITTED_NOW },
    },
    {
      id: 'get_contract',
      type: 'get_record',
      label: 'Get Contract',
      config: { objectName: 'crm_contract', filter: { id: cel`record.id` }, outputVariable: 'contractRecord' },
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
      // The order an order contract was drafted from, for its Approved
      // Amount (hotcrm#3091, `ORDER_APPROVED_COVERS`). No source order binds null.
      id: 'get_source_order',
      type: 'get_record',
      label: 'Get the Source Order',
      config: {
        objectName: 'crm_sales_order',
        filter: { id: cel`has(vars.contractRecord) && vars.contractRecord != null && has(vars.contractRecord.crm_sales_order) && vars.contractRecord.crm_sales_order != null ? vars.contractRecord.crm_sales_order : ""` },
        fields: ['id', 'approved_amount'],
        outputVariable: 'sourceOrder',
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
      id: 'mark_pending_signature', type: 'update_record', label: 'Mark Pending Signature',
      config: setContract({ status: 'pending_signature' }),
    },
    {
      // Inbox only: the platform's `approval.approved` already went by inbox
      // and email; this one says what to do next and opens the contract.
      id: 'notify_signature_due',
      type: 'notify',
      label: 'Notify Submitter — Upload the Signed Copy',
      config: {
        recipients: [cel`has(record.submitted_by) && record.submitted_by != null ? record.submitted_by : null`],
        channels: ['inbox'],
        topic: 'contract_signature_due',
        template: 'crm.contract_signature_due',
        templateData: { contract: contractLabel('record') },
        actionUrl: '/crm_contract/{{record.id}}',
      },
    },
    {
      id: 'back_to_draft', type: 'update_record', label: 'Back to Draft (rejected or recalled)',
      config: setContract({ status: 'draft' }),
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_contract', type: 'default' },
    { id: 'e_contract', source: 'get_contract', target: 'get_submitter_seat', type: 'default' },
    { id: 'e_seat', source: 'get_submitter_seat', target: 'check_submitter', type: 'default' },
    // The pair partitions: the same predicate, in both polarities.
    { id: 'e_submitter_manager', source: 'check_submitter', target: 'direct_manager_review', type: 'conditional',
      label: 'A sales manager submitted', condition: expression(SUBMITTER_IS_MANAGER, 'cel') },
    { id: 'e_submitter_other', source: 'check_submitter', target: 'manager_review', type: 'conditional',
      label: 'Someone else submitted', condition: expression(`!(${SUBMITTER_IS_MANAGER})`, 'cel') },
    { id: 'e_manager_approve', source: 'manager_review', target: 'get_level1_decision', type: 'default', label: 'approve' },
    rejectEdge('manager_review'),
    { id: 'e_direct_manager_approve', source: 'direct_manager_review', target: 'get_level1_decision', type: 'default', label: 'approve' },
    rejectEdge('direct_manager_review'),
    { id: 'e_level1_decision', source: 'get_level1_decision', target: 'get_level1_director_seat', type: 'default' },
    { id: 'e_level1_seat', source: 'get_level1_director_seat', target: 'get_source_order', type: 'default' },
    { id: 'e_source_order', source: 'get_source_order', target: 'check_director', type: 'default' },
    { id: 'e_director_due', source: 'check_director', target: 'director_review', type: 'conditional',
      label: 'Over the line, or no ceiling', condition: expression(CONTRACT_NEEDS_DIRECTOR, 'cel') },
    { id: 'e_director_not_due', source: 'check_director', target: 'mark_pending_signature', type: 'conditional',
      label: 'Level 1 decides', condition: expression(`!(${CONTRACT_NEEDS_DIRECTOR})`, 'cel') },
    { id: 'e_director_approve', source: 'director_review', target: 'mark_pending_signature', type: 'default', label: 'approve' },
    rejectEdge('director_review'),
    { id: 'e_pending_notify', source: 'mark_pending_signature', target: 'notify_signature_due', type: 'default' },
    { id: 'e_pending_end', source: 'notify_signature_due', target: 'end', type: 'default' },
    { id: 'e_draft_end', source: 'back_to_draft', target: 'end', type: 'default' },
  ],
};
