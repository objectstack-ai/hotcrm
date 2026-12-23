// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * The lines of an invoice (hotcrm#3057), in the order they run on a save:
 *
 *   80 `invoice_line_tax` — an empty Tax is Amount ÷ (1 + rate) × rate,
 *                           rounded to the cent
 *   90 `invoice_line_cap` — a line may not take an invoice registered against
 *                           a request above that request's Not Yet Registered
 *                           amount
 */
const invoiceLineTax: Hook = {
  name: 'invoice_line_tax',
  object: 'crm_invoice_line',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 80,
  description: 'Fill an empty Tax from the Amount and the rate: Amount ÷ (1 + rate) × rate, rounded to the cent.',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    if (!input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const tax = pick('tax');
    // A Tax typed outright is kept; one left empty, or cleared, is computed.
    // An edit of the amount or the rate that leaves the old tax recomputes it
    // only when the write clears Tax too: the printed figure is finance's.
    if (tax !== null && tax !== undefined && tax !== '') return;
    const num = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };
    const amount = num(pick('amount'));
    const rate = num(pick('tax_rate')) / 100;
    input.tax = Math.round((amount / (1 + rate)) * rate * 100) / 100;
  },
};

/**
 * One registration at most the request's Not Yet Registered amount
 * (hotcrm#3055's seam, closed by hotcrm#3057; #3050 「单次登记金额不超过申请未登记金额」).
 * An issued invoice that names an invoice request carries its lines' sum as
 * its Amount (`invoice_request_register`, `invoice.hook.ts`), so a line write
 * that would take that sum above what the request has not registered yet,
 * this invoice's own registered amount given back, is refused here — on the
 * line, where the figure is typed. The same bound on the invoice's own
 * Amount is judged on the invoice.
 *
 * `runAs: 'system'`: the request and the invoice's other lines are read
 * whoever writes; every read pins the invoice's organization (AGENTS.md
 * rule 10). A cancelled invoice and one with no request are not bounded.
 */
const invoiceLineCap: Hook = {
  name: 'invoice_line_cap',
  object: 'crm_invoice_line',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 90,
  runAs: 'system',
  description: "Refuse a line that takes an invoice registered against a request above the request's Not Yet Registered amount.",
  refusals: {
    VALIDATION_FAILED: {
      message: "This invoice's lines would come to more than its invoice request has not registered yet. Lower the line.",
      status: 400,
      params: ['amount', 'unregistered'],
      reasons: {
        over_request: { message: "This invoice's lines would come to {{amount}}, above what its invoice request has not registered yet ({{unregistered}}). Lower the line to at most that." },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input } = ctx;
    const api = ctx.api as HookApi | undefined;
    if (!input || !api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    if (ctx.event === 'beforeUpdate' && !('amount' in input) && !('crm_invoice' in input)) return;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const num = (v: unknown): number => {
      const n = typeof v === 'number' ? v : Number(v ?? 0);
      return Number.isFinite(n) ? n : 0;
    };
    const cents = (n: number): number => Math.round(n * 100) / 100;
    const invoiceId = refId(pick('crm_invoice'));
    if (!invoiceId) return;
    const org = pick('organization_id');
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const invoice = await api.object('crm_invoice').findOne({
      where: { id: invoiceId, ...inOrg },
      fields: ['id', 'crm_invoice_request', 'status', 'amount', 'lines_amount'],
    });
    const requestId = refId(invoice?.crm_invoice_request);
    if (!invoice || !requestId || invoice.status === 'cancelled') return;
    const request = await api.object('crm_invoice_request').findOne({
      where: { id: requestId, ...inOrg },
      fields: ['id', 'total_amount', 'registered_amount'],
    });
    if (!request) return;
    const self = refId(previous.id);
    const lines = await api.object('crm_invoice_line').find({
      where: { crm_invoice: invoiceId, ...inOrg },
      fields: ['id', 'amount'],
      top: 500,
    });
    let others = 0;
    for (const l of lines) if (refId(l.id) !== self) others += num(l.amount);
    const total = cents(others + num(pick('amount')));
    // What this invoice already counts in the request's Registered is given
    // back: the bound is on the invoice as a whole.
    const unregistered = cents(num(request.total_amount) - num(request.registered_amount) + num(invoice.amount));
    if (total <= unregistered) return;
    const fmt = (n: number): string => n.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    throw Object.assign(refuse(
      `This invoice's lines would come to ${fmt(total)}, above what its invoice request has not registered yet (${fmt(unregistered)}). Lower the line to at most that.`,
      'VALIDATION_FAILED',
      400,
    ), { reason: 'over_request', params: { amount: fmt(total), unregistered: fmt(unregistered) } });
  },
};

export default [invoiceLineTax, invoiceLineCap];
