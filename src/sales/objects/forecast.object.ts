// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P, cel } from '@objectstack/spec';

/**
 * Forecast Object
 *
 * Monthly / quarterly snapshot of pipeline by owner. Each record holds
 * the aggregated amounts at the moment of snapshot, so trend reports
 * ("how did our Q3 forecast change week over week?") can be built
 * without re-aggregating opportunity history.
 *
 * Written by:
 *   • `src/sales/flows/forecast-snapshot.flow.ts` — the `forecast_snapshot`
 *     scheduled flow, nightly at 03:00, one current-quarter row per active
 *     opportunity owner (#590). It never touches `quota`.
 *   • `revenue_forecasting` AI skill on demand
 *   • `forecast.hook.ts` derives the period family on every write; it creates
 *     nothing on its own. `snapshot_date` defaults to today through its own
 *     `defaultValue` below.
 *   • `forecast_owner_rename` (`src/sales/flows/`) writes `owner_name` on a
 *     user's forecasts when that user is renamed (#2435).
 *
 * Forecast categories follow the standard Salesforce ladder, and the buckets
 * are CUMULATIVE — each is a subset of the one above it:
 *   pipeline  → all open opps closing in the period
 *   best_case → open opps whose forecast_category is best_case OR commit
 *   commit    → open opps whose forecast_category is commit
 *   closed    → already-won amount in the period
 *
 * The bucket boundary is the stored `forecast_category` column (derived from
 * `stage` by the opportunity lifecycle hook), NOT a probability threshold —
 * one definition, shared with the "Commit & Best Case" opportunity view and
 * the `pipeline_by_forecast_category` dashboard widget.
 */
