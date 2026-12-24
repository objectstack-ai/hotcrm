// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * A red reversal request is made (hotcrm#3059, part of #3050): on the insert,
 *
 *   - **Only an Issued invoice** takes one. An invoice already Red Reversal
 *     In Progress (another request is In Approval or Approved) is refused, so
 *     a request cannot be made twice; a Red Reversed or a Cancelled invoice
 *     is refused too.
 *   - **The stamps**: the person who makes it is **Requested By** (the
 *     approval's first level is their manager), the account and the amount
 *     are the invoice's, and **Submitted At** is now. A request is born In
 *     Approval: its approval starts on this insert
 *     (`invoice_reversal_approval`).
 *
 * No account-approval gate (#3050: 「红冲申请不受客户审批闸门限制」): an
 * invoice was issued to the account already. Reads run as the writer, who
 * reads the invoice (a request is written only under it, `controlled_by_parent`).
 */
const invoiceReversalOpen: Hook = {
  name: 'invoice_reversal_open',
  object: 'crm_invoice_reversal',
  events: ['beforeInsert'],
  priority: 50,
  description: 'Accept a red reversal request only on an Issued invoice, and stamp the requester, the account, the amount and the submission time.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Only an issued invoice can be red-reversed. A cancelled invoice is not.',
      status: 400,
      reasons: {
        in_progress: { message: 'A red reversal of this invoice is already in progress. Wait for its approval, or for finance to register it.' },
        reversed: { message: 'This invoice is already red-reversed.' },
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
    const userId = ctx.user?.id ? String(ctx.user.id) : '';
    if (userId !== '' && !ctx.session?.isSystem) input.requested_by = userId;
    input.status = 'in_approval';
    input.submitted_at = new Date().toISOString();
    const invoiceId = refId(input.crm_invoice);
    if (!invoiceId) return;
    const invoice = await api.object('crm_invoice').findOne({
      where: { id: invoiceId },
      fields: ['id', 'status', 'crm_account', 'amount'],
    });
    // An invoice the writer cannot read: the master-detail refuses the write.
    if (!invoice) return;
    const status = String(invoice.status ?? 'issued');
    if (status === 'red_reversal_in_progress') {
      throw Object.assign(refuse(
        'A red reversal of this invoice is already in progress. Wait for its approval, or for finance to register it.',
        'VALIDATION_FAILED',
        400,
      ), { reason: 'in_progress' });
    }
    if (status === 'red_reversed') {
      throw Object.assign(refuse('This invoice is already red-reversed.', 'VALIDATION_FAILED', 400), { reason: 'reversed' });
    }
    if (status !== 'issued') {
      throw refuse('Only an issued invoice can be red-reversed. A cancelled invoice is not.', 'VALIDATION_FAILED', 400);
    }
    input.crm_account = refId(invoice.crm_account) || null;
    input.amount = typeof invoice.amount === 'number' ? invoice.amount : Number(invoice.amount ?? 0);
  },
};

/**
 * The invoice follows its red reversal request (hotcrm#3059, #3050:
 * 「审批开始后原发票为「红冲中」」, 「红冲申请驳回 / 撤回：原发票回到「已开具」」):
 *
 *   - a request made (In Approval) sets its invoice **Red Reversal In
 *     Progress**, which still counts as invoiced (maintainer, 2026-12-23);
 *   - a request Rejected or Withdrawn, or deleted before it was registered,
 *     sets its invoice back to **Issued**;
 *   - Approved changes nothing on the invoice: it stays In Progress until
 *     finance registers the red invoice (Register Red Reversal), which makes
 *     it **Red Reversed**.
 *
 * Only an invoice in the status the step expects moves, so an administrator's
 * repair of the invoice is not undone. `runAs: 'system'`: the requester does
 * not edit invoices, and the invoice's status is written only here and by
 * Register Red Reversal (`invoice_red_reversal_guard`, `invoice.hook.ts`). The
 * writes pin the request's organization (AGENTS.md rule 10).
 */
const invoiceReversalInvoiceSync: Hook = {
  name: 'invoice_reversal_invoice_sync',
  object: 'crm_invoice_reversal',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  priority: 400,
  runAs: 'system',
  description: 'Set the invoice Red Reversal In Progress when a red reversal request is made, and Issued again when it is rejected, withdrawn or deleted before it is registered.',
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
    const before = String(previous.status ?? '');
    const after = String(row.status ?? '');
    let from = '';
    let to = '';
    if (ctx.event === 'afterInsert' && after === 'in_approval') {
      from = 'issued';
      to = 'red_reversal_in_progress';
    } else if (ctx.event === 'afterUpdate' && after !== before && (after === 'rejected' || after === 'withdrawn')) {
      from = 'red_reversal_in_progress';
      to = 'issued';
    } else if (ctx.event === 'afterDelete' && (before === 'in_approval' || before === 'approved')) {
      from = 'red_reversal_in_progress';
      to = 'issued';
    }
    if (!to) return;
    const invoiceId = refId(row.crm_invoice) || refId(previous.crm_invoice);
    if (!invoiceId) return;
    const org = row.organization_id ?? previous.organization_id;
    const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
    const invoice = await api.object('crm_invoice').findOne({ where: { id: invoiceId, ...inOrg }, fields: ['id', 'status'] });
    if (!invoice || String(invoice.status ?? '') !== from) return;
    // By id alone: the read above pinned the organization, and the by-id
    // update path refuses any other predicate key.
    await api.object('crm_invoice').update({ id: invoiceId, status: to }, { where: { id: invoiceId } });
  },
};

export default [invoiceReversalOpen, invoiceReversalInvoiceSync];
