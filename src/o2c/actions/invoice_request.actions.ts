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
 * - **Submit** (requester; Draft, Rejected, Withdrawn) → In Approval. The
 *   approval that then runs is #3057's.
 * - **Withdraw** (requester; In Approval) → Withdrawn: corrected and submitted
 *   again, or cancelled.
 * - **Cancel** (requester; Draft, Rejected, Withdrawn) → Cancelled.
 * - **Cancel Request** (finance; To Invoice) → Cancelled, with a reason.
 * - **Invoicing Complete** (finance; To Invoice, Partly Invoiced) → Invoiced:
 *   the part not invoiced is closed.
 * - **Copy from Order Lines** (requester; open request with an order) — a
 *   script: a line per order line.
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
    && has(record.requested_by) && record.requested_by == current_user.id`,
  successMessage: 'Invoice request {{ record.request_number }} submitted for approval.',
  refreshAfter: true,
};

export const WithdrawInvoiceRequestAction: Action = {
  name: 'withdraw_invoice_request',
  label: 'Withdraw',
  objectName: 'crm_invoice_request',
  icon: 'undo-2',
  operation: 'update',
  patch: { status: 'withdrawn' },
  locations: ['record'],
  visible: P`has(record.status) && record.status == "in_approval" && has(record.requested_by) && record.requested_by == current_user.id`,
  confirmText: 'Withdraw this invoice request from approval? You can correct it and submit it again.',
  successMessage: 'Invoice request {{ record.request_number }} withdrawn.',
  refreshAfter: true,
};

export const CancelInvoiceRequestAction: Action = {
  name: 'cancel_invoice_request',
  label: 'Cancel',
  objectName: 'crm_invoice_request',
  icon: 'circle-x',
  operation: 'update',
  patch: { status: 'cancelled' },
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "rejected" || record.status == "withdrawn")
    && has(record.requested_by) && record.requested_by == current_user.id`,
  confirmText: 'Cancel this invoice request? A cancelled request cannot be reopened.',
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
 * judges the caller first: the requester (or an administrator), on a request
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
        where: { id: id }, fields: ['id', 'status', 'requested_by', 'crm_sales_order'],
      }) : null;
      if (!request) throw Object.assign(new Error('copy_order_lines: the request is gone'), { code: 'RECORD_NOT_FOUND' });
      const ADMIN = ['platform_admin', 'org_owner', 'org_admin'];
      if (refOf(request.requested_by) !== userId && !positions.some((p) => ADMIN.includes(p))) {
        throw Object.assign(new Error('copy_order_lines: not the requester'), { code: 'FORBIDDEN' });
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
  description: "Add a line for each of the order's lines, with its item, quantity and unit price, at the tax rate you enter.",
  submitText: 'Copy',
  body: {
    language: 'js',
    source: COPY_ORDER_LINES_SOURCE,
    capabilities: ['api.read', 'api.write', 'api.transaction'],
    timeoutMs: 30000,
  },
  refusals: {
    FORBIDDEN: {
      message: 'Only the person who requested this invoice copies lines onto it.',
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
        not_open: { message: 'This invoice request is submitted, so its lines are locked. Withdraw it to change them.' },
        no_order: { message: 'This invoice request names no order. Choose its order first, or type the lines.' },
        no_rate: { message: 'Enter the tax rate, from 0 to 100.' },
        no_order_lines: { message: 'The order has no lines to copy.' },
      },
    },
  },
  params: [
    { name: 'tax_rate', label: 'Tax Rate %', type: 'number', required: true, helpText: 'Given to every copied line; change a line\'s rate afterwards if it differs.' },
  ],
  locations: ['record'],
  visible: P`has(record.status) && (record.status == "draft" || record.status == "rejected" || record.status == "withdrawn")
    && has(record.crm_sales_order) && !isBlank(record.crm_sales_order)
    && has(record.requested_by) && record.requested_by == current_user.id`,
  successMessage: 'The order\'s lines were copied onto invoice request {{ record.request_number }}.',
  refreshAfter: true,
};