export const Forecast = ObjectSchema.create({
  name: 'crm_forecast',
  label: 'Forecast',
  pluralLabel: 'Forecasts',
  icon: 'trending-up',
  color: 'orange',
  description: 'Periodic pipeline snapshot by owner used for revenue forecasting.',

  // OWD is an authored decision (ADR-0090 D1/D7). Forecasts are personal to the
  // owner.
  sharingModel: 'private',
  // No Change Owner (#2697): the owner is part of the snapshot's identity
  // (one forecast per owner and period), so reassigning one rewrites whose
  // number it is.
  userActions: { transfer: false },
  // ADR-0079 record title: the period label and the owner's name (#2242),
  // both this row's own columns. See `display_title` below.
  nameField: 'display_title',
  // Explicit search targets (ADR-0061): the real columns the lookup picker
  // and global search match. Until #2230 they were required, because the
  // title was a formula with no column for `$search` to default to. The
  // title is stored now; these stay because they name what is searched.
  searchableFields: ['period_label'],
  highlightFields: ['owner_id', 'period', 'period_start', 'commit_amount', 'closed_amount'],

  fieldGroups: [
    { key: 'basic',   label: 'Snapshot',    icon: 'info' },
    { key: 'amounts', label: 'Amounts',     icon: 'dollar-sign' },
    { key: 'meta',    label: 'Source',      icon: 'database', collapse: 'collapsed' },
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      group: 'basic',
      system: true,
      readonly: false,
      trackHistory: true,
    }),


    period: Field.select({
      label: 'Period',
      required: true,
      storage: { notNull: true },
      group: 'basic',
      options: [
        { label: 'Month',   value: 'month', default: true },
        { label: 'Quarter', value: 'quarter' },
      ],
    }),

    // Wording mirrors the two refusal messages this field is bound by
    // (`period_start_first_of_period` / `quarter_starts_on_quarter_boundary`,
    // both below) so the form and the rejection agree on the same rule
    // instead of describing two different ones (#1085).
    //
    // A NOT NULL column the hook fills, ⛔ not `required` — the same shape as
    // `period_end` below, for the same reason (#2539). `forecast_derive_period`
    // places a start the write leaves out on the calendar period containing
    // `snapshot_date`, and the handbook tells a person they may leave it out;
    // the form reads `required` as "the user must type this" and cannot see
    // that derivation. Measured on 18.5.0 through the engine's write door, as
    // a sales manager: an insert with no `period_start` (absent or null)
    // stored the derived start, end and label; the hookless dry-run preview
    // stopped reporting "Period Start is required"; and an update that clears
    // it is still refused by the column ("Period Start is required and cannot
    // be cleared", `VALIDATION_FAILED`), exactly as it was with `required`.
    period_start: Field.date({
      label: 'Period Start',
      description:
        'Must be the first day of the period — e.g. 2026-08-01 for Aug 2026. A quarterly forecast must additionally start on a quarter boundary: January 1, April 1, July 1 or October 1.',
      storage: { notNull: true },
      group: 'basic',
    }),

    // Still not read-only: `forecast.hook.ts` fills it only when the write
    // leaves it unset, and `src/sales/data/forecast.seed.ts` hand-fills it on every
    // seeded row — so hand-entry is a capability this app uses. A hand-filled
    // value is pinned to the same calendar period `period_start` is
    // (`period_end_matches_calendar_period` below), and the description states
    // that rule rather than the weaker `period_end_after_start` it subsumes:
    // the form says what is actually enforced.
    //
    // A NOT NULL column the hook fills, ⛔ not `required` (#2060 item 7, C-08).
    // Measured on 18.0.0-next.3: the New Forecast form refused "Please check
    // the highlighted fields: … Period End …" and sent nothing, because the
    // form reads `required` as "the user must type this" and cannot see the
    // derivation, while a REST insert carrying only period + period_start
    // stored the derived end. The derivation cannot be a declared default:
    // `period_start` may itself be derived by the hook, after defaults run.
    // So the hook stays the producer (one derivation, see its header), and
    // `storage.notNull` keeps the column whole: an import with automations off
    // that leaves it out is still refused.
    period_end: Field.date({
      label: 'Period End',
      description:
        'Normally derived automatically from Period and Period Start. If set by hand, it must be the last day of that period — e.g. 2026-09-30 for a quarter starting 2026-07-01, or 2026-08-31 for Aug 2026.',
      storage: { notNull: true },
      group: 'basic',
    }),

    period_label: Field.text({
      label: 'Period Label',
      description: 'Human-friendly label, e.g. "Q3 2026" or "Aug 2026".',
      group: 'basic',
    }),

    // The owner's name as this row stores it: the half of the record title
    // that comes from another record (#2435, ruling D). A copy, kept in step
    // with the user record by two writers:
    //   • `forecast_owner_name` (`forecast.hook.ts`) on a save that names an
    //     owner (an insert, a hand-over to another owner) or that reaches a row
    //     with no copy yet, which is what heals a row older than this field;
    //   • `forecast_owner_rename` (`src/sales/flows/`) when the user is
    //     renamed: it rewrites the copy on that user's forecasts in each
    //     organization they belong to.
    // Rows stored before this field get it from the next save, or all at once
    // from `scripts/backfill-record-titles.ts`. `readonly`: a form never offers
    // it and a value a person sends is dropped; the hook's write stands.
    owner_name: Field.text({
      label: 'Owner Name',
      description: "The owner's name, kept in step with the user record. It is part of the forecast's title.",
      readonly: true,
      maxLength: 255,
      group: 'meta',
    }),

    // ADR-0079 record title: "Q4 2026 · Nina Reyes" (#2242, the #2194 T1-U08
    // ruling). A forecast is one row per owner × period, so the period alone
    // left two reps' Q4 rows reading the same in Recent items and in a lookup.
    // With no owner name (absent, null or empty) the title is the period label
    // alone, so an ownerless row never reads "Q4 2026 · ".
    //
    // It reads this row's own columns only (#2435, ruling D). Until then it
    // read the name one hop through `owner_id`, which the engine copies in at
    // the row's write and never again: a renamed user's forecasts kept the old
    // name, and `objectstack lint --strict` warns on that shape from 18.4.0
    // (`stored-expression-cross-record-input`). The name is now `owner_name`,
    // a copy the rename flow keeps current, so the title follows a rename.
    //
    // Stored, not a formula (#2230, objectstack#24981 ruling A): the engine
    // computes the expression on every insert and every update by id and
    // stores the result, so an import matches a lookup cell against this title
    // and sort and search read a real column. `readonly` keeps it off the
    // forms; a value a client sends never stands. Rows stored before #2230
    // are titled by `scripts/backfill-record-titles.ts`.
    display_title: Field.text({
      readonly: true,
      label: 'Display Title',
      expression: F`has(record.owner_name) && record.owner_name != null && record.owner_name != "" ? record.period_label + " · " + record.owner_name : record.period_label`,
      group: 'basic',
    }),

    // Today unless the writer names a day (#2060 item 7, C-08). Declared
    // rather than stamped by `forecast_derive_period`, which did it until this
    // change: measured on 18.0.0-next.3, the New Forecast form refused on
    // Snapshot Date and sent nothing, because the form cannot see a hook's
    // default. A runtime `defaultValue` is the one default the form reads as
    // the server's to fill ("Set automatically when saved."), and the engine
    // applies it on every insert door, before the hook, which still anchors a
    // derived `period_start` on it. `required` stays: an update may still not
    // clear the date.
    snapshot_date: Field.date({
      label: 'Snapshot Date',
      description: 'The day this snapshot was captured.',
      required: true,
      storage: { notNull: true },
      defaultValue: cel`today()`,
      group: 'meta',
    }),

    quota: Field.currency({
      label: 'Quota',
      min: 0,
      group: 'amounts',
      trackHistory: true,
    }),

    pipeline_amount: Field.currency({
      label: 'Pipeline',
      description: 'Sum of all open opportunities closing in this period (any stage).',
      min: 0,
      group: 'amounts',
    }),

    best_case_amount: Field.currency({
      label: 'Best Case',
      description: 'Open opportunities in the Best Case or Commit forecast category.',
      min: 0,
      group: 'amounts',
    }),

    commit_amount: Field.currency({
      label: 'Commit',
      description: 'Open opportunities in the Commit forecast category (owner-committed).',
      min: 0,
      group: 'amounts',
    }),

    closed_amount: Field.currency({
      label: 'Closed Won',
      description: 'Already-closed-won amount in this period.',
      min: 0,
      group: 'amounts',
    }),

    expected_amount: Field.formula({
      label: 'Expected',
      description: 'Closed Won + Commit — what the owner reasonably expects to land.',
      expression: F`coalesce(record.closed_amount, 0) + coalesce(record.commit_amount, 0)`,
      // An amount of money, so it reads with the tenant currency like the
      // stored amounts beside it (#2432 row 2: `655,000.00` beside
      // `¥295,000.00`; docs/developers/number-formats.md).
      returnType: 'currency',
      scale: 2,
      group: 'amounts',
    }),

    attainment_pct: Field.formula({
      label: 'Attainment %',
      description: 'Closed Won ÷ Quota × 100. Reads 0% until a positive quota is set.',
      expression: F`coalesce(record.quota, 0) > 0 ? (coalesce(record.closed_amount, 0) * 100.0) / record.quota : 0.0`,
      // A percentage in percentage points (docs/developers/number-formats.md,
      // ruling B on hotcrm#2910): `max: 100` with the `* 100` above, so the
      // API still reads 106 and the console `106.00%`. Progress toward the
      // quota, so it keeps the bar; `max` bounds nothing on a formula.
      returnType: 'percent',
      max: 100,
      scale: 2,
      group: 'amounts',
    }),

    coverage_ratio: Field.formula({
      label: 'Coverage Ratio',
      description: 'Pipeline ÷ (Quota − Closed Won) — whether enough pipeline remains to cover the gap. Reads 0 once the quota is already met.',
      expression: F`(coalesce(record.quota, 0) - coalesce(record.closed_amount, 0)) > 0 ? coalesce(record.pipeline_amount, 0) / (record.quota - coalesce(record.closed_amount, 0)) : 0.0`,
      scale: 2,
      group: 'amounts',
    }),

    // Who wrote the row — and, on the current quarter, whose row it is: the
    // nightly `forecast_snapshot` sweep refreshes ONLY `scheduled` rows and
    // stands down for any other (`OWNED_PERIOD_FILTER`, #1082).
    //
    // So the declared default is `manual`, ⛔ never `scheduled` (#2539). The
    // engine applies an option's `default` on every insert that names no
    // source — the New Forecast form pre-selects it, and a REST or system
    // insert stores it (measured on 18.5.0: both stored `scheduled` while it
    // was the default) — so a `scheduled` default handed every hand-entered
    // current-quarter row to the sweep, which overwrote its amounts at 03:00.
    // A writer that is not a person names its own source: the sweep writes
    // `scheduled` at both of its write sites, and every seed row does too.
    // `test/forecast-source-default.test.ts` pins it on the booted app.
    source: Field.select({
      label: 'Source',
      group: 'meta',
      options: [
        { label: 'Scheduled snapshot', value: 'scheduled' },
        { label: 'AI skill',           value: 'ai' },
        { label: 'Manual entry',       value: 'manual', default: true },
      ],
    }),

    notes: Field.text({
      label: 'Notes',
      maxLength: 1000,
      group: 'meta',
    }),

    // Fixture identity — the seed loader's `externalId`, and nothing else.
    //
    // `crm_forecast` is a PER-OWNER snapshot: its real identity is
    // (owner_id, period, period_start), and every other column is a rendering of
    // part of that. `period_label` in particular names a SET of rows once the
    // `forecast_snapshot` sweep writes one row per active owner per quarter —
    // they all read 'Q3 2026' — so upserting on that label lets a re-seed match,
    // and overwrite, a real rep's snapshot.
    //
    // ⚠️ The true composite `externalId: ['owner_id', 'period', 'period_start']`
    // is not available here: a seed cannot name a user (see the note in
    // `objectstack.composition.ts`, "A seed can't name a user"), so `owner_id`
    // is null on every seeded row, and
    // the loader's `externalIdKey` returns "" as soon as any part is empty. An
    // empty key never matches, so upsert degrades to insert-on-every-replay.
    // Dropping `owner_id` does not rescue it: a runtime row for the current
    // quarter carries exactly the same (period, period_start).
    //
    // ⚠️ `mode: 'insert'` does NOT mean "insert once" — the loader inserts
    // unconditionally on every replay boot (framework#3434). `'ignore'` is the
    // real insert-once mode, but it decides "already there?" from the same
    // `externalId`, so on a broken key it would SKIP the demo row because a real
    // rep's row already claimed 'Q3 2026'. Fixing the identity is a prerequisite
    // either way. Hence this synthetic, seeder-only key.
    //
    // ⚠️ `readonly` is the load-bearing part, not decoration: seed writes run
    // `{ isSystem: true }` and bypass readonly stripping, while readonly
    // stripping does guard user/API writes — so a genuine forecast row can never
    // acquire a `seed_key` and can never be matched by a re-seed. That is what
    // makes the fix structural rather than a naming convention. `hidden` keeps a
    // fixtures-only column out of forms and pickers.
    seed_key: Field.text({
      label: 'Seed Key',
      description: 'Demo-fixture identity. Written only by the seed loader; empty on every real snapshot.',
      maxLength: 64,
      readonly: true,
      hidden: true,
      group: 'meta',
    }),
  },

  indexes: [
    { fields: ['owner_id', 'period_start', 'period'] },
    { fields: ['snapshot_date'] },
    { fields: ['period_start'] },
  ],

  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },

  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded, so the
  // rule returns a verdict even when the merged record has no such key. See
  // AGENTS.md "Validation predicates must be TOTAL" and
  // test/object-validation-predicates.test.ts, which fails the build otherwise.
  validations: [
    {
      name: 'period_end_after_start',
      type: 'script',
      severity: 'error',
      message: 'Period End must be after Period Start.',
      // `<=`, not `<`: the rule name says "after" and a forecast period is a
      // month or a quarter, never a single instant, so `period_end ==
      // period_start` is a zero-length period rather than a valid one. Same
      // operator and wording as the `end_after_start` twins on
      // campaign/contract.
      condition: P`has(record.period_end) && record.period_end != null && has(record.period_start) && record.period_start != null && record.period_end <= record.period_start`,
    },
    // A hand-filled `period_start` must be the first day of the calendar period
    // it labels. Maintainer ruling 2026-08-11: 「接受你的全部建议」 — refuse
    // rather than accept or snap.
    //
    // The hook derives `period_end` as "start + one period" — a ROLLING window.
    // That is calendar-true for a start on a boundary and drifts for anything
    // else: `period: 'quarter'` + `period_start: 2026-08-15` derives
    // `period_end: 2026-10-31` under `period_label: 'Q3 2026'`, a window
    // labelled Q3 that reaches a month into Q4. The row is internally
    // inconsistent in a way no consumer can detect: every "this quarter"
    // equals-filter reads `period_start`, and the nightly sweep selects the
    // current row by `period_start <= today <= period_end`.
    //
    // These rules are the ONE enforcement point — deliberately not a throw in
    // `forecast.hook.ts` as well. ⚠️ A declared rule is the shape the platform
    // can act on: it refuses the write with a `ValidationError` /
    // `VALIDATION_FAILED` envelope (HTTP 400) on the record form, on the API and
    // on a seed's system write alike, where a hook throw is a bare `Error`. The
    // derivation is left alone: with the start pinned to a boundary, "start +
    // one period" IS the calendar period.
    //
    // ⚠️ WHY A REGEX AND NOT DATE ARITHMETIC: the CEL stdlib this app compiles
    // against (`CEL_STDLIB_FUNCTIONS`) has no month/day accessor — the date
    // functions are `today`/`daysBetween`/`addDays`/`addMonths`/`date` — so "the
    // 1st of its month" is not expressible as arithmetic. Both drivers this app
    // can run on hand `period_start` back as a `YYYY-MM-DD` string, and an ISO
    // *datetime* string still matches these prefix-anchored patterns. A caller
    // that writes a JS `Date` object is the one shape `string()` has no overload
    // for; the engine then rejects that write naming the rule rather than
    // admitting it, and no writer in this app does that.
    //
    // ONE START, ONE MESSAGE (#2371 row 8). The two start rules PARTITION by
    // `period`: this one judges every forecast that is not quarterly, the next
    // one judges the quarterly ones, each in full. Before, this rule judged
    // every row, so a quarter starting 2026-08-15 broke both and the form
    // showed the two sentences run together ("…Aug 2026.; A quarterly
    // forecast…" — the platform joins a write's refusals into one line), the
    // first of them advice about MONTHS on a quarterly row. An absent or null
    // `period` stays on this side, as it was judged before.
    {
      name: 'period_start_first_of_period',
      type: 'script',
      severity: 'error',
      message: 'Period Start must be the first day of the period — e.g. 2026-08-01 for Aug 2026.',
      condition: P`(!has(record.period) || record.period != "quarter") && has(record.period_start) && record.period_start != null && !matches(string(record.period_start), "^[0-9]{4}-[0-9]{2}-01")`,
    },
    {
      name: 'quarter_starts_on_quarter_boundary',
      type: 'script',
      severity: 'error',
      // The quarterly half of the partition: any start that is not the first
      // day of a quarter, a mid-month day included, since the month rule above
      // no longer judges a quarterly row. 2026-08-01 is a valid month start and
      // not a valid quarter start.
      message: "A quarterly forecast's Period Start must be on a quarter boundary — January 1, April 1, July 1 or October 1.",
      condition: P`has(record.period) && record.period == "quarter" && has(record.period_start) && record.period_start != null && !matches(string(record.period_start), "^[0-9]{4}-(01|04|07|10)-01")`,
    },
    // …and the OTHER end of the same window. The two rules above pin the START;
    // `period_end` stays reachable, because the hook derives it only when the
    // write leaves it unset and the field sits editable on the record form.
    // Without this rule, `period: 'quarter'` + `period_start: 2026-07-01` (a
    // boundary the rules above admit) + a hand-typed `period_end: 2027-05-15` is
    // ADMITTED under `period_label: 'Q3 2026'` — a ten-month window labelled as
    // one quarter, reached through the other field.
    //
    // WHY A RULE AND NOT A READ-ONLY FIELD: deriving `period_end` always and
    // locking the form breaks the demo seed —
    // `src/sales/data/forecast.seed.ts` hand-fills it on every seeded row.
    // Hand-entry stays; it is now bounded.
    //
    // ⚠️ WHY `type: 'script'` AND NOT A FIELD CONSTRAINT: a field bound judges
    // only the value being written, so a row already stored wrong keeps
    // accepting edits forever; a script validation is evaluated against the
    // MERGED record on every write and is therefore a true invariant.
    // `test/forecast-period-end-boundary.test.ts` pins both halves — a legacy
    // row is refused on its next unrelated edit, and the repair is admitted.
    //
    // WHY DATE ARITHMETIC HERE WHEN THE TWO RULES ABOVE USE A REGEX: not taste.
    // Those rules inspect ONE date's components ("is this the 1st of its
    // month?"), and the CEL stdlib has no month/day accessor. This rule compares
    // TWO dates, which `addMonths`/`addDays`/`daysBetween` express directly.
    //
    // The predicate says "one period long", and that is the same claim as "ends
    // on the calendar boundary" ONLY because the two rules above pin the start
    // to one. That coupling is deliberate: the three are one set enforcing one
    // invariant (a row's window is exactly the calendar period it is labelled
    // with), not three independent gates.
    //
    // So the rule STANDS DOWN while a start rule fires (#2060 item 7c): each
    // branch also requires the start that period opens on, in the start rules'
    // own patterns. Off a boundary, the arithmetic judges a window that is no
    // calendar period. Measured on 18.0.0-next.5 before this: a month starting
    // 2026-10-15 drew "Period End must be the last day …" on the end the hook
    // derived (2026-10-31), on a typed 2026-10-31 and on an edit that moved only
    // the start, and it passed a typed 2026-11-14. Now the refusal names Period
    // Start alone, and every row this leaves alone is still refused, by a start
    // rule. The hook keeps deriving: the boundary is known here and nowhere else.
    //
    // ⚠️ `daysBetween(a, b) != 0` rather than `a == b`: both drivers this app
    // runs on hand dates back as `YYYY-MM-DD` strings while `addDays` returns a
    // timestamp, and a string never `==` a timestamp — the rule would be
    // permanently green. `daysBetween` puts both sides through the same
    // `toDate`, so the string, an ISO datetime spelling and a JS `Date` all
    // compare alike. (The start's pattern check reads `string()`, which has no
    // `Date` overload, so a JS `Date` start is refused here as by the start
    // rules; no writer in this app sends one.)
    //
    // ⚠️ The `!= null` guards are load-bearing for a THIRD hazard beyond the two
    // AGENTS.md names: `daysBetween(null, …)` reaches `BigInt(NaN)` and THROWS,
    // which the engine reports as `predicate failed to evaluate` — a rule that
    // cannot answer, i.e. a rejected ordinary save. This predicate has no
    // ordering operator, so `object-validation-predicates.test.ts`'s
    // unguarded-comparison sweep does not cover it; the pin lives in
    // `test/forecast-period-end-boundary.test.ts` instead.
    {
      name: 'period_end_matches_calendar_period',
      type: 'script',
      severity: 'error',
      message:
        'Period End must be the last day of the period — e.g. 2026-09-30 for a quarter starting 2026-07-01, or 2026-08-31 for Aug 2026.',
      // Spelled out per period value instead of a ternary on the month count:
      // an undeclared `period` is refused BY NAME by the picklist ("Period must
      // be one of: month, quarter", measured), so this rule judges only the two
      // values it understands and leaves the rest to the schema.
      condition: P`has(record.period) && record.period != null && has(record.period_start) && record.period_start != null && has(record.period_end) && record.period_end != null && ((record.period == "month" && matches(string(record.period_start), "^[0-9]{4}-[0-9]{2}-01") && daysBetween(record.period_end, addDays(addMonths(record.period_start, 1), -1)) != 0) || (record.period == "quarter" && matches(string(record.period_start), "^[0-9]{4}-(01|04|07|10)-01") && daysBetween(record.period_end, addDays(addMonths(record.period_start, 3), -1)) != 0))`,
    },
    {
      name: 'snapshot_amounts_non_negative',
      type: 'script',
      severity: 'error',
      message: 'Snapshot amounts cannot be negative.',
      condition: P`(has(record.pipeline_amount) && record.pipeline_amount != null && record.pipeline_amount < 0) || (has(record.best_case_amount) && record.best_case_amount != null && record.best_case_amount < 0) || (has(record.commit_amount) && record.commit_amount != null && record.commit_amount < 0) || (has(record.closed_amount) && record.closed_amount != null && record.closed_amount < 0)`,
    },
  ],
});
