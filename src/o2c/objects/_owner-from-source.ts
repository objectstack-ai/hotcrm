// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * Whose a plan step, an invoice request, an invoice and a payment is
 * (hotcrm#3069, the maintainer's ruling of 2026-12-29: 「谁的订单谁看」): the
 * owner of the order it names, else of the contract it names, else of the
 * customer. Never the person who typed it in: finance registers an invoice for
 * the rep who sold. One implementation, registered on each of the four objects
 * (the factory shape of `_row-stamp.ts`).
 *
 * - **Derived for everybody.** A person, an import, a flow, an action and a
 *   system write get the same owner.
 * - **An owner the caller names is never kept, in one of two ways.** Naming
 *   somebody else at creation needs the right to change owners on the object.
 *   Without it the platform refuses the write before this hook runs (`403
 *   PERMISSION_DENIED`; in an import, that row): finance on an invoice, a sales
 *   manager on a plan step or a request. With it (finance on a payment, an
 *   administrator, a system write) the name is replaced here.
 * - **Nobody edits it.** `owner_id` is `readonly` on the four objects, so the
 *   platform drops it from a person's edit, and Change Owner is off
 *   (`userActions.transfer`). A SYSTEM update that writes `owner_id` is stored
 *   as named: that is the door the follow flows use.
 * - **The order first, then the contract**, the order `owningCompany.inheritFrom`
 *   asks them in (hotcrm#3067), so the owner and the company come from one
 *   document. The invoice's request, and the payment's invoice and plan step,
 *   which the company asks before them, are not asked here: they have already
 *   given the row their order and contract (`_row-stamp.ts`,
 *   `invoice_request_register`), and their own owner is derived from the same
 *   two. The one row where the two part is a payment that names an order AND a
 *   plan step or invoice of another order of the same customer: its company is
 *   the step's, its owner the owner of the order it names.
 * - **A document without an owner is passed over**, as one without a company is.
 *   With no owner on any of the three, the row keeps the platform's: whoever
 *   created it, or nobody. So a row of an order nobody owns is the contract's
 *   owner's while the order has none, and the customer's owner's once the
 *   order's contract is cleared (the row's own contract is cleared with it). It
 *   does not follow a new owner of that contract or customer: the follow flows
 *   read the documents a row names, not whether those have an owner.
 * - **A row with neither an order nor a contract** (a deposit, an invoice on
 *   the account alone) takes the customer's owner right AFTER it is stored. The
 *   platform gives a row without a source document the company of its owner, so
 *   setting the owner first would book what one company collects on a shared
 *   customer as the customer's company's, and an import could not find the row
 *   again by its ERP Reference (it looks in the company of whoever imports).
 * - **Its company is the recorder's, and is never moved here.** Only a row
 *   that has none, recorded at the top unit of a group or by no one, takes the
 *   customer's company in that same second write, once (hotcrm#3069, record
 *   8284547557: otherwise only the top unit would reach it). A row with a
 *   company keeps it, also when it gets a document later.
 * - **On an edit**, only when the document that decides changes: another order,
 *   an order added to a row that had only a contract, the order cleared. Any
 *   other edit leaves the owner, so a row stored before this rule keeps the
 *   owner it has until its document gets a new one (record 8178805914 on the
 *   card). One stored WITHOUT an owner gets it within the hour from
 *   `../flows/billing-owner-fill.flow.ts` (record 8294497575). An update never moves the company.
 * - ⚠️ **One row per update.** A write by filter (`multi: true`) is one payload
 *   for all its rows, so one that changes the order, contract or customer of
 *   rows of two customers would give them all one owner. No door of the app
 *   does that; code that moves such rows writes them by id.
 * - **Restored from the recycle bin**, a row has the owner it had when it was
 *   deleted, until its document gets a new one.
 *
 * When the owner of the document itself changes, the rows follow by
 * `../flows/owner-follows-source.flow.ts`: a module does not hook another
 * package's object (ADR-0130 R4).
 *
 * `runAs: 'system'` (AGENTS.md rule 9): whoever writes the row may not be able
 * to open the order, and the owner is a fact of the row, not something shown to
 * them. Each read is one document by its id, in the row's organization (rule
 * 10). Before an insert the row has none yet, so it is the writer's session's.
 *
 * Priority 310: after every hook of the module that writes the order, the
 * contract or the account, and before the seller company (320), which goes last.
 *
 * ⚠️ The handler runs body-only in the QuickJS sandbox (AGENTS.md, Tech Stack
 * rule 3): it reads the object from `ctx.object`, never from a closure.
 */
