// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';
import { createO2cRowStamp } from './_row-stamp';

/** The account stamp and Synced At — see `_row-stamp.ts`. */
const invoiceRowStamp: Hook = createO2cRowStamp('crm_invoice', 'invoice_row_stamp');

/**
 * An invoice's own derived figures, on every save:
 *
 *   - `due_date`, when it is empty: the issue date plus the Payment Terms of
 *     the contract, or else of the order (hotcrm#2560; the shared
 *     `payment_terms` picklist: Net 15/30/60/90 days, Due on Receipt the same
 *     day). Finance may always write a due date outright; the hook only fills
 *     a gap. An invoice whose contract and order carry no terms, or that names
 *     neither (hotcrm#2557), has none to read, so its due date stays as typed.
 *     `invoice_row_stamp` (priority 50) has already filled the contract from
 *     the order or the step, so an order under a contract reads the
 *     contract's terms first.
 *   - `open_amount` = amount − paid, never below 0, and `overpaid_amount` =
 *     paid − amount when the payments exceed the invoice, else 0 (#2513).
 *     Hidden since the 2026-11-26 ruling (hotcrm#2806: an invoice is not set
 *     against payments), and kept current on the rows entered before.
 *     `paid_amount` is a summary the engine recomputes by an UPDATE of this
 *     invoice when a payment is written, so that update passes through here
 *     too and both figures follow the payment. A cancelled invoice is open
 *     for nothing and overpaid by nothing.
 */
const invoiceFigures: Hook = {
  name: 'invoice_figures',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  description: 'Fill an empty Due Date from the payment terms of the contract, or else the order, and keep Open = Amount − Paid (never below 0) and Overpaid = the excess.',
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input } = ctx;
    if (!input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

    // Due date — only where none is held.
    const dueDate = pick('due_date');
    const issueDate = pick('issue_date');
    const api = ctx.api as HookApi | undefined;
    if ((dueDate == null || dueDate === '') && typeof issueDate === 'string' && issueDate !== '' && api) {
      const termDays: Record<string, number> = { net_15: 15, net_30: 30, net_60: 60, net_90: 90, due_on_receipt: 0 };
      const termsOf = (row: Record<string, unknown> | null | undefined): string =>
        typeof row?.payment_terms === 'string' && row.payment_terms in termDays ? row.payment_terms : '';
      const contractId = refId(pick('crm_contract'));
      const contract = contractId
        ? await api.object('crm_contract').findOne({ where: { id: contractId }, fields: ['id', 'payment_terms'] })
        : null;
      let terms = termsOf(contract);
      const orderId = refId(pick('crm_sales_order'));
      if (!terms && orderId) {
        terms = termsOf(await api.object('crm_sales_order').findOne({ where: { id: orderId }, fields: ['id', 'payment_terms'] }));
      }
      if (terms) {
        const day = new Date(`${issueDate.slice(0, 10)}T00:00:00.000Z`);
        if (!Number.isNaN(day.getTime())) {
          day.setUTCDate(day.getUTCDate() + termDays[terms]);
          input.due_date = day.toISOString().slice(0, 10);
        }
      }
    }

    // Open and Overpaid — only when a figure they read is part of this write.
    // Payments above the amount are allowed (#2513): the invoice is then fully
    // paid, Open floors at 0 and the excess is Overpaid, so no receivable that
    // sums Open goes negative. A cancelled invoice leaves every figure.
    if ('amount' in input || 'paid_amount' in input || 'status' in input || ctx.event === 'beforeInsert') {
      const diff = pick('status') === 'cancelled' ? 0 : Math.round((num(pick('amount')) - num(pick('paid_amount'))) * 100) / 100;
      input.open_amount = diff > 0 ? diff : 0;
      input.overpaid_amount = diff < 0 ? -diff : 0;
    }
  },
};

/**
 * An invoice's plan step belongs to the invoice's account (hotcrm#2755). The
 * form's picker lists every account's steps since the lookup lost its
 * `dependsOn` (see the field), and an import or an API write could always name
 * any step, so this rule is what keeps an invoice from counting toward one
 * account's receivable and another account's plan.
 *
 * It judges a write that sets the step, or that moves the account under a step
 * the invoice keeps, and reads the account as `invoice_row_stamp` (priority
 * 50, before this hook) left it: stamped from the order or the contract when
 * there is one. The refusal names the step, which is what the user chose.
 */
