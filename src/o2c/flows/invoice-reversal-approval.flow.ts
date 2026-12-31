// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { twoLevelApprovalFlow } from './invoice-request-approval.flow';
type Flow = Automation.Flow;

/**
 * Red reversal request approval (hotcrm#3059, part of #3050, section 「子单 8」):
 * the invoice request's two levels (hotcrm#3144), built by the same function
 * so the two cannot drift (maintainer, 2026-12-18: 「红冲走同样审批」) —
 *
 * 1. **Manager Review** — the requester's direct manager;
 * 2. **Accounts Receivable Review** — the `crm_ar_accountant` position;
 *
 * straight to Accounts Receivable with no manager (or a manager who is the
 * requester), `excludeSubmitter` on every step and an administrator when a
 * slate is empty. A red reversal request from before the upgrade finishes the
 * three levels it was submitted into, as an invoice request does. See
 * `./invoice-request-approval.flow.ts` for the reading.
 *
 * - **Entry.** A red reversal request is born In Approval (Request Red
 *   Reversal on the invoice creates it), so the approval starts on its
 *   insert; at that moment its invoice becomes Red Reversal In Progress
 *   (`invoice_reversal_invoice_sync`). The buyer's confirmation is not waited
 *   for: it happens in the tax platform after approval.
 * - **The outcome.** Approved once Accounts Receivable approves: finance then starts the
 *   reversal in the tax platform and registers the red invoice on the
 *   original invoice. Rejected at any level, or Withdrawn when the requester
 *   recalls it: the invoice is Issued again, and a new request may be made.
 *
 * ## Who is told (hotcrm#3077, as the invoice request's notices of #3060)
 *
 * - **Approved** — everyone holding Accounts Receivable in the request's
 *   organization is told which invoice, by its number, and the amount to
 *   reverse: it is in their Reversals to Register queue
 *   (`notify_approved`, template `crm.invoice_reversal_approved`).
 * - **Rejected** — at any level, the requester is told, with the comment the
 *   approver gave (`notify_rejected`, `crm.invoice_reversal_rejected`). A
 *   rejection always carries one (the platform refuses a reject without
 *   it), and a rejected request is final, so the request's one `reject`
 *   action is the one to read (`get_rejection`).
 * - **Recalled** — nobody: the requester withdrew it themselves.
 *
 * Inbox only, as the invoice request's. Registering the red invoice tells the
 * requester too: that is `invoice_reversal_registered_notice`.
 *
 * The requester hears of each outcome once (hotcrm#3228): a rejection by this
 * flow's `notify_rejected` alone, as the steps say `outcomeNotice:
 * 'flow_on_reject'` (set in `twoLevelApprovalFlow`); an approval by the
 * platform's "request approved" notice alone.
 */

/** Entry: a red reversal request made, In Approval. */
export const INVOICE_REVERSAL_REQUESTED = P`has(record.status) && record.status == "in_approval"`;

/** The request by its number and its invoice by its, for the notices. */
const NOTICE_DATA = {
  number: cel`has(record.reversal_number) ? record.reversal_number : ""`,
  invoice: cel`has(vars.invoiceRecord) && vars.invoiceRecord != null && has(vars.invoiceRecord.invoice_number) ? vars.invoiceRecord.invoice_number : ""`,
};

export const InvoiceReversalApprovalFlow: Flow = twoLevelApprovalFlow({
  name: 'invoice_reversal_approval',
  label: 'Red Reversal Request Approval',
  description: "When a red reversal request is made on an invoice: the requester's direct manager, then Accounts Receivable decide it, as for an invoice request. With no manager it goes straight to Accounts Receivable; with nobody in Accounts Receivable an administrator decides. Once approved Accounts Receivable is told; a rejection tells the requester.",
  objectName: 'crm_invoice_reversal',
  startLabel: 'Start (red reversal requested)',
  triggerType: 'record-after-create',
  condition: INVOICE_REVERSAL_REQUESTED,
  getRecordLabel: 'Get Red Reversal Request',
  approved: { id: 'mark_approved', label: 'Mark Approved', status: 'approved' },
  afterApproved: [
    {
      id: 'get_invoice',
      type: 'get_record',
      label: 'Get Invoice',
      config: {
        objectName: 'crm_invoice',
        filter: { id: cel`record.crm_invoice`, organization_id: cel`record.organization_id` },
        fields: ['id', 'invoice_number'],
        outputVariable: 'invoiceRecord',
      },
    },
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
      id: 'notify_approved',
      type: 'notify',
      label: 'Notify Accounts Receivable — Approved',
      config: {
        recipients: [cel`has(vars.receivablesHolders) && vars.receivablesHolders != null ? vars.receivablesHolders.map(h, h.user_id) : []`],
        channels: ['inbox'],
        topic: 'invoice_reversal_approved',
        template: 'crm.invoice_reversal_approved',
        templateData: { ...NOTICE_DATA, amount: cel`has(record.amount) && record.amount != null ? record.amount : 0` },
        actionUrl: '/crm_invoice_reversal/{{record.id}}',
      },
    },
  ],
  afterRejected: [
    {
      id: 'get_invoice_rejected',
      type: 'get_record',
      label: 'Get Invoice',
      config: {
        objectName: 'crm_invoice',
        filter: { id: cel`record.crm_invoice`, organization_id: cel`record.organization_id` },
        fields: ['id', 'invoice_number'],
        outputVariable: 'invoiceRecord',
      },
    },
    {
      id: 'get_rejection',
      type: 'get_record',
      label: 'Get the Rejection',
      config: {
        objectName: 'sys_approval_action',
        filter: { object_name: 'crm_invoice_reversal', record_id: cel`record.id`, action: 'reject', organization_id: cel`record.organization_id` },
        fields: ['id', 'comment'],
        outputVariable: 'rejectionRecord',
      },
    },
    {
      id: 'notify_rejected',
      type: 'notify',
      label: 'Notify Requester — Rejected',
      config: {
        recipients: [cel`has(record.requested_by) ? record.requested_by : null`],
        channels: ['inbox'],
        severity: 'warning',
        topic: 'invoice_reversal_rejected',
        template: 'crm.invoice_reversal_rejected',
        templateData: {
          ...NOTICE_DATA,
          comment: cel`has(vars.rejectionRecord) && vars.rejectionRecord != null && has(vars.rejectionRecord.comment) && vars.rejectionRecord.comment != null ? vars.rejectionRecord.comment : "-"`,
        },
        actionUrl: '/crm_invoice_reversal/{{record.id}}',
      },
    },
  ],
});
