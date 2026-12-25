// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * Forecast lifecycle hook.
 *
 * Auto-derives the whole period family — `period_start`, `period_end` and
 * `period_label` — from `period` (+ `period_start`, when the caller supplies
 * one) so callers (UI, AI skill, the `forecast_snapshot` scheduled flow) don't
 * have to compute them. `snapshot_date` is not stamped here: it defaults to
 * today through its own `defaultValue` (`forecast.object.ts`, #2060 item 7),
 * which the engine applies before this hook, so the anchor below always sees
 * it on insert.
 *
 * Why `period_start` is derived here and nowhere else: a flow template can
 * express `{TODAY()}` and day offsets, but it has no way to say "the first day
 * of the calendar quarter containing today". If each writer computed its own
 * boundary we would get exactly the drift #530 pinned in the seeds — snapshots
 * labelled 'Q3 2026' whose `period_start` is some mid-quarter date, so every
 * "this quarter" equals-filter misses. One derivation, one definition: give
 * the object a `period` and it lands on a calendar-true boundary or not at all.
 *
 * NOTE: all helpers are inlined into `handler` because the build pipeline
 * lowers inline handlers — module-scope helpers would not survive lowering.
 */
const forecastDerive: Hook = {
  name: 'forecast_derive_period',
  object: 'crm_forecast',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 200,
  description: 'Derive period_start, period_end and period_label from period (anchored on snapshot_date).',
  handler: async (ctx: HookContext) => {
    // ⛔ A PREDICATE UPDATE DERIVES NOTHING HERE — ADR-0058 Addendum II D3.
    //
    // `update(obj, payload, { multi: true, where })` sends ONE `SET` clause for
    // all N matched rows, and the engine hands every row's `beforeUpdate` THAT
    // payload rather than a per-row copy. A payload write whose value — or
    // whose if-guard — reads `ctx.previous` therefore does not scope itself to
    // the row it was decided on. Both outcomes are measured on
    // 17.4.0, in this app, on a fresh `pnpm dev`:
    //
    //  - keys written for SOME rows only ⇒ the engine refuses the whole batch
    //    (`MULTI_UPDATE_HOOK_KEY_DIVERGENCE`) and writes nothing. This hook's
    //    own `if (!input.period_end)` did exactly that under the platform's
    //    seed-ownership claim: row 0 stamped `period_end` / `period_label`
    //    into the shared payload, rows 1-6 then saw them already set and
    //    stamped nothing, so all 7 seeded forecasts stayed ownerless (#1804).
    //  - the SAME key on EVERY row ⇒ nothing diverges, the batch resolves, and
    //    the LAST row's value is stored for all of them, in silence. That is
    //    what left `probability: 80` on closed-lost opportunities (#1275).
    //
    // `ctx.previous` on this path is supplied so a guard can REFUSE a write,
    // never so a rewrite can be aimed. Deriving is per-record work, so it
    // stands down here and still happens on the per-record path — which is
    // every writer this app has: all 19 `update_record` flow nodes and every
    // action and hook write through `ctx.api`, all of them by id. The platform's
    // seed-ownership claim is a predicate write too; it writes only `owner_id`,
    // which derives nothing, and on 19.0.0 it runs no hook (`skipAutomations`).
    //
    // ⚠️ The `ctx.event` half is load-bearing, not ceremony: a BATCH INSERT
    // also reports `dispatch.mode === 'per-row'`, and there each row carries
    // its OWN payload — dropping that half would stop the seeds deriving their
    // periods at all.
    if (ctx.event === 'beforeUpdate' && ctx.dispatch?.mode === 'per-row') return;

    const pad = (n: number) => String(n).padStart(2, '0');
    const isoDate = (d: Date) =>
      `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
    const MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const endOfMonth = (start: Date) =>
      new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 0));
    // "start + one period", a ROLLING window — calendar-true only because a
    // hand-filled `period_start` off a calendar boundary is now REFUSED by
    // `period_start_first_of_period` / `quarter_starts_on_quarter_boundary` in
    // `forecast.object.ts` (#1008). Before that rule, `2026-08-15` + `quarter`
    // derived `2026-10-31` under the label `Q3 2026`.
    const endOfQuarter = (start: Date) =>
      new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, 0));
    // First day of the calendar period CONTAINING `d` — the inverse of the
    // two helpers above, and the piece a flow template cannot express.
    const startOfPeriod = (period: string, d: Date) =>
      new Date(Date.UTC(
        d.getUTCFullYear(),
        period === 'quarter' ? Math.floor(d.getUTCMonth() / 3) * 3 : d.getUTCMonth(),
        1,
      ));
    const labelFor = (period: string, start: Date) => {
      if (period === 'quarter') {
        const q = Math.floor(start.getUTCMonth() / 3) + 1;
        return `Q${q} ${start.getUTCFullYear()}`;
      }
      return `${MONTHS[start.getUTCMonth()]} ${start.getUTCFullYear()}`;
    };

    const { input } = ctx;
    const previous = ctx.previous;
    const period =
      (typeof input.period === 'string' && input.period) ||
      (typeof previous?.period === 'string' && (previous.period as string)) ||
      'month';
    let startStr =
      (typeof input.period_start === 'string' && input.period_start) ||
      (typeof previous?.period_start === 'string' && (previous.period_start as string)) ||
      undefined;

    // No period_start anywhere ⇒ snapshot the period that contains the
    // snapshot day (falling back to today). `period_start` is a NOT NULL
    // column, so before this the write simply failed; deriving it is what
    // makes `{ period: 'quarter' }` a complete, calendar-true snapshot
    // request — the only shape an automated writer can express, and the one
    // the New Forecast form sends when the start is left blank (#2539).
    if (!startStr) {
      const anchorStr =
        (typeof input.snapshot_date === 'string' && input.snapshot_date) ||
        (typeof previous?.snapshot_date === 'string' && (previous.snapshot_date as string)) ||
        isoDate(new Date());
      const anchor = new Date(`${anchorStr.slice(0, 10)}T00:00:00Z`);
      if (!Number.isNaN(anchor.getTime())) {
        startStr = isoDate(startOfPeriod(period, anchor));
        input.period_start = startStr;
      }
    }

    if (startStr) {
      const start = new Date(`${startStr}T00:00:00Z`);
      if (!Number.isNaN(start.getTime())) {
        const end = period === 'quarter' ? endOfQuarter(start) : endOfMonth(start);
        if (!input.period_end) input.period_end = isoDate(end);
        if (!input.period_label) input.period_label = labelFor(period, start);
      }
    }
  },
};

/**
 * The owner's name, copied onto the forecast (#2435, ruling D).
 *
 * `owner_name` is the half of the record title that comes from another record,
 * the user who owns the row, and `display_title` reads it as one of this row's
 * own columns. This hook writes it from the forecast side, the same shape as
 * the line items' product title (`_line-item-price-fill.ts`). The rename side
 * is the `forecast_owner_rename` flow on the user record.
 *
 * It writes the owner's `name` in two cases. An owner is part of THIS write: an
 * insert, a hand-over to another owner (an empty owner clears the copy). Or an
 * update reaches a row that has an owner and no copy yet, which heals a row
 * stored before the field. Any other write leaves the copy alone, so the flow's
 * own write of a new name stands.
 *
 * A PREDICATE update hands every row one shared payload (ADR-0058 Addendum II
 * D3, see `forecast_derive_period` above). The heal reads `ctx.previous`, so it
 * stands down there. An owner named in that payload is the same for every row,
 * so its name still lands.
 *
 * ⚠️ A write made with `skipAutomations` never reaches this hook, and the
 * platform's seed-ownership claim is such a write (`CLAIM_WRITE_CTX`,
 * `@objectstack/plugin-security`). So on a fresh install the seeded forecasts
 * get the first administrator as owner and no copy: they are titled by the
 * period alone, measured on 19.0.0 (#3149). The next save that reaches a row
 * heals it, a person's edit or the seed replay re-pointing the row at a new
 * period; `scripts/backfill-record-titles.ts --apply` heals them all at once.
 * No other object is in this state: `crm_project_member.person_name`, the only
 * other stored copy of a user's name, has no seeded rows and does not follow
 * the owner.
 *
 * The name is read as the writer, as the engine read it through the lookup
 * before. A writer who may not read that user stores no name, and the title is
 * the period alone. Body-only rule: the body closes over `ctx` alone.
 */
const forecastOwnerName: Hook = {
  name: 'forecast_owner_name',
  object: 'crm_forecast',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 210,
  description: "Copy the owner's name onto the forecast; it is part of the forecast's title.",
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const { event, input } = ctx;
    const prev = ctx.previous;
    let ownerId: string | undefined;
    if (Object.prototype.hasOwnProperty.call(input, 'owner_id')) {
      if (typeof input.owner_id !== 'string' || input.owner_id === '') {
        input.owner_name = null;
        return;
      }
      ownerId = input.owner_id;
    } else if (event === 'beforeUpdate' && ctx.dispatch?.mode !== 'per-row'
      && (typeof prev?.owner_name !== 'string' || prev.owner_name.trim() === '')
      && typeof prev?.owner_id === 'string' && prev.owner_id !== '') {
      ownerId = prev.owner_id;
    }
    if (!ownerId) return;
    const owner = await api.object('sys_user').findOne({ where: { id: ownerId }, fields: ['id', 'name'] });
    const name = owner && typeof owner.name === 'string' ? owner.name.trim() : '';
    input.owner_name = name === '' ? null : name;
  },
};

export default [forecastDerive, forecastOwnerName];
