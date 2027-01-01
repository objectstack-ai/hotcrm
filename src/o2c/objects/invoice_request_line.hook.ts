// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * The lines of an invoice request (hotcrm#3054).
 *
 * - `invoice_request_line_lock` — a line cannot be added to, changed on,
 *   removed from or moved off or onto a request that is not open (Draft,
 *   Rejected, Withdrawn): locked while it is In Approval, frozen once it is
 *   approved or cancelled. The values of a line already there are also held
 *   by their `parent`-scoped `readonlyWhen`
 *   (`./invoice_request_line.object.ts`); adding or removing a whole line is
 *   judged here. A person's write only; the request's cascade delete passes.
 * - `invoice_request_line_number` — `line_number`, as on the order line.
 */
const invoiceRequestLineLock: Hook = {
  name: 'invoice_request_line_lock',
  object: 'crm_invoice_request_line',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 90,
  description: "Hold an invoice request's lines once it is submitted: they change only while it is a draft, rejected or withdrawn.",
  refusals: {
    RECORD_LOCKED: {
      message: 'Invoice request {{request}} is In Approval, so its lines are locked. Recall it from its approval to change them.',
      status: 409,
      params: ['request'],
      reasons: {
        frozen: { message: 'Invoice request {{request}} is approved or closed, so its lines are fixed.' },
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
    if (!ctx.user?.id || ctx.session?.isSystem) return;
    if (ctx.event === 'beforeDelete' && ctx.referentialCascadeDelete === true) return;
    const landing = ctx.input?.crm_invoice_request as unknown;
    const leaving = ctx.previous?.crm_invoice_request as unknown;
    const moved = ctx.event === 'beforeUpdate' && landing !== undefined && landing !== leaving;
    if (ctx.event === 'beforeUpdate' && !moved) {
      // A form that sends the line back unchanged is not a change.
      const VALUES = ['item_name', 'specification', 'quantity', 'unit_price', 'tax_rate'];
      const norm = (v: unknown): string => (v === null || v === undefined || v === '' ? '' : String(v));
      const input = (ctx.input ?? {}) as Record<string, unknown>;
      const previous = (ctx.previous ?? {}) as Record<string, unknown>;
      if (!VALUES.some((k) => k in input && norm(input[k]) !== norm(previous[k]))) return;
    }
    const ids = ctx.event === 'beforeInsert' ? [landing] : moved ? [landing, leaving] : [leaving];
    for (const id of ids) {
      if (typeof id !== 'string' || !id) continue;
      const request = await (ctx.api as HookApi | undefined)?.object('crm_invoice_request')
        .findOne({ where: { id }, fields: ['request_number', 'status'] });
      const status = typeof request?.status === 'string' ? request.status : 'draft';
      if (status === 'draft' || status === 'rejected' || status === 'withdrawn') continue;
      const name = String(request?.request_number ?? '');
      if (status === 'in_approval') {
        throw Object.assign(refuse(
          `Invoice request ${name} is In Approval, so its lines are locked. Recall it from its approval to change them.`,
          'RECORD_LOCKED',
          409,
        ), { params: { request: name } });
      }
      throw Object.assign(refuse(
        `Invoice request ${name} is approved or closed, so its lines are fixed.`,
        'RECORD_LOCKED',
        409,
      ), { reason: 'frozen', params: { request: name } });
    }
  },
};

/** `line_number` = (max under the request) + 1, as on the order line. */
const invoiceRequestLineNumber: Hook = {
  name: 'invoice_request_line_number',
  object: 'crm_invoice_request_line',
  events: ['beforeInsert'],
  priority: 110,
  runAs: 'system',
  description: 'Assign line_number = (max under the invoice request) + 1.',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    const api = ctx.api as HookApi | undefined;
    if (!api || !input) return;
    if (!ctx.user?.id && typeof input.line_number === 'number') return;
    const requestId = input.crm_invoice_request;
    if (typeof requestId !== 'string' || !requestId) return;
    const org = input.organization_id ?? ctx.session?.organizationId;
    const siblings = await api.object('crm_invoice_request_line').find({
      where: { crm_invoice_request: requestId, ...(typeof org === 'string' && org ? { organization_id: org } : {}) }, fields: ['line_number'], top: 5000,
    });
    let max = 0;
    for (const s of siblings) {
      if (typeof s.line_number === 'number' && s.line_number > max) max = s.line_number;
    }
    // A batch insert runs every row's beforeInsert before storing any row.
    const offset = ctx.dispatch?.mode === 'per-row' ? ctx.dispatch.index : 0;
    input.line_number = max + 1 + offset;
  },
};

export default [invoiceRequestLineLock, invoiceRequestLineNumber];
