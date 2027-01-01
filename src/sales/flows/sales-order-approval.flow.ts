// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT } from '../objects/_thresholds';
type Flow = Automation.Flow;
type FlowEdge = Flow['edges'][number];

/**
 * Order approval (hotcrm#3090, Contracts 9 of #3084; the contract-approval
 * plan the maintainer agreed on 2026-12-24). An order with no contract, and
 * one under a framework agreement that needs it (hotcrm#3091: over its quota,
 * an agreement total of 0, a discount over 30% or not judgeable, or over
 * 500,000), is confirmed through this approval: Confirm Order submits it
 * (Draft → In Approval, `sales_order_approval_status` in
 * `../objects/sales_order.hook.ts`, which decides which orders),
 * and this flow decides it in up to two levels, the contract approval's
 * (`./contract-approval.flow.ts`), step for step.
 *
 * ## Level 1 — a sales manager
 *
 * Anyone holding the Sales Manager position (`crm_sales_manager`) may
 * approve, the first to decide decides (`manager_review`). When the
 * submitter holds that position themselves, their direct manager
 * (`sys_user.manager_id` of Submitted By) approves instead
 * (`direct_manager_review`). A submitter with no manager, or who is their own
 * manager, goes to another sales manager (`fallback`), and with no other one
 * to an administrator.
 *
 * ## Level 2 — a sales director
 *
 * Added when the order's Approval Amount is over CONTRACT_DIRECTOR_APPROVAL_AMOUNT
 * (500,000; exactly that amount stays at level 1): the same line as the
 * contract's, one constant. The Approval Amount is the Total Price, except
 * for an order over its framework agreement's quota, where it is what the
 * agreement's orders total with this one (hotcrm#3091). Skipped when the person who approved level 1
 * holds the Sales Director position: the same person never approves twice in
 * a row. Who approved is read from the approval's own trail
 * (`sys_approval_action`).
 *
 * The Total Price is read off the order as submitted: the order is locked
 * while it waits (its lines and amount too, `sales_order_workflow`), so it is
 * also the figure the Approval Center shows (the first number in the order's
 * `highlightFields`, hotcrm#3044).
 *
 * ## Nobody approves their own order; an empty position goes to an administrator
 *
 * Every step sets `excludeSubmitter`. A position with nobody in it, or only
 * the submitter, is rescued to an administrator (`admin_rescue`).
 *
 * ## The status is written here
 *
 * `runAs: 'system'`, approval nodes with `lockRecord` and `first_response`,
 * and the closing writes setting the status: Confirmed once the last level
 * approves, with the Approved Amount (the Total Price approved), and Draft on
 * a rejection or a recall at any level. An approved order sent back to Draft
 * and changed confirms directly while its Total Price is not higher than the
 * Approved Amount; higher, it is submitted again, a new run.
 *
 * Confirmed is reached exactly as by Confirm Order before: the payment plan's
 * first step (`sales_order_confirmed_plan_step`, Order to Cash) and the
 * account's Unpaid and Uninvoiced follow the move into Confirmed, and an order
 * In Approval counts in none of them.
 *
 * ## Who is told
 *
 * The platform's own approval notices, one per event, in each recipient's
 * language: on submission each approver of the step (`approval.requested`);
 * when it is decided the submitter, the rejection with the approver's comment
 * (`approval.approved` / `approval.rejected`, once the last step decides). A
 * second notice from this flow would make two for the same event (the
 * one-notice rule of #2371, `test/approval-one-notice.test.ts`).
 *
 * ## Entry
 *
 * A save that moves the order to In Approval. An order is never created In
 * Approval (the status route's `initialStates`), so there is no insert twin.
 */

/** Entry: a save that moves the order to In Approval. */
export const ORDER_SUBMITTED_NOW = P`has(record.status) && record.status == "in_approval"
  && (!has(previous.status) || previous.status != "in_approval")`;

/** The submitter holds the Sales Manager position: their own manager decides level 1. */
const SUBMITTER_IS_MANAGER = 'has(vars.submitterSeat) && vars.submitterSeat != null';

/**
 * Level 2 is due: the order's Approval Amount, stamped when it was submitted
 * (`sales_order_approval_status`), is over the line — its Total Price, or,
 * over a framework agreement's quota, the agreement's orders with this one
 * (hotcrm#3091).
 */