const invoicePlanStepGuard: Hook = {
  name: 'invoice_plan_step_guard',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 90,
  refusals: {
    VALIDATION_FAILED: {
      message: 'This payment plan belongs to another account. Choose a payment plan of this invoice\'s account.',
      status: 400,
      params: ['milestone'],
      reasons: {
        milestone_named: { message: '{{milestone}} belongs to another account. Choose a payment plan of this invoice\'s account.' },
      },
    },
  },
  description: 'Refuse an invoice whose payment plan belongs to another account.',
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
    const stepId = refId('crm_billing_milestone' in input ? input.crm_billing_milestone : previous.crm_billing_milestone);
    const accountId = ('crm_account' in input ? refId(input.crm_account) : '') || refId(previous.crm_account);
    if (!stepId || !accountId) return;
    // Only a write that can change the answer: the summary recompute and an
    // edit of the amount pass through here too.
    if (!('crm_billing_milestone' in input) && accountId === refId(previous.crm_account)) return;

    const step = await api.object('crm_billing_milestone').findOne({
      where: { id: stepId }, fields: ['id', 'name', 'crm_account'],
    });
    const owner = refId(step?.crm_account);
    if (!owner || owner === accountId) return;
    const named = typeof step?.name === 'string' && step.name !== '';
    const name = named ? String(step?.name) : 'This payment plan';
    throw Object.assign(refuse(
      `${name} belongs to another account. Choose a payment plan of this invoice's account.`,
      'VALIDATION_FAILED',
      400,
    ), named ? { reason: 'milestone_named', params: { milestone: name } } : {});
  },
};

/**
 * An Invoice Number is issued once per account (hotcrm#2830, the maintainer's
 * ruling 「2830 直接派发」). Measured on `main` at `776e7b7`: a second invoice
 * with the same number on the same account answered 201 at REST and at the
 * import, and the account's Invoiced counted both.
 *
 * Refused: a write that leaves an `issued` invoice holding the number of
 * another `issued` invoice of the same account (409 `DUPLICATE_VALUE`, naming
 * the number and the account, declared in `refusals` so a zh-CN, ja-JP or
 * es-ES caller reads it in their language). Allowed: the number of a
 * `cancelled` invoice, which is how a number is issued again after a
 * cancellation or a full credit at the source; and the same number on
 * another account.
 *
 * A hook, not an index: "issued rows only" is a partial unique index, which
 * the spec retired at protocol 17, and a plain unique index would refuse the
 * cancelled number the ruling allows. So two creates racing past this read at
 * once both land; the import writes row by row, so the race is two people
 * saving the same number in the same moment.
 *
 * Judged on an insert, and on an edit that moves the number, the account or
 * the status (an edit form re-sends every field, so a key carried unchanged
 * moves nothing): a pair stored before this rule stays editable, and only a
 * new duplicate is refused. It reads the account as `invoice_row_stamp`
 * (priority 50, before this hook) left it, stamped from the order or the
 * contract when the write names one.
 */
const invoiceNumberUnique: Hook = {
  name: 'invoice_number_unique',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 95,
  description: 'Refuse a second issued invoice with the same Invoice Number on the same account, naming both; a cancelled invoice\'s number may be issued again.',
  refusals: {
    DUPLICATE_VALUE: {
      message: 'Invoice {{ number }} is already issued to {{ account }}. Open that invoice, or cancel it before issuing its number again.',
      status: 409,
      params: ['number', 'account'],
    },
  },
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    const input = ctx.input;
    if (!api || !input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const text = (value: unknown): string => (typeof value === 'string' ? value : '');
    if (ctx.event === 'beforeUpdate') {
      const moves = ('invoice_number' in input && text(input.invoice_number) !== text(previous.invoice_number))
        || ('crm_account' in input && refId(input.crm_account) !== refId(previous.crm_account))
        || ('status' in input && input.status !== previous.status);
      if (!moves) return;
    }
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    // An insert that names no status takes the field's default, Issued.
    const status = pick('status') ?? 'issued';
    const number = text(pick('invoice_number'));
    const accountId = refId(pick('crm_account'));
    if (status !== 'issued' || !number || !accountId) return;
    const selfId = refId(previous.id ?? input.id);
    const twins = (await api.object('crm_invoice').find({
      where: { crm_account: accountId, invoice_number: number, status: 'issued' },
      fields: ['id'],
      top: 2,
    })).filter((row) => refId(row.id) !== selfId);
    if (twins.length === 0) return;

    const account = await api.object('crm_account').findOne({ where: { id: accountId }, fields: ['id', 'name'] });
    const name = typeof account?.name === 'string' && account.name !== '' ? account.name : 'this account';
    const err = new Error(`Invoice ${number} is already issued to ${name}. Open that invoice, or cancel it before issuing its number again.`) as Error & {
      code: string;
      params: Record<string, string>;
    };
    err.code = 'DUPLICATE_VALUE';
    err.params = { number, account: name };
    throw err;
  },
};

