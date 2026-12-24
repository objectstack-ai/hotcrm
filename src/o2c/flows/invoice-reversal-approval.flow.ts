// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { threeLevelApprovalFlow } from './invoice-request-approval.flow';
type Flow = Automation.Flow;

/**
 * Red reversal request approval (hotcrm#3059, part of #3050, section 「子单 8」):
 * the invoice request's three levels, built by the same function so the two
 * cannot drift (maintainer, 2026-12-18: 「红冲走同样审批」) —
 *
 * 1. **Manager Review** — the requester's manager;
 * 2. **Senior Manager Review** — that manager's own manager;
 * 3. **Accounts Receivable Review** — the `crm_ar_accountant` position;
 *
 * with the same skipped levels (no manager, or a manager who is the
 * requester), `excludeSubmitter` on every step and an administrator when a
 * slate is empty. See `./invoice-request-approval.flow.ts` for the reading.
 *
 * - **Entry.** A red reversal request is born In Approval (Request Red
 *   Reversal on the invoice creates it), so the approval starts on its
 *   insert; at that moment its invoice becomes Red Reversal In Progress
 *   (`invoice_reversal_invoice_sync`). The buyer's confirmation is not waited
 *   for: it happens in the tax platform after approval.
 * - **The outcome.** Approved once finance approves: finance then starts the
 *   reversal in the tax platform and registers the red invoice on the
 *   original invoice. Rejected at any level, or Withdrawn when the requester
 *   recalls it: the invoice is Issued again, and a new request may be made.
 */

/** Entry: a red reversal request made, In Approval. */
export const INVOICE_REVERSAL_REQUESTED = P`has(record.status) && record.status == "in_approval"`;

export const InvoiceReversalApprovalFlow: Flow = threeLevelApprovalFlow({
  name: 'invoice_reversal_approval',
  label: 'Red Reversal Request Approval',
  description: "When a red reversal request is made on an invoice: the requester's manager, then that manager's manager, then Accounts Receivable decide it, as for an invoice request. A level with no manager is skipped; with nobody in Accounts Receivable an administrator decides.",
  objectName: 'crm_invoice_reversal',
  startLabel: 'Start (red reversal requested)',
  triggerType: 'record-after-create',
  condition: INVOICE_REVERSAL_REQUESTED,
  getRecordLabel: 'Get Red Reversal Request',
  approved: { id: 'mark_approved', label: 'Mark Approved', status: 'approved' },
});
