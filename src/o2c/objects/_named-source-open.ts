// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * An invoice or an invoice request names only records its writer can open
 * (hotcrm#3069 part C), asked before the hooks that read as the system.
 *
 * The platform refuses a reference to a record the writer cannot read, but
 * after every `before*` hook has run. Until an invoice and a request followed
 * their customer that was no matter: the access to the customer was judged
 * first. Now a hook that reads as the system would answer first, about a record
 * out of the writer's reach: what another company's request has not registered
 * yet (`invoice_request_register`), what is left to request on its order
 * (`invoice_request_quota`), whether its customer is in approval
 * (`invoice_request_account_approval`), whether an invoice number is used there
 * (`invoice_number_unique_unseen`). Measured over REST before this hook was.
 *
 * So it runs first (30) and as the WRITER, and asks only what the write itself
 * names or changes: a customer or a contract stamped from an order the writer
 * may use is not theirs to open, and an unchanged value sent back by a form is
 * no choice. A record that does not exist gets the same sentence, so the answer
 * does not tell the two apart.
 *
 * Plan steps and payments need none: no hook of theirs that reads as the system
 * answers about a record the write names.
 *
 * ⚠️ The handler runs body-only in the QuickJS sandbox (AGENTS.md, Tech Stack
 * rule 3): it reads the object from `ctx.object`, never from a closure.
 */
export function createNamedSourceOpen(objectName: string, hookName: string): Hook {
  return {
    name: hookName,
    object: objectName,
    events: ['beforeInsert', 'beforeUpdate'],
    priority: 30,
    description: 'Refuse naming an invoice request, an order, a contract or an account the writer cannot open, before any hook reads it as the system.',
    refusals: {
      VALIDATION_FAILED: {
        message: 'This record names an invoice request, an order, a contract or an account that does not exist or that you cannot open. Choose one you can open.',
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
      for (const key of ['crm_invoice_request', 'crm_sales_order', 'crm_contract', 'crm_account']) {
        const id = key in input ? refId(input[key]) : '';
        if (!id || id === refId(previous[key])) continue;
        if (await api.object(key).findOne({ where: { id }, fields: ['id'] })) continue;
        throw refuse(
          'This record names an invoice request, an order, a contract or an account that does not exist or that you cannot open. Choose one you can open.',
          'VALIDATION_FAILED',
          400,
        );
      }
    },
  };
}
