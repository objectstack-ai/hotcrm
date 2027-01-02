// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * A settled record takes back the link a delete took from it, and no other
 * (hotcrm#3192): one implementation for the quote, the opportunity and the lead.
 *
 * Deleting a contact or a deal empties the link of every record that names it
 * (`set_null`), settled ones too (#720). Restoring it from the recycle bin fills
 * the link again with an ordinary update as the person who restores. The freeze
 * of the three objects refused that update, so the whole restore was undone and
 * the record stayed deleted, for administrators too.
 *
 * ## Two hooks, one decision
 *
 * The freeze (`quote_workflow`, `opportunity_lifecycle`, `lead_automation`,
 * priority 200) lets a write through when all it changes is empty links being
 * filled, and refuses every other edit as before. This hook, right after it,
 * judges that write and refuses it unless the recycle bin says that a delete
 * emptied exactly this link of exactly this record, and that the record it
 * named is back. It is a hook of its own because it reads the recycle bin,
 * which only the platform may read: `runAs: 'system'` here elevates these reads
 * alone and none of the freeze's (AGENTS.md, Metadata semantics rule 9).
 * ⛔ Never remove it, or a freeze's yield to it, without the other.
 *
 * ## What it reads, and why a person cannot fake it
 *
 * The platform does not tell a hook that a write is a restore's (measured on
 * 19.1.0 and 19.2.0-next.20270101.1: `ctx.referentialFieldClear` marks the
 * delete's write only). It does keep the delete's own record until the restore
 * has written everything: a `sys_recycle_bin` entry, whose `snapshot`
 * (`RecycleBinSnapshotSchema`, `@objectstack/spec/data`) lists the links the
 * delete cleared. Only the engine writes that object, and no API serves it.
 *
 *   - `clearedReferences` holds this object, record, field and value.
 *   - The record named is live. Until it is restored it is not, so a hand edit
 *     finds none; once the restore is done the entry is gone. Both hold only
 *     while the restore writes.
 *   - It is the one deleted, by its `created_at`, which a restore writes back and
 *     a new record under the old id does not have.
 *
 * A contact deleted with its account stands in the account's entry, so that one
 * is read too.
 *
 * System writes are not judged, as the freeze does not judge them.
 *
 * ⚠️ The handler runs body-only in the QuickJS sandbox (AGENTS.md, Tech Stack
 * rule 3): it reads the object from `ctx.object`, never from a closure.
 */
export function createRestoredLinkHook(objectName: string, hookName: string): Hook {
  return {
    name: hookName,
    object: objectName,
    events: ['beforeUpdate'],
    priority: 205,
    runAs: 'system',
    description: 'On a settled record, fill an empty link only when a restore from the recycle bin puts back the record a delete took from it; refuse any other.',
    refusals: {
      RECORD_LOCKED: {
        message: 'An empty link on {{subject}} cannot be filled in by hand. Restoring a record from the recycle bin puts back only the links that its delete emptied.',
        status: 409,
        params: ['subject', 'name'],
      },
    },
    handler: async (ctx: HookContext) => {
      // The refusal envelope. ⚠️ Mirrored from `src/sales/objects/_refusal.ts` because a lowered
      // body has no module scope and `extractHookBody` THROWS on an import;
      // `test/refusal-envelope.test.ts` pins every copy against it.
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
      type Row = Record<string, unknown>;
      // Every link the three freezes yield on, with the object it names: the
      // keys are their `REFERENCE_FIELDS` (`test/3192-restore-onto-settled.test.ts`).
      // No person goes through the recycle bin, so no restore fills a Submitted By.
      const LINKS: Record<string, Record<string, string>> = {
        crm_quote: {
          crm_account: 'crm_account', crm_contact: 'crm_contact', crm_opportunity: 'crm_opportunity',
          crm_price_book: 'crm_price_book', submitted_by: '',
        },
        crm_opportunity: {
          crm_account: 'crm_account', primary_contact: 'crm_contact', crm_campaign: 'crm_campaign', submitted_by: '',
        },
        crm_lead: {
          converted_account: 'crm_account', converted_contact: 'crm_contact', converted_opportunity: 'crm_opportunity',
          duplicate_of_lead: 'crm_lead', duplicate_of_contact: 'crm_contact',
        },
      };
      const object = String(ctx.object ?? '');
      const previous = ctx.previous as Row | undefined;
      const input = (ctx.input ?? {}) as Row;
      if (!previous || !ctx.user?.id) return;
      const settled = object === 'crm_lead' ? previous.is_converted === true
        : object === 'crm_quote' ? ['accepted', 'rejected', 'expired'].includes(String(previous.status))
          : ['closed_won', 'closed_lost'].includes(String(previous.stage));
      const links = LINKS[object] ?? {};
      const filled = Object.keys(links).filter((k) => input[k] != null && previous[k] == null);
      if (!settled || filled.length === 0) return;

      const api = ctx.api as HookApi | undefined;
      const org = previous.organization_id ?? ctx.session?.organizationId;
      const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
      const instant = (v: unknown): number => (v == null ? NaN : new Date(v as string).getTime());
      const putBack = async (field: string): Promise<boolean> => {
        const value = input[field];
        if (!api || !links[field] || typeof value !== 'string') return false;
        const named = await api.object(links[field]!).findOne({ where: { id: value, ...inOrg } });
        if (!named) return false;
        // The record's own entry, or the one of the account it was deleted with.
        const entries = await api.object('sys_recycle_bin').find({
          where: { record_id: { $in: [value, named.crm_account].filter((id) => typeof id === 'string') }, ...inOrg },
          fields: ['id', 'snapshot'],
          top: 50,
        }).catch(() => []); // no recycle bin, no evidence
        return entries.some((entry) => {
          const snapshot = (typeof entry.snapshot === 'string' ? JSON.parse(entry.snapshot) : entry.snapshot) as
            { rows?: Array<{ object: string; id: string; values: Row }>; clearedReferences?: Row[] } | null;
          return (snapshot?.clearedReferences ?? []).some((r) =>
            r.object === object && r.id === previous.id && r.field === field && r.value === value)
            && (snapshot?.rows ?? []).some((r) =>
              r.object === links[field] && r.id === value && instant(r.values.created_at) === instant(named.created_at));
        });
      };
      for (const field of filled) {
        if (!(await putBack(field))) {
          // One sentence whatever was missing: it never tells whether the record
          // named exists, or was deleted. The title is the stored one; a lead
          // saved before titles were stored is named by its company.
          const name = [object === 'crm_lead' ? previous.display_title : previous.name, previous.company]
            .map((v) => (typeof v === 'string' ? v.trim() : '')).find(Boolean) ?? '';
          const kind = object === 'crm_lead' ? 'converted lead' : object === 'crm_quote' ? 'quote' : 'opportunity';
          const subject = name ? `${kind} ${name}` : `this ${kind}`;
          throw Object.assign(refuse(
            `An empty link on ${subject} cannot be filled in by hand. Restoring a record from the recycle bin puts back only the links that its delete emptied.`,
            'RECORD_LOCKED',
            409,
          ), { params: { subject, name } });
        }
      }
    },
  };
}