export function createOwnerFromSource(objectName: string, hookName: string): Hook {
  return {
    name: hookName,
    object: objectName,
    events: ['beforeInsert', 'beforeUpdate', 'afterInsert'],
    priority: 310,
    runAs: 'system',
    description: 'Make the owner of the order the row\'s owner, else the owner of the contract, else of the customer, whoever writes the row.',
    handler: async (ctx: HookContext) => {
      type Row = Record<string, unknown>;
      // A reference arrives as an id, or expanded as `{ id }`.
      const refId = (value: unknown): string => {
        if (typeof value === 'string') return value;
        const id = value && typeof value === 'object' ? (value as Row).id : undefined;
        return typeof id === 'string' ? id : '';
      };
      const DOCUMENTS = ['crm_sales_order', 'crm_contract', 'crm_account'];
      const api = ctx.api as HookApi | undefined;
      if (!api) return;
      const input = (ctx.input ?? {}) as Row;
      const previous = (ctx.previous ?? {}) as Row;
      const stored = (ctx.result ?? {}) as Row;
      const before = (key: string): string => refId(previous[key]);
      const after = (key: string): string => refId(ctx.event === 'afterInsert' ? stored[key] : key in input ? input[key] : previous[key]);
      const org = ctx.event === 'afterInsert' ? stored.organization_id : input.organization_id ?? previous.organization_id ?? ctx.session?.organizationId;
      const inOrg = typeof org === 'string' && org ? { organization_id: org } : {};
      // The document that decides, and its owner.
      const read = (object: string, id: string): Promise<Row | null> =>
        api.object(object).findOne({ where: { id, ...inOrg }, fields: ['id', 'owner_id', 'owning_company_id'] });
      const decide = async (held: (key: string) => string): Promise<{ id: string; owner: string } | null> => {
        for (const object of DOCUMENTS) {
          const id = held(object);
          if (!id) continue;
          const document = await read(object, id);
          const owner = refId(document?.owner_id);
          if (owner) return { id, owner };
        }
        return null;
      };

      const named = after('crm_sales_order') !== '' || after('crm_contract') !== '';
      if (ctx.event === 'afterInsert') {
        if (named || typeof stored.id !== 'string') return;
        const customer = after('crm_account') ? await read('crm_account', after('crm_account')) : null;
        const owner = refId(customer?.owner_id);
        const company = refId(stored.owning_company_id) ? '' : refId(customer?.owning_company_id);
        const values = {
          ...(owner && owner !== refId(stored.owner_id) ? { owner_id: owner } : {}),
          ...(company ? { owning_company_id: company } : {}),
        };
        if (Object.keys(values).length === 0) return;
        const saved = await api.object(ctx.object).update({ id: stored.id, ...values }, { where: { id: stored.id } });
        // The create answers with this row: without the second write's values it
        // names the old owner and company, and a change sent with its `updated_at` is refused
        // as somebody else's (409 CONCURRENT_UPDATE; `_seller-company.ts`).
        Object.assign(stored, values);
        const at = (saved as Row | null | undefined)?.updated_at;
        if (at) stored.updated_at = at;
        return;
      }
      if (ctx.event === 'beforeInsert') {
        const now = named ? await decide(after) : null;
        if (now) input.owner_id = now.owner;
        return;
      }
      if (!DOCUMENTS.some((key) => key in input && after(key) !== before(key))) return;
      const now = await decide(after);
      if (!now || now.id === (await decide(before))?.id) return;
      input.owner_id = now.owner;
    },
  };
}