/**
 * Invoice Kind — the official combined name of the type and the medium
 * (hotcrm#3052, SAT announcement 2024 No. 11), e.g. 「电子发票（增值税专用发票）」
 * or 「增值税专用发票（纸质）」, written on every save that sets either. An
 * invoice with no medium counts as paper (maintainer, 2026-12-23); one with no
 * type has no kind. The labels are the select's options, so each locale reads
 * its own (`../translations/`).
 */
const invoiceKind: Hook = {
  name: 'invoice_kind',
  object: 'crm_invoice',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 110,
  description: 'Derive Invoice Kind, the official combined name, from Invoice Type and Invoice Medium (no medium counts as paper).',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    if (!input) return;
    if (ctx.event === 'beforeUpdate' && !('invoice_type' in input) && !('invoice_medium' in input)) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const pick = (key: string): unknown => (key in input ? input[key] : previous[key]);
    const type = pick('invoice_type');
    const medium = pick('invoice_medium') === 'e_invoice' ? 'e' : 'paper';
    input.invoice_kind = type === 'vat_special' || type === 'vat_ordinary' ? `${medium}_${type}` : null;
  },
};

/**
 * An invoice issued, cancelled, changed or deleted moves its order's and its
 * contract's Uninvoiced, and so their Available to Request (hotcrm#3055): it
 * refreshes Available to Request and the Quota Check on the invoice requests
 * In Approval on that order or contract — it writes their check empty, and
 * `invoice_request_quota` (`invoice_request.hook.ts`) decides the value. How
 * finance sees that an invoice registered directly took part of what a
 * request in approval asks for (the maintainer 2026-12-23: no automatic
 * rejection; the page marks it).
 *
 * Only a write that can move Uninvoiced: an insert or a delete, or an update
 * that changes the status, the amount, the order or the contract. `async`, so
 * it runs once the invoice's write, and the summary recompute that moves the
 * deal's Invoiced and Uninvoiced, are done; `runAs: 'system'` (the requests
 * are not all the writer's), pinned to the invoice's organization (AGENTS.md
 * rule 10).
 */
const invoiceQuotaRefresh: Hook = {
  name: 'invoice_quota_refresh',
  object: 'crm_invoice',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  priority: 400,
  runAs: 'system',
  async: true,
  onError: 'log',
  description: "Refresh the Quota Check on the invoice requests In Approval on the invoice's order or contract when the invoice moves their Uninvoiced.",
  handler: async (ctx: HookContext) => {
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const row = (ctx.event === 'afterDelete' ? {} : (ctx.result ?? {})) as Record<string, unknown>;
    if (ctx.event === 'afterUpdate') {
      const moved = ['status', 'amount', 'crm_sales_order', 'crm_contract'].some((k) => {
        const a = previous[k];
        const b = row[k];
        return (typeof a === 'object' || typeof b === 'object') ? refId(a) !== refId(b) : a !== b;
      });
      if (!moved) return;
    }
    const org = row.organization_id ?? previous.organization_id;
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const targets: Array<[string, string]> = [];
    for (const field of ['crm_sales_order', 'crm_contract']) {
      for (const id of [refId(previous[field]), refId(row[field])]) {
        if (id && !targets.some(([f, v]) => f === field && v === id)) targets.push([field, id]);
      }
    }
    const done: string[] = [];
    for (const [field, id] of targets) {
      const open = await api.object('crm_invoice_request').find({
        where: { [field]: id, status: 'in_approval', ...inOrg },
        fields: ['id'],
        top: 500,
      });
      for (const r of open) {
        const rid = refId(r.id);
        if (!rid || done.includes(rid)) continue;
        done.push(rid);
        await api.object('crm_invoice_request').update({ id: rid, quota_check: null }, { where: { id: rid } });
      }
    }
  },
};

export default [invoiceRowStamp, invoicePlanStepGuard, invoiceNumberUnique, invoiceFigures, invoiceKind, invoiceQuotaRefresh];
