// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * Account protection hook.
 *
 * - Validates `website` format and `annual_revenue` non-negative.
 * - Projects `billing_address.country` onto the flat `billing_country` column
 *   (#621) and classifies it into the `territory` select the territory sharing
 *   rules filter on (#639).
 * - Folds `name` into the `name_normalized` column lead conversion matches
 *   accounts on (#626).
 * - Lets only Convert Lead set `converted_from_lead_id`, the marker that
 *   exempts its account from `account_approval` (#2285).
 * - Refuses to delete a `customer` account that still has opportunities —
 *   open or closed, the account's sales history (#2019) — or activated
 *   contracts — contracts cascade with the account since #549.
 */
const accountHook: Hook = {
  name: 'account_protection',
  object: 'crm_account',
  events: ['beforeInsert', 'beforeUpdate', 'beforeDelete'],
  priority: 200,
  description:
    'Validate account fields and protect customer accounts with opportunities or activated contracts from deletion.',
  refusals: {
    VALIDATION_FAILED: {
      message: 'Website must start with http:// or https://',
      status: 400,
      reasons: {
        annual_revenue: { message: 'Annual Revenue must be greater than or equal to 0' },
        converted_from_lead: {
          message: 'Converted From Lead is set only by Convert Lead, when it creates the account. Leave it empty; the account goes to approval as a new account.',
        },
      },
    },
    DELETE_RESTRICTED: {
      message: 'Cannot delete customer account: 1 opportunity, open or closed, still references it. Delete the opportunity first, or mark the account inactive to retire it instead.',
      status: 409,
      params: ['count'],
      reasons: {
        opportunities: {
          message: 'Cannot delete customer account: {{count}} opportunities, open or closed, still reference it. Delete the opportunities first, or mark the account inactive to retire it instead.',
        },
        contract: { message: 'Cannot delete customer account: 1 activated contract still references it. Terminate or reassign it first.' },
        contracts: {
          message: 'Cannot delete customer account: {{count}} activated contracts still reference it. Terminate or reassign them first.',
        },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `./_refusal.ts` because a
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
    const { event, input } = ctx;

    if (event === 'beforeInsert' || event === 'beforeUpdate') {
      if (typeof input.website === 'string' && input.website.length > 0) {
        if (!/^https?:\/\//i.test(input.website)) {
          throw refuse('Website must start with http:// or https://', 'VALIDATION_FAILED', 400);
        }
      }
      if (typeof input.annual_revenue === 'number' && input.annual_revenue < 0) {
        throw Object.assign(refuse('Annual Revenue must be greater than or equal to 0', 'VALIDATION_FAILED', 400), { reason: 'annual_revenue' });
      }

      // ─── Territory (#621 storage location, #639 classification) ────────
      //
      // Two derived columns, one input. `billing_country` is the flat
      // projection of `billing_address.country`; `territory` is the CLASSIFIED
      // value the two territory sharing rules now filter on. This block is the
      // only writer of both.
      //
      // `billing_country` became a flat column because a sharing rule's CEL
      // condition is compiled into a pushdown-able query filter, and that
      // compiler rejects any path reaching INSIDE a composite `address` value
      // — `record.billing_address.country in [...]` is not translatable, so
      // plugin-sharing dropped both rules on every boot and `na_sales_team` /
      // `eu_sales_team` got nothing at all (#621).
      //
      // That fixed WHERE the country is read from and left WHAT the rules
      // match on unfixed: a free-text country. `United States` matched no
      // territory, silently, and the same country lists were restated in two
      // CEL strings and six documentation files. #639 replaced the matching
      // with `territory`, a declared select — see `./_territory.ts` for the
      // whole argument and for the authored tables this table is derived from.
      //
      // ── Two different recompute rules, on purpose ──
      //
      // `billing_country` MIRRORS the address, so it is rewritten only when
      // the write carries one: a partial update that never mentions
      // `billing_address` must leave it alone, or every unrelated edit would
      // blank the column. A write that CLEARS the address
      // (`billing_address: null`) does clear it — the key is present, the
      // value is empty.
      //
      // `territory` is a CLASSIFICATION, and #639 decided it is always a
      // stated fact rather than a blank ("belongs to no territory" and "nobody
      // filled it in" must not look alike). So it is also stated on an insert
      // that carries no address at all, where it is `other`. On an update that
      // does not mention the address it is left alone, exactly like the
      // projection — an unrelated edit must not re-derive it.
      //
      // Only `country` is read. `countryCode` is the ISO 3166-1 alpha-2 slot
      // and would be the better input, but it is optional and mostly empty in
      // this app's data; reading it in preference would move which slot decides
      // an account's territory, which #639 did not ask for. `UK` vs `GB` is
      // handled in the mapping instead (both are `emea`), which is why nothing
      // had to migrate.
      //
      // ── Why the map is INLINE rather than imported ──
      //
      // A hook handler is lowered to a metadata-only `body.source` and
      // evaluated inside QuickJS with no module scope, so an import is a
      // `ReferenceError` at runtime, not a closure; `extractHookBody` rejects
      // such a handler and `pnpm lint` (`os lint --strict`) runs that same
      // lowering pass over every registered hook (`hook-body/not-lowerable`).
      // The table therefore cannot be read from `./_territory.ts` here. It is
      // not trusted to stay in step
      // either: `test/territory-single-source.test.ts` parses this literal out
      // of the LOWERED body and asserts deep equality with the module's derived
      // map, so a country added to either side alone fails.
      if ('billing_address' in input || event === 'beforeInsert') {
        const address = input.billing_address;
        const country =
          address !== null && typeof address === 'object' && !Array.isArray(address)
            ? (address as { country?: unknown }).country
            : undefined;
        // The one normalisation rule, mirrored from `normalizeCountry`: trim,
        // collapse internal whitespace, upper-case. Every key below is written
        // in that form, so the lookup is a plain property read rather than a
        // pile of tolerant comparisons.
        const normalized =
          typeof country === 'string' ? country.trim().replace(/\s+/g, ' ').toUpperCase() : '';

        if ('billing_address' in input) {
          input.billing_country = normalized === '' ? null : normalized;
        }

        // A COPY of the map derived in `./_territory.ts`, kept here because a
        // sandboxed body cannot import it (see above). Edit `_territory.ts`
        // and mirror the result here — `test/territory-single-source.test.ts`
        // reads this literal back out of the lowered body and fails if the two
        // disagree, so the mirroring is enforced rather than remembered.
        const TERRITORY_BY_COUNTRY: Record<string, string> = {
          "US": "na", "CA": "na", "MX": "na",
          "GB": "emea", "DE": "emea", "FR": "emea", "IT": "emea", "ES": "emea",
          "UNITED STATES": "na", "UNITED STATES OF AMERICA": "na", "USA": "na",
          "CANADA": "na", "MEXICO": "na",
          "UK": "emea", "UNITED KINGDOM": "emea", "GREAT BRITAIN": "emea",
          "GERMANY": "emea", "FRANCE": "emea", "ITALY": "emea", "SPAIN": "emea"
        };
        input.territory = TERRITORY_BY_COUNTRY[normalized] || 'other';
      }

      // ─── Account-name match key (#626) ─────────────────────────────────
      //
      // `name_normalized` is the column `lead_conversion` matches accounts on,
      // and this block is its only writer. It exists because the flow that
      // reads it cannot compute it: `service-automation`'s template resolver
      // knows one function form (`NOW()` / `TODAY()`), so `{LOWER(x)}`,
      // `{TRIM(x)}` and `{x.toLowerCase()}` all resolve to `undefined` — and a
      // formula field has no physical column to filter on
      // (`fieldHasColumn(formula) === false`). The canonical form therefore has
      // to be established HERE, by the producer, exactly as `crm_lead.email`
      // and `crm_contact.email` are.
      //
      // lower + trim + collapse internal whitespace, so "Acme Corp",
      // "ACME  Corp" and " acme corp " all land on `acme corp`. That is the
      // whole transform: normalize-then-EXACT. Fuzzy matching is out of scope
      // (see the field's doc comment on `crm_account`).
      //
      // Recompute ONLY when the write carries the name — a partial update that
      // never mentions `name` must leave the key alone, or every unrelated edit
      // would blank it and make the account invisible to conversion. `name` is
      // required + notNull, so on insert it is always present; the null branch
      // is for a whitespace-only value the validator would reject anyway.
      //
      // Written inline, not as a module-scope helper, for the same reason as
      // the block above: hook bodies lower to metadata-only (no free
      // identifiers), which `pnpm lint` (`hook-body/not-lowerable`) enforces.
      if ('name' in input) {
        const rawName = input.name;
        const normalizedName =
          typeof rawName === 'string'
            ? rawName.trim().toLowerCase().replace(/\s+/g, ' ')
            : '';
        input.name_normalized = normalizedName === '' ? null : normalizedName;
      }

      // ─── Conversion marker (#2285) ─────────────────────────────────────
      //
      // `converted_from_lead_id` exempts the account from `account_approval`,
      // so it is a value only Convert Lead may write. It cannot be `readonly`
      // (the note on the field), so this block is the guard: a non-blank
      // value on INSERT must come from a flow run, and once stored it never
      // changes.
      //
      // `ctx.provenance.flowRunId` is the platform's server-stamped mark of a
      // write made by a flow data node: a REST create or the New form carries
      // none, and no client can supply it. `lead_conversion` is the only flow
      // that writes this column, pinned in
      // `test/account-conversion-approval.test.ts`. A system write (seed
      // replay, migration) is trusted as the platform trusts it everywhere.
      //
      // CLEARING is let through on purpose: deleting the lead makes the
      // engine null this lookup with an update of the account, and a cleared
      // marker reopens nothing, because the approval starts on insert only.
      if ('converted_from_lead_id' in input && !ctx.session?.isSystem) {
        const marker = input.converted_from_lead_id;
        const setsValue = marker !== null && marker !== undefined && marker !== '';
        const stored = event === 'beforeUpdate' ? (ctx.previous ?? {}).converted_from_lead_id : undefined;
        if (setsValue && (event === 'beforeUpdate' ? marker !== stored : !ctx.provenance?.flowRunId)) {
          throw Object.assign(refuse(
            'Converted From Lead is set only by Convert Lead, when it creates the account. Leave it empty; the account goes to approval as a new account.',
            'VALIDATION_FAILED',
            400,
          ), { reason: 'converted_from_lead' });
        }
      }
    }

    // Stamp last_activity_date when ownership or type changes.
    // USER writes only (`ctx.user?.id` — this repo's system-write signal, cf.
    // opportunity/quote hooks): the platform's seed-ownership claim re-owns
    // ownerless seeded accounts as a system write (the retired `demo_bootstrap`
    // sweep did the same every 10 minutes), and stamping those flattened every
    // seeded activity date to "today", emptying the churn report buckets.
    // D3 stand-down on the predicate path (`forecast.hook.ts`): `ownerChanged`
    // / `typeChanged` are decided against THIS row's `previous`, so the stamp
    // would spread to every matched row. The `billing_country` / `territory` /
    // `name_normalized` normalisation above reads only the payload and stays.
    if (event === 'beforeUpdate' && ctx.user?.id && ctx.dispatch?.mode !== 'per-row') {
      const prev = ctx.previous ?? {};
      const ownerChanged = typeof input.owner_id !== 'undefined' && input.owner_id !== prev.owner_id;
      const typeChanged = typeof input.type !== 'undefined' && input.type !== prev.type;
      if (ownerChanged || typeChanged) {
        input.last_activity_date = new Date().toISOString().slice(0, 10);
      }
    }

    if (event === 'beforeDelete') {
      const previous = ctx.previous;
      if (!previous || previous.type !== 'customer') return;
      const api = ctx.api as HookApi | undefined;
      if (!api) return;
      // EVERY opportunity, closed ones included (#2019). A closed deal is the
      // account's sales history — the won and lost amounts its rollups,
      // forecasts and win rates are read from — and the app keeps it: the
      // `crm_opportunity.crm_account` lookup is required and does not cascade,
      // so the engine refuses the delete while ANY deal names the account, and
      // `opportunity_lifecycle` freezes a closed deal against being moved to
      // another account. This guard used to count open deals only and tell the
      // user to "Close or reassign it first"; closing it was answered by the
      // engine's own refusal all the same. So the count is the engine's, and
      // the sentence names what frees the account for every deal it counts —
      // deleting it (an open deal could also be moved; a closed one cannot) —
      // and the way to retire a customer that keeps its history: the account
      // goes inactive, as `product_catalog` retires a product with a history.
      const opportunities = await api.object('crm_opportunity').count({
        where: { crm_account: previous.id },
      });
      if (opportunities > 0) {
        // Whole sentence per branch, not a stitched-together noun (#721). The
        // count switched the NOUN only (`opportunit{y,ies}`) while the verb and
        // the closing pronoun stayed plural, so the singular case read
        // "1 open opportunity still reference it. Close or reassign them
        // first." Agreement runs across three words here — noun, verb and
        // pronoun — and the two readable sentences are cheaper to keep correct
        // (and to grep for) than three interlocking conditionals.
        throw Object.assign(refuse(
          opportunities === 1
            ? 'Cannot delete customer account: 1 opportunity, open or closed, still references it. Delete the opportunity first, or mark the account inactive to retire it instead.'
            : `Cannot delete customer account: ${opportunities} opportunities, open or closed, still reference it. Delete the opportunities first, or mark the account inactive to retire it instead.`,
          'DELETE_RESTRICTED',
          409,
        ), opportunities === 1 ? {} : { reason: 'opportunities', params: { count: opportunities } });
      }
      // `crm_contract` is master-detail under the account (#549), so a delete
      // would cascade the signed agreements away. Activated = live (the same
      // definition `contact_integrity` uses); drafts and ended contracts go.
      const activeContracts = await api.object('crm_contract').count({
        where: { crm_account: previous.id, status: 'activated' },
      });
      if (activeContracts > 0) {
        throw Object.assign(refuse(
          activeContracts === 1
            ? 'Cannot delete customer account: 1 activated contract still references it. Terminate or reassign it first.'
            : `Cannot delete customer account: ${activeContracts} activated contracts still reference it. Terminate or reassign them first.`,
          'DELETE_RESTRICTED',
          409,
        ), activeContracts === 1 ? { reason: 'contract' } : { reason: 'contracts', params: { count: activeContracts } });
      }
    }
  },
};

/**
 * Customer Since (hotcrm#3281): the day the account first became a Customer.
 *
 * It follows the TYPE, not the sale, so the three ways an account becomes a
 * customer (`opportunity_on_won`, `contract_on_activation`, a person's edit,
 * import or API write) share this one place, and a write that leaves the type
 * alone never reaches it: a second sale of a customer changes nothing.
 *
 * Filled only when all of these hold:
 *   - the write moves the type to Customer (or creates the account as one);
 *   - the date the write leaves behind is empty;
 *   - the account was not a customer before. `former` says so itself; a type
 *     that no longer says so (Customer, then Prospect) is remembered in
 *     `customer_since_unknown`, set when an account leaves Customer or Former
 *     Customer with no date. Accounts from before the field existed have no
 *     date, so this is what keeps them empty.
 *
 * The day is the organization's (`ctx.timezone`), not the UTC day.
 *
 * A predicate write (`multi: true`) has ONE payload for every matched row
 * (ADR-0058 Addendum II D3, `forecast.hook.ts`), so there the before pass
 * stands down and each row is written by its id after the update, as the
 * system: the row's own earlier type decides.
 */
const accountCustomerSinceHook: Hook = {
  name: 'account_customer_since',
  object: 'crm_account',
  events: ['beforeInsert', 'beforeUpdate', 'afterUpdate'],
  priority: 300,
  runAs: 'system',
  description: 'Fill Customer Since with the day the account first becomes a Customer; never change a filled date, and leave it empty when the account was a customer before the date was kept.',
  handler: async (ctx: HookContext & { timezone?: string }) => {
    const { event, input } = ctx;
    const perRow = ctx.dispatch?.mode === 'per-row';
    if (event === 'beforeUpdate' ? perRow : event === 'afterUpdate' && !perRow) return;

    const prev = (ctx.previous ?? {}) as Record<string, unknown>;
    const type = 'type' in input ? input.type : prev.type;
    if (event !== 'beforeInsert' && type === prev.type) return;
    const since = 'customer_since' in input ? input.customer_since : prev.customer_since;
    if (since !== undefined && since !== null && since !== '') return;

    const wasCustomer = prev.type === 'customer' || prev.type === 'former' || prev.customer_since_unknown === true;
    const fill: Record<string, unknown> = {};
    if (wasCustomer) {
      if (prev.customer_since_unknown === true) return;
      fill.customer_since_unknown = true;
    } else if (type === 'customer') {
      fill.customer_since = new Intl.DateTimeFormat('en-CA', {
        timeZone: ctx.timezone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(new Date());
    } else {
      return;
    }

    if (event !== 'afterUpdate') {
      Object.assign(input, fill);
      return;
    }
    const api = ctx.api as HookApi | undefined;
    const id = typeof prev.id === 'string' ? prev.id : '';
    if (api && id) await api.object('crm_account').update({ id, ...fill }, { where: { id } });
  },
};

export default [accountHook, accountCustomerSinceHook];
