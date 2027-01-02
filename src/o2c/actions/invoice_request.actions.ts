// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * The steps of an invoice request (hotcrm#3054), one click each.
 *
 * Every status step is a declarative update, so it writes AS THE CALLER: the
 * same write as setting Status in the form, judged by the object's state
 * machine and by `invoice_request_status_guard`
 * (`../objects/invoice_request.hook.ts`), which decides whose step it is. The
 * `visible` predicates show each step to the same people; they are display,
 * the guard is the gate (a REST caller has no button).
 *
 * Submit, Cancel and Copy from Order Lines are also the owner's: a request follows its order to a
 * new owner (hotcrm#3288).
 *
 * - **Submit** (requester; Draft, Rejected, Withdrawn) → In Approval, which
 *   starts the two-level approval (hotcrm#3057, #3144).
 * - **Withdraw** is the approval's own Recall (hotcrm#3057): the approval
 *   locks the request while it is In Approval, so a status write by the
 *   requester is refused `RECORD_LOCKED`; recalled, the approval writes
 *   Withdrawn (`../flows/invoice-request-approval.flow.ts`), and the request is
 *   corrected and submitted again, or cancelled.
 * - **Cancel Request** (requester; Draft, Rejected, Withdrawn) → Cancelled.
 * - **Cancel Request** (finance; To Invoice) → Cancelled, with a reason: its
 *   own action, the requester's never seen beside it.
 * - **Invoicing Complete** (finance; To Invoice, Partly Invoiced) → Invoiced:
 *   the part not invoiced is closed.
 * - **Copy from Order Lines** (requester; open request with an order) — a
 *   script: a line per order line.
 * - **Register Invoice** (finance; To Invoice, Partly Invoiced) — a script:
 *   an invoice against the request, with its lines per tax rate (hotcrm#3057).
 */

export const SubmitInvoiceRequestAction: Action = {
  name: 'submit_invoice_request',
  label: 'Submit',
  objectName: 'crm_invoice_request',
  icon: 'send',
  operation: 'update',
  patch: { status: 'in_approval' },
  locations: ['record'],
  variant: 'primary',
  visible: P`has(record.status) && (record.status == "draft" || record.status == "rejected" || record.status == "withdrawn")
    && ((has(record.requested_by) && record.requested_by == current_user.id)
      || (has(record.owner_id) && record.owner_id == current_user.id))`,
  successMessage: 'Invoice request {{ record.request_number }} submitted for approval.',
  refreshAfter: true,
};

// The confirm dialog's buttons read Cancel Request and Back (hotcrm#3142):
// its confirm button is the action's label, and a dismiss button reading
// Cancel beside a Cancel button left the person guessing which one cancels.
export const CancelInvoiceRequestAction: Action = {
  name: 'cancel_invoice_request',
  label: 'Cancel Request',
  objectName: 'crm_invoice_request',
  icon: 'circle-x',
  operation: 'update',
  patch: { status: 'cancelled' },
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "rejected" || record.status == "withdrawn")
    && ((has(record.requested_by) && record.requested_by == current_user.id)
      || (has(record.owner_id) && record.owner_id == current_user.id))`,
  confirmText: 'Cancel this invoice request? A cancelled request cannot be reopened.',
  cancelText: 'Back',
  successMessage: 'Invoice request {{ record.request_number }} cancelled.',
  refreshAfter: true,
};

export const FinanceCancelInvoiceRequestAction: Action = {
  name: 'finance_cancel_invoice_request',
  label: 'Cancel Request',
  objectName: 'crm_invoice_request',
  icon: 'circle-x',
  operation: 'update',
  patch: { status: 'cancelled' },
  params: [
    { field: 'cancel_reason', required: true },
  ],
  locations: ['record'],
  visible: P`has(record.status) && record.status == "to_invoice"
    && ("crm_ar_accountant" in current_user.positions || "crm_finance_controller" in current_user.positions)`,
  successMessage: 'Invoice request {{ record.request_number }} cancelled.',
  refreshAfter: true,
};

export const CompleteInvoicingAction: Action = {
  name: 'complete_invoicing',
  label: 'Invoicing Complete',
  objectName: 'crm_invoice_request',
  icon: 'circle-check',
  operation: 'update',
  patch: { status: 'invoiced' },
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "to_invoice" || record.status == "partly_invoiced")
    && ("crm_ar_accountant" in current_user.positions || "crm_finance_controller" in current_user.positions)`,
  confirmText: 'Mark invoicing complete? What is not invoiced yet on this request is closed.',
  successMessage: 'Invoicing of request {{ record.request_number }} is complete.',
  refreshAfter: true,
};

/**
 * The body of Copy from Order Lines. A script writes as the system, so it
 * judges the caller first: the requester, the owner (or an administrator), on a request
 * still open, with an order. Each refusal is a code of the action's
 * `refusals`, a reason under it, so the person reads it in their language.
 */
const COPY_ORDER_LINES_SOURCE = `
      const userId = ctx.session && ctx.session.userId ? String(ctx.session.userId) : '';
      const positions = (ctx.session && Array.isArray(ctx.session.positions)) ? ctx.session.positions : [];
      const refOf = (v) => (v && typeof v === 'object' ? String(v.id || '') : String(v || ''));
      const num = (v) => (typeof v === 'number' && isFinite(v) ? v : 0);
      const round2 = (v) => Math.round(v * 100) / 100;
      const id = ctx.recordId ? String(ctx.recordId) : '';
      const request = id ? await ctx.api.object('crm_invoice_request').findOne({
        where: { id: id }, fields: ['id', 'status', 'requested_by', 'owner_id', 'crm_sales_order'],
      }) : null;
      if (!request) throw Object.assign(new Error('copy_order_lines: the request is gone'), { code: 'RECORD_NOT_FOUND' });
      const ADMIN = ['platform_admin', 'org_owner', 'org_admin'];
      if (refOf(request.requested_by) !== userId && refOf(request.owner_id) !== userId && !positions.some((p) => ADMIN.includes(p))) {
        throw Object.assign(new Error('copy_order_lines: not the requester or the owner'), { code: 'FORBIDDEN' });
      }
      const status = String(request.status || 'draft');
      if (status !== 'draft' && status !== 'rejected' && status !== 'withdrawn') {
        throw Object.assign(new Error('copy_order_lines: the request is not open'), { code: 'VALIDATION_FAILED', reason: 'not_open' });
      }
      const orderId = refOf(request.crm_sales_order);
      if (!orderId) throw Object.assign(new Error('copy_order_lines: no order'), { code: 'VALIDATION_FAILED', reason: 'no_order' });
      const rate = Number(input.tax_rate);
      if (input.tax_rate === null || input.tax_rate === undefined || input.tax_rate === '' || !isFinite(rate) || rate < 0 || rate > 100) {
        throw Object.assign(new Error('copy_order_lines: no tax rate'), { code: 'VALIDATION_FAILED', reason: 'no_rate' });
      }
      const lines = await ctx.api.object('crm_sales_order_line').find({
        where: { crm_sales_order: orderId },
        fields: ['id', 'line_number', 'product_title', 'description', 'quantity', 'unit_price', 'discount', 'total_price'],
        orderBy: [{ field: 'line_number', order: 'asc' }],
        top: 500,
      });
      if (!lines.length) throw Object.assign(new Error('copy_order_lines: the order has no lines'), { code: 'VALIDATION_FAILED', reason: 'no_order_lines' });
      let copied = 0;
      await ctx.api.transaction(async () => {
        for (const line of lines) {
          const qty = num(line.quantity);
          // The order line's own price, tax included; a discounted line's
          // price is its total over its quantity, so the amount matches it.
          const price = num(line.discount) > 0 && qty > 0 ? round2(num(line.total_price) / qty) : num(line.unit_price);
          await ctx.api.object('crm_invoice_request_line').insert({
            crm_invoice_request: id,
            item_name: String(line.product_title || line.description || ''),
            quantity: qty,
            unit_price: price,
            tax_rate: rate,
          });
          copied += 1;
        }
      });
      return { copied: copied };
`;

/**
 * Copy from Order Lines (hotcrm#3054): a line per line of the request's
 * order, with its item, quantity and unit price; the tax rate is entered in
 * the dialog and given to every copied line, each line's rate can then be
 * changed. The lines are added beside any already there. A discounted order
 * line copies its total over its quantity as the unit price, rounded to the
 * cent, so a line's amount can differ from the order line's total by that
 * rounding.
 */
export const CopyOrderLinesAction: Action = {
  name: 'copy_order_lines',
  label: 'Copy from Order Lines',
  objectName: 'crm_invoice_request',
  icon: 'copy',
  type: 'script',
  description: "Add a line for each of the order's lines, with its item name, quantity and unit price, at the tax rate you enter.",
  submitText: 'Copy',
  body: {
    language: 'js',
    source: COPY_ORDER_LINES_SOURCE,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30000,
  },
  refusals: {
    FORBIDDEN: {
      message: 'Only the person who requested this invoice, or its owner, copies lines onto it.',
      status: 403,
    },
    RECORD_NOT_FOUND: {
      message: 'This invoice request no longer exists.',
      status: 404,
    },
    VALIDATION_FAILED: {
      message: 'No lines were copied.',
      status: 400,
      reasons: {
        not_open: { message: 'This invoice request is submitted, so its lines are locked. Recall it from its approval to change them.' },
        no_order: { message: 'This invoice request names no order. Choose its order first, or type the lines.' },
        no_rate: { message: 'Enter the tax rate, from 0 to 100.' },
        no_order_lines: { message: 'The order has no lines to copy.' },
      },
    },
  },
  params: [
    { name: 'tax_rate', label: 'Tax Rate / Levy Rate', type: 'number', required: true, helpText: 'Given to every copied line; change a line\'s rate afterwards if it differs.' },
  ],
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "rejected" || record.status == "withdrawn")
    && has(record.crm_sales_order) && !isBlank(record.crm_sales_order)
    && ((has(record.requested_by) && record.requested_by == current_user.id)
      || (has(record.owner_id) && record.owner_id == current_user.id))`,
  successMessage: 'The order\'s lines were copied onto invoice request {{ record.request_number }}.',
  refreshAfter: true,
};

/**
 * The body of Register Invoice. A script writes as the system, so it judges
 * the caller first: finance (Accounts Receivable, Finance Controller) or an
 * administrator, on a request To Invoice or Partly Invoiced. Each refusal is
 * a code of the action's `refusals`, a reason under it, so the person reads
 * it in their language. The invoice and its lines are written in one
 * transaction, through every rule an invoice save meets: the number issued
 * once per account, the cap at the request's Not Yet Registered amount
 * (`invoice_request_register`, `invoice_line_cap`), the type and the medium.
 */
const REGISTER_INVOICE_SOURCE = `
      const positions = (ctx.session && Array.isArray(ctx.session.positions)) ? ctx.session.positions : [];
      const refOf = (v) => (v && typeof v === 'object' ? String(v.id || '') : String(v || ''));
      const num = (v) => { const n = typeof v === 'number' ? v : Number(v || 0); return isFinite(n) ? n : 0; };
      const cents = (v) => Math.round(v * 100) / 100;
      const FINANCE = ['crm_ar_accountant', 'crm_finance_controller', 'platform_admin', 'org_owner', 'org_admin'];
      if (!positions.some((p) => FINANCE.includes(p))) {
        throw Object.assign(new Error('register_invoice: not finance'), { code: 'FORBIDDEN' });
      }
      const id = ctx.recordId ? String(ctx.recordId) : '';
      const request = id ? await ctx.api.object('crm_invoice_request').findOne({
        where: { id: id },
        fields: ['id', 'status', 'crm_account', 'crm_sales_order', 'crm_contract', 'invoice_type', 'invoice_medium'],
      }) : null;
      if (!request) throw Object.assign(new Error('register_invoice: the request is gone'), { code: 'RECORD_NOT_FOUND' });
      if (request.status !== 'to_invoice' && request.status !== 'partly_invoiced') {
        throw Object.assign(new Error('register_invoice: not to invoice'), { code: 'VALIDATION_FAILED', reason: 'not_to_invoice' });
      }
      const text = (v) => (v === null || v === undefined ? '' : String(v).trim());
      if (!text(input.invoice_number) || !text(input.issue_date)) {
        throw Object.assign(new Error('register_invoice: number and date'), { code: 'VALIDATION_FAILED', reason: 'number_and_date' });
      }
      // Per rate: what the request's lines ask for, less what its registered
      // invoices already carry at that rate: the issued ones, and the
      // red-reversed ones, which count in its Registered (hotcrm#3059).
      const left = {};
      const add = (rate, amount, tax) => {
        const key = String(cents(num(rate)));
        const cur = left[key] || { rate: cents(num(rate)), amount: 0, tax: 0 };
        cur.amount += amount;
        cur.tax += tax;
        left[key] = cur;
      };
      const asked = await ctx.api.object('crm_invoice_request_line').find({
        where: { crm_invoice_request: id }, fields: ['id', 'tax_rate', 'amount', 'tax'], top: 500,
      });
      for (const l of asked) add(l.tax_rate, num(l.amount), num(l.tax));
      const registered = await ctx.api.object('crm_invoice').find({
        where: { crm_invoice_request: id, status: { $in: ['issued', 'red_reversal_in_progress', 'red_reversed'] } }, fields: ['id'], top: 500,
      });
      const invoiceIds = registered.map((r) => refOf(r.id)).filter((v) => v);
      if (invoiceIds.length) {
        const carried = await ctx.api.object('crm_invoice_line').find({
          where: { crm_invoice: { $in: invoiceIds } }, fields: ['id', 'tax_rate', 'amount', 'tax'], top: 5000,
        });
        for (const l of carried) add(l.tax_rate, -num(l.amount), -num(l.tax));
      }
      const lines = Object.keys(left).map((k) => left[k])
        .map((l) => ({ rate: l.rate, amount: cents(l.amount), tax: cents(l.tax) }))
        .filter((l) => l.amount > 0)
        .sort((a, b) => b.rate - a.rate);
      if (!lines.length) {
        throw Object.assign(new Error('register_invoice: nothing left'), { code: 'VALIDATION_FAILED', reason: 'nothing_left' });
      }
      let total = 0;
      for (const l of lines) total += l.amount;
      let invoiceId = '';
      await ctx.api.transaction(async () => {
        const invoice = await ctx.api.object('crm_invoice').insert({
          crm_invoice_request: id,
          crm_account: refOf(request.crm_account),
          crm_sales_order: refOf(request.crm_sales_order) || null,
          crm_contract: refOf(request.crm_contract) || null,
          invoice_number: text(input.invoice_number),
          issue_date: text(input.issue_date).slice(0, 10),
          invoice_type: input.invoice_type || request.invoice_type || null,
          invoice_medium: input.invoice_medium || request.invoice_medium || null,
          invoice_file: input.invoice_file || null,
          amount: cents(total),
          status: 'issued',
          source: 'manual',
        });
        invoiceId = refOf(invoice && invoice.id);
        for (const l of lines) {
          await ctx.api.object('crm_invoice_line').insert({
            crm_invoice: invoiceId, tax_rate: l.rate, amount: l.amount, tax: l.tax,
          });
        }
      });
      return { id: invoiceId, lines: lines.length, amount: cents(total) };
`;

/**
 * Register Invoice (hotcrm#3057, part of #3050): finance records the invoice
 * it issued in the tax platform or the ERP against the request. The dialog
 * takes the invoice number, the issue date, the type and the medium (the
 * request's, as approved, unless the issued invoice differs) and the PDF;
 * the invoice is created with the request's account, order and contract, and
 * one line per tax rate filled from the request (the maintainer, 2026-12-23):
 * what the request's lines ask for at that rate less what its invoices
 * already carry. Finance adjusts the lines on the invoice to what was
 * actually issued; the invoice's Amount and Tax are the lines' sums.
 *
 * Several invoices per request (a customer who wants the invoice split): each
 * one at most what the request has not registered yet. The request's status
 * follows: Partly Invoiced, then Invoiced once all of it is registered.
 */
export const RegisterInvoiceAction: Action = {
  name: 'register_invoice',
  label: 'Register Invoice',
  objectName: 'crm_invoice_request',
  icon: 'receipt',
  type: 'script',
  description: 'Record the invoice issued for this request, with its lines per tax rate filled from the request.',
  submitText: 'Register',
  body: {
    language: 'js',
    source: REGISTER_INVOICE_SOURCE,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30000,
  },
  refusals: {
    FORBIDDEN: {
      message: 'Only finance (Accounts Receivable or Finance Controller) registers invoices.',
      status: 403,
    },
    RECORD_NOT_FOUND: {
      message: 'This invoice request no longer exists.',
      status: 404,
    },
    VALIDATION_FAILED: {
      message: 'No invoice was registered.',
      status: 400,
      reasons: {
        not_to_invoice: { message: 'Invoices are registered only on a request that is To Invoice or Partly Invoiced.' },
        number_and_date: { message: 'Enter the invoice number and the issue date.' },
        nothing_left: { message: "Every tax rate of this request's lines is already registered. Correct the registered invoices' lines, or mark invoicing complete." },
      },
    },
  },
  params: [
    { field: 'invoice_number', objectOverride: 'crm_invoice', required: true },
    { field: 'issue_date', objectOverride: 'crm_invoice', required: true },
    { field: 'invoice_type', required: true, defaultFromRow: true },
    { field: 'invoice_medium', required: true, defaultFromRow: true },
    { field: 'invoice_file', objectOverride: 'crm_invoice' },
  ],
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "to_invoice" || record.status == "partly_invoiced")
    && ("crm_ar_accountant" in current_user.positions || "crm_finance_controller" in current_user.positions)`,
  successMessage: 'An invoice was registered against request {{ record.request_number }}. Adjust its lines on the invoice if what was issued differs.',
  refreshAfter: true,
};
