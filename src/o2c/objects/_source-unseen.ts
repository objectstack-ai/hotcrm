// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * The other half of `invoice_plan_step_guard` and `payment_plan_step_stamp`
 * (hotcrm#3069 part C): an invoice or a payment that is moved to another
 * account while it keeps a plan step, or an invoice, the writer cannot open.
 *
 * Those two read as the writer and name what the writer chose. Since an
 * invoice and a plan step have an owner and a company of their own, one that a
 * colleague or the head office linked can be out of the writer's reach: read as
 * the writer it is not there, and the row would count toward one account's
 * figures and another account's plan. So what the row HOLDS is looked up here
 * as the system, by its id, in the row's organization (AGENTS.md rules 9 and
 * 10), and the sentence names no record.
 *
 * Only an update that moves the account. One the write names itself is the
 * platform's to refuse: it takes no reference to a record the writer cannot
 * read, and this hook says nothing that would tell them it exists.
 *
 * ⚠️ The handler runs body-only in the QuickJS sandbox (AGENTS.md, Tech Stack
 * rule 3): it reads the object from `ctx.object`, never from a closure.
 */
export function createSourceUnseen(objectName: string, hookName: string): Hook {
  return {
    name: hookName,
    object: objectName,
    events: ['beforeUpdate'],
    // After the two guards (90, 100), which answer first with a name.
    priority: 105,
    runAs: 'system',
    description: 'Refuse moving the row to another account while it keeps an invoice or a payment plan of the old one that the writer cannot open.',
    refusals: {
      VALIDATION_FAILED: {
        message: 'This record counts toward an invoice or a payment plan of its current account that you cannot open, so it cannot go to another account. Ask an administrator.',
        status: 400,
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
      const accountId = 'crm_account' in input ? refId(input.crm_account) : '';
      if (!accountId || accountId === refId(previous.crm_account)) return;
      const org = previous.organization_id;
      const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
      for (const object of ctx.object === 'crm_payment' ? ['crm_invoice', 'crm_billing_milestone'] : ['crm_billing_milestone']) {
        const id = refId(previous[object]);
        if (!id || (object in input && refId(input[object]) !== id)) continue;
        const held = await api.object(object).findOne({ where: { id, ...inOrg }, fields: ['id', 'crm_account'] });
        const of = refId(held?.crm_account);
        if (of && of !== accountId) {
          throw refuse(
            'This record counts toward an invoice or a payment plan of its current account that you cannot open, so it cannot go to another account. Ask an administrator.',
            'VALIDATION_FAILED',
            400,
          );
        }
      }
    },
  };
}