const DIRECTOR_DUE = `has(vars.orderRecord) && vars.orderRecord != null
  && has(vars.orderRecord.approval_amount) && vars.orderRecord.approval_amount != null
  && vars.orderRecord.approval_amount > ${CONTRACT_DIRECTOR_APPROVAL_AMOUNT}`;

/** Whoever approved level 1 holds the Sales Director position. */
const LEVEL1_IS_DIRECTOR = 'has(vars.level1DirectorSeat) && vars.level1DirectorSeat != null';

/** Level 2 runs: due, and level 1 was not approved by a director. */
export const ORDER_NEEDS_DIRECTOR = `(${DIRECTOR_DUE}) && !(${LEVEL1_IS_DIRECTOR})`;

/** The request the level-1 approval opened, whichever of its two nodes ran. */
const LEVEL1_REQUEST = cel`has(vars.manager_review) && has(vars.manager_review.requestId) ? vars.manager_review.requestId
  : (has(vars.direct_manager_review) && has(vars.direct_manager_review.requestId) ? vars.direct_manager_review.requestId : "")`;

/** The contract approval's step (`./contract-approval.flow.ts`), restated: that file is another card's to change. */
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

const setOrder = (fields: Record<string, unknown>) => ({
  objectName: 'crm_sales_order',
  filter: { id: cel`record.id` },
  fields,
});

/** A rejection and a recall both resume down `reject` (#2349), and both go back to Draft. */
const rejectEdge = (node: string): FlowEdge =>
  ({ id: `e_${node}_reject`, source: node, target: 'back_to_draft', type: 'default', label: 'reject' });

export const SalesOrderApprovalFlow: Flow = {
  name: 'sales_order_approval',
  label: 'Order Approval',
  // No amount here (#2706): the amount lives in the branch condition.
  description: 'When an order that needs approval is confirmed (no contract, or under a framework agreement over its quota, at a deep discount or a large amount): a sales manager approves it (a sales manager\'s own manager, when a sales manager submits), and a sales director also approves the largest orders. Approved, the order is confirmed; rejected or recalled, it goes back to Draft.',
  type: 'record_change',
  status: 'active',
  // Elevated for the reasons `contract_approval` gives: the gate must engage
  // whoever submits, and the closing writes land on an order the approval
  // holds locked, which only a platform write may.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (order submitted for approval)',
      config: { objectName: 'crm_sales_order', triggerType: 'record-after-update', condition: ORDER_SUBMITTED_NOW },
    },
    {
      id: 'get_order',
      type: 'get_record',
      label: 'Get Order',
      config: { objectName: 'crm_sales_order', filter: { id: cel`record.id` }, outputVariable: 'orderRecord' },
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
    { id: 'check_director', type: 'decision', label: 'Sales Director Approval Needed?' },
    {
      id: 'director_review',
      type: 'approval',
      label: 'Sales Director Review',
      config: review([{ type: 'position', value: 'crm_sales_director' }]),
    },
    {
      id: 'mark_confirmed', type: 'update_record', label: 'Mark Confirmed',
      config: setOrder({
        status: 'confirmed',
        approved_amount: cel`has(vars.orderRecord) && vars.orderRecord != null && has(vars.orderRecord.total_price) && vars.orderRecord.total_price != null ? vars.orderRecord.total_price : 0`,
      }),
    },
    {
      id: 'back_to_draft', type: 'update_record', label: 'Back to Draft (rejected or recalled)',
      config: setOrder({ status: 'draft' }),
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_order', type: 'default' },
    { id: 'e_order', source: 'get_order', target: 'get_submitter_seat', type: 'default' },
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
    { id: 'e_level1_seat', source: 'get_level1_director_seat', target: 'check_director', type: 'default' },
    { id: 'e_director_due', source: 'check_director', target: 'director_review', type: 'conditional',
      label: 'Over the line', condition: expression(ORDER_NEEDS_DIRECTOR, 'cel') },
    { id: 'e_director_not_due', source: 'check_director', target: 'mark_confirmed', type: 'conditional',
      label: 'Level 1 decides', condition: expression(`!(${ORDER_NEEDS_DIRECTOR})`, 'cel') },
    { id: 'e_director_approve', source: 'director_review', target: 'mark_confirmed', type: 'default', label: 'approve' },
    rejectEdge('director_review'),
    { id: 'e_confirmed_end', source: 'mark_confirmed', target: 'end', type: 'default' },
    { id: 'e_draft_end', source: 'back_to_draft', target: 'end', type: 'default' },
  ],
};
