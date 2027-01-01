// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Red reversal on an invoice (hotcrm#3059, part of #3050, section 「子单 8」),
 * the two steps the invoice's header offers, one at a time:
 *
 * - **Request Red Reversal** (sales and finance, on the invoices they read;
 *   an Issued invoice) — the reason, a description and an attachment; a red
 *   reversal request is made and its approval starts.
 * - **Register Red Reversal** (finance; Red Reversal In Progress, its request
 *   approved) — the red invoice and its confirmation form, recorded once the
 *   red invoice is issued in the tax platform; the invoice is Red Reversed.
 *
 * The `visible` predicates are display; the gates are the request's insert
 * rule (`invoice_reversal_open`), the invoice's status guard
 * (`invoice_red_reversal_guard`) and the script's own checks.
 */

/**
 * Request Red Reversal. Runs `invoice_request_red_reversal`
 * (`../flows/invoice-request-red-reversal.flow.ts`) as the person, so the
 * request is judged by their permission set and by its own rules like any
 * New. Drawn for a person who may create red reversal requests: sales reps
 * and managers, finance and administrators.
 */
export const RequestRedReversalAction: Action = {
  name: 'request_red_reversal',
  label: 'Request Red Reversal',
  objectName: 'crm_invoice',
  icon: 'undo-2',
  type: 'flow',
  target: 'invoice_request_red_reversal',
  description: 'Ask to red-reverse this whole invoice. The request goes through the same approval as an invoice request.',
  submitText: 'Request Red Reversal',
  params: [
    { name: 'reason', field: 'reason', objectOverride: 'crm_invoice_reversal', required: true },
    { name: 'description', field: 'description', objectOverride: 'crm_invoice_reversal' },
    { name: 'attachment', field: 'attachment', objectOverride: 'crm_invoice_reversal' },
  ],
  locations: ['record'],
  visible: P`has(record.status) && record.status == "issued" && current_user.can("crm_invoice_reversal", "create")`,
  successMessage: 'Red reversal request {{ result.output.reversalNumber }} submitted for approval. The invoice is Red Reversal In Progress.',
  refreshAfter: true,
};

/**
 * The body of Register Red Reversal. A script writes as the system, so it
 * judges the caller first: finance (Accounts Receivable, Finance Controller)
 * or an administrator, on an invoice Red Reversal In Progress whose request
 * is approved. Each refusal is a code of the action's `refusals`, a reason
 * under it, so the person reads it in their language. The invoice and its
 * request are written in one transaction, through every rule an invoice save
 * meets: the red invoice's details required on the save that makes it Red
 * Reversed, and a confirmation form that needs no confirmation or is
 * confirmed (`invoice_red_reversal_confirmed`).
 */
const REGISTER_RED_REVERSAL_SOURCE = `
      const positions = (ctx.session && Array.isArray(ctx.session.positions)) ? ctx.session.positions : [];
      const refOf = (v) => (v && typeof v === 'object' ? String(v.id || '') : String(v || ''));
      const FINANCE = ['crm_ar_accountant', 'crm_finance_controller', 'platform_admin', 'org_owner', 'org_admin'];
      if (!positions.some((p) => FINANCE.includes(p))) {
        throw Object.assign(new Error('register_red_reversal: not finance'), { code: 'FORBIDDEN' });
      }
      const id = ctx.recordId ? String(ctx.recordId) : '';
      const invoice = id ? await ctx.api.object('crm_invoice').findOne({ where: { id: id }, fields: ['id', 'status'] }) : null;
      if (!invoice) throw Object.assign(new Error('register_red_reversal: the invoice is gone'), { code: 'RECORD_NOT_FOUND' });
      if (invoice.status !== 'red_reversal_in_progress') {
        throw Object.assign(new Error('register_red_reversal: not in progress'), { code: 'VALIDATION_FAILED', reason: 'not_in_progress' });
      }
      const approved = await ctx.api.object('crm_invoice_reversal').find({
        where: { crm_invoice: id, status: 'approved' }, fields: ['id'], top: 1,
      });
      if (!approved.length) {
        throw Object.assign(new Error('register_red_reversal: not approved'), { code: 'VALIDATION_FAILED', reason: 'not_approved' });
      }
      const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
      if (!text(input.red_invoice_number) || !text(input.red_issue_date) || !text(input.red_confirmation_number)
        || !text(input.red_initiator) || !text(input.red_confirmation_status)) {
        throw Object.assign(new Error('register_red_reversal: details'), { code: 'VALIDATION_FAILED', reason: 'details' });
      }
      const reversalId = refOf(approved[0].id);
      await ctx.api.transaction(async () => {
        await ctx.api.object('crm_invoice').update({
          id: id,
          status: 'red_reversed',
          red_invoice_number: text(input.red_invoice_number),
          red_issue_date: text(input.red_issue_date).slice(0, 10),
          red_confirmation_number: text(input.red_confirmation_number),
          red_initiator: text(input.red_initiator),
          red_confirmation_started_at: input.red_confirmation_started_at || null,
          red_confirmation_status: text(input.red_confirmation_status),
        }, { where: { id: id } });
        await ctx.api.object('crm_invoice_reversal').update(
          { id: reversalId, status: 'registered', registered_at: new Date().toISOString() },
          { where: { id: reversalId } },
        );
      });
      return { id: id, reversal: reversalId };
`;

