// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * A Disabled billing info is never the account's Default (hotcrm#3052): a
 * write that leaves a record Disabled clears its Default, before the row is
 * stored. Disabled records are not offered on an invoice request, and the
 * Default is the one a request starts from, so the two cannot stand together.
 * No refusal: disabling the default is a normal step, and the account then has
 * no default until another record is marked.
 */
const billingInfoDisabledNotDefault: Hook = {
  name: 'billing_info_disabled_not_default',
  object: 'crm_billing_info',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 100,
  description: 'A disabled billing info is never the default: saving it disabled clears its Default.',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    if (!input) return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const disabled = 'disabled' in input ? input.disabled === true : previous.disabled === true;
    const isDefault = 'is_default' in input ? input.is_default === true : previous.is_default === true;
    if (disabled && isDefault) input.is_default = false;
  },
};

/**
 * One Default per account (hotcrm#3052): when a billing info becomes its
 * account's Default, the account's other billing info drop the flag. The shape
 * of `contact_primary_per_account` (`src/sales/objects/contact.hook.ts`):
 *
 * - After the write, so `ctx.result` is the row as stored. Blocking, so the
 *   clearing writes ride the write's own unit of work.
 * - Runs as the writer: `crm_billing_info` is `controlled_by_parent`, so who
 *   may write one billing info of an account may write all of them.
 * - No loop: a clearing write stores `false`, and only a row that just became
 *   the Default reaches the read below.
 * - Rule 10: the read is pinned to one account id, under the writer's own
 *   context.
 *
 * ⛔ No record is ever made the Default here: which one is stays the writer's
 * call.
 */
const billingInfoDefaultPerAccount: Hook = {
  name: 'billing_info_default_per_account',
  object: 'crm_billing_info',
  events: ['afterInsert', 'afterUpdate'],
  priority: 300,
  description: "When a billing info becomes its account's default, clear the flag on the account's other billing info.",
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    const row = ctx.result as Record<string, unknown> | undefined;
    if (!api || !row || row.is_default !== true) return;
    const id = row.id;
    const accountId = row.crm_account;
    if (typeof id !== 'string' || typeof accountId !== 'string') return;
    const previous = ctx.previous;
    if (previous?.is_default === true && previous.crm_account === accountId) return;
    const defaults = await api.object('crm_billing_info').find({
      where: { crm_account: accountId, is_default: true },
      fields: ['id'],
      top: 200,
    });
    // Already cleared by a record written in the same batch, whose own pass
    // ran first: that one keeps the flag.
    if (!defaults.some((r) => r.id === id)) return;
    for (const other of defaults) {
      if (typeof other.id !== 'string' || other.id === id) continue;
      await api.object('crm_billing_info').update({ id: other.id, is_default: false }, { where: { id: other.id } });
    }
  },
};

/**
 * A request already submitted keeps the details it was submitted with, and
 * says so when its Billing Info changes (hotcrm#3144): when a write changes
 * any detail a request copies (type, medium, title, taxpayer ID, address,
 * phone, bank, account, recipient, mailing address, email), every request
 * naming this Billing Info that is In Approval, To Invoice or Partly
 * Invoiced — submitted, and not yet all invoiced — gains **Billing Info
 * Changed After Submit** in its Billing Details Reminder. Its details do not
 * follow: what Accounts Receivable approves, or approved, is what the invoice
 * is issued from. A Draft, Rejected or Withdrawn request is not touched; it
 * is reminded against the last approved request when it is next saved
 * (`invoice_request_billing`, `invoice_request.hook.ts`). Marking the Default
 * or Disabled changes no detail and marks nothing.
 *
 * `runAs: 'system'`: the reminder is read-only to people, and the writer of a
 * Billing Info edits no request. Rule 10: the read is pinned to this record's
 * id and organization.
 */
const billingInfoRequestCheck: Hook = {
  name: 'billing_info_request_check',
  object: 'crm_billing_info',
  events: ['afterUpdate'],
  priority: 400,
  runAs: 'system',
  description: 'Remind the submitted invoice requests that name this billing info when its details change after their submit.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    const row = ctx.result as Record<string, unknown> | undefined;
    if (!api || !row || typeof row.id !== 'string') return;
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const DETAILS = [
      'default_invoice_type', 'default_invoice_medium', 'invoice_title', 'tax_id', 'billing_address', 'billing_phone',
      'bank_name', 'bank_account', 'recipient_name', 'recipient_mobile', 'mailing_address', 'receiving_email',
    ];
    const norm = (v: unknown): string => (v === null || v === undefined ? '' : String(v).trim());
    if (!DETAILS.some((f) => f in row && norm(row[f]) !== norm(previous[f]))) return;
    const list = (v: unknown): string[] => {
      if (Array.isArray(v)) return v.map(String);
      if (typeof v !== 'string' || v.trim() === '') return [];
      try {
        const parsed: unknown = JSON.parse(v);
        if (Array.isArray(parsed)) return parsed.map(String);
      } catch {
        // A comma list, as some drivers store a multiple select.
      }
      return v.split(',').map((x) => x.trim()).filter(Boolean);
    };
    const org = row.organization_id;
    const requests = await api.object('crm_invoice_request').find({
      where: {
        crm_billing_info: row.id,
        status: { $in: ['in_approval', 'to_invoice', 'partly_invoiced'] },
        ...(typeof org === 'string' && org ? { organization_id: org } : {}),
      },
      fields: ['id', 'billing_reminder'],
      top: 500,
    });
    for (const request of requests) {
      if (typeof request.id !== 'string') continue;
      const reminder = list(request.billing_reminder);
      if (reminder.includes('changed_after_submit')) continue;
      // Held between an approval decision and its judgement (hotcrm#3227): the
      // platform refuses this write RECORD_LOCKED. Skip that request and go on,
      // as `sales_order_status_request_check` does (`guarded`), so one held
      // request neither fails the Billing Info's save nor leaves the others
      // unreminded. Anything else still throws.
      try {
        await api.object('crm_invoice_request').update(
          { id: request.id, billing_reminder: [...reminder, 'changed_after_submit'] },
          { where: { id: request.id } },
        );
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code !== 'RECORD_LOCKED') throw err;
      }
    }
  },
};

export default [billingInfoDisabledNotDefault, billingInfoDefaultPerAccount, billingInfoRequestCheck];
