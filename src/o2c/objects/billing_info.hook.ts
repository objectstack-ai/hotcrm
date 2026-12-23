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
 * The invoice requests that name a Billing Info re-read it when it changes
 * (hotcrm#3054): each open or approved request (every status but Invoiced and
 * Cancelled) gets its **Billing Check** written empty, and the request's own
 * `invoice_request_billing` (`invoice_request.hook.ts`) decides the value on
 * that write — so finance sees the request turn to "Differs" or "Not
 * Verified" when the details or the Verified tick move, and the comparison
 * stays in one place. The snapshot itself is never touched: what was approved
 * stays as approved.
 *
 * `runAs: 'system'`: Billing Check is read-only to people, and the writer of
 * a Billing Info (finance ticking Verified, say) edits no request. Rule 10:
 * the read is pinned to this record's id and organization.
 */
const billingInfoRequestCheck: Hook = {
  name: 'billing_info_request_check',
  object: 'crm_billing_info',
  events: ['afterUpdate'],
  priority: 400,
  runAs: 'system',
  description: "Refresh the Billing Check on the invoice requests that name this billing info when it changes.",
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    const row = ctx.result as Record<string, unknown> | undefined;
    if (!api || !row || typeof row.id !== 'string') return;
    const org = row.organization_id;
    const requests = await api.object('crm_invoice_request').find({
      where: {
        crm_billing_info: row.id,
        status: { $in: ['draft', 'in_approval', 'rejected', 'withdrawn', 'to_invoice', 'partly_invoiced'] },
        ...(typeof org === 'string' && org ? { organization_id: org } : {}),
      },
      fields: ['id'],
      top: 500,
    });
    for (const request of requests) {
      if (typeof request.id !== 'string') continue;
      await api.object('crm_invoice_request').update({ id: request.id, billing_check: null }, { where: { id: request.id } });
    }
  },
};

export default [billingInfoDisabledNotDefault, billingInfoDefaultPerAccount, billingInfoRequestCheck];