/**
 * Register Red Reversal (finance only, #3050 权限). The dialog takes the red
 * invoice's number and date, the red confirmation form's number, who
 * initiated it and when, and its confirmation status, each filled from what
 * finance already recorded on the invoice while the reversal was in
 * progress. Registered, the invoice is Red Reversed: it no longer counts as
 * invoiced, its order's and contract's Uninvoiced is restored, and a new
 * invoice request may be made for it.
 */
export const RegisterRedReversalAction: Action = {
  name: 'register_red_reversal',
  label: 'Register Red Reversal',
  objectName: 'crm_invoice',
  icon: 'stamp',
  type: 'script',
  description: 'Record the red invoice issued in the tax platform for this invoice. The invoice is then red-reversed and no longer counts as invoiced.',
  submitText: 'Register',
  body: {
    language: 'js',
    source: REGISTER_RED_REVERSAL_SOURCE,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30000,
  },
  refusals: {
    FORBIDDEN: {
      message: 'Only finance (Accounts Receivable or Finance Controller) registers a red reversal.',
      status: 403,
    },
    RECORD_NOT_FOUND: {
      message: 'This invoice no longer exists.',
      status: 404,
    },
    VALIDATION_FAILED: {
      message: 'No red reversal was registered.',
      status: 400,
      reasons: {
        not_in_progress: { message: 'A red reversal is registered only on an invoice that is Red Reversal In Progress.' },
        not_approved: { message: 'The red reversal request of this invoice is not approved yet. Register the red reversal once it is.' },
        details: { message: 'Enter the red invoice number and date, the confirmation form number, who initiated it and its confirmation status.' },
      },
    },
  },
  params: [
    { field: 'red_invoice_number', required: true, defaultFromRow: true },
    { field: 'red_issue_date', required: true, defaultFromRow: true },
    { field: 'red_confirmation_number', required: true, defaultFromRow: true },
    { field: 'red_initiator', required: true, defaultFromRow: true },
    { field: 'red_confirmation_started_at', defaultFromRow: true },
    { field: 'red_confirmation_status', required: true, defaultFromRow: true },
  ],
  locations: ['record'],
  visible: P`has(record.status) && record.status == "red_reversal_in_progress"
    && ("crm_ar_accountant" in current_user.positions || "crm_finance_controller" in current_user.positions)`,
  successMessage: 'Red reversal of invoice {{ record.invoice_number }} registered. The invoice no longer counts as invoiced.',
  refreshAfter: true,
};

/**
 * Void (hotcrm#3141, maintainer 2026-12-25) — register the void of an issued
 * paper invoice, with no approval. Runs `invoice_void`
 * (`../flows/invoice-void.flow.ts`) as the person, so the save meets the
 * rules a typed edit or an imported row meets: the void date in the issue
 * month, between the issue date and today, every copy recovered, and the void
 * registered in the issue month — or, by the Finance Controller, in the month
 * after, with the late registration reason and the tax confirmation
 * (`invoice_void_guard`). Drawn for finance (Accounts Receivable, Finance
 * Controller) on an Issued invoice that is not an e-invoice: an e-invoice, and
 * an invoice in red reversal or red-reversed, show no Void.
 */
export const VoidInvoiceAction: Action = {
  name: 'void_invoice',
  label: 'Void',
  objectName: 'crm_invoice',
  icon: 'ban',
  type: 'flow',
  target: 'invoice_void',
  description: 'Void this paper invoice once every copy is back from the customer. In the month after the issue month, only the Finance Controller registers a void, with the reason it is late.',
  submitText: 'Void',
  params: [
    { name: 'void_reason', field: 'void_reason', required: true },
    { name: 'void_date', field: 'void_date', required: true },
    { name: 'copies_recovered', field: 'copies_recovered', required: true },
    { name: 'void_late_reason', field: 'void_late_reason' },
    { name: 'void_tax_confirmed', field: 'void_tax_confirmed' },
  ],
  locations: ['record'],
  visible: P`has(record.status) && record.status == "issued"
    && (!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium != "e_invoice")
    && ("crm_ar_accountant" in current_user.positions || "crm_finance_controller" in current_user.positions)`,
  successMessage: 'Invoice {{ record.invoice_number }} voided. It no longer counts as invoiced.',
  refreshAfter: true,
};
