// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Shared structural type for the ObjectQL data API exposed on `ctx.api`
 * inside L2 hook handlers.
 *
 * The SDK types `HookContext.api` as `unknown` (it is injected by the runtime
 * and intentionally not coupled to the spec package). Each hook previously
 * hand-rolled its own narrow shape, which drifted (`filter` vs `where`, missing
 * methods, etc.). This module is the single source of truth for that shape so
 * every `*.hook.ts` can `import type { HookApi }` and stay consistent.
 *
 * Methods are the superset actually used across the CRM hooks. Cast with
 * `ctx.api as HookApi | undefined` and guard for `undefined` before use.
 *
 * ⚠️ This file is a HAND-WRITTEN description of a surface the compiler cannot
 * check for us (`HookContext.api` is `unknown`), which makes it the one place
 * in the app where a type can be confidently WRONG. It was: `update` was
 * declared `(id, doc)` for months while the runtime's second positional
 * parameter is options, so the compiler blessed a call the engine rejects on
 * every invocation — eight hook-side derived writes (rollups, the campaign
 * snapshot, account promotion) were dead in production while the suite stayed
 * green (#616). Every signature here must therefore be justified against the
 * REAL implementation, and pinned by a test that runs the shipped body against
 * a real engine rather than against a friendlier stand-in
 * (`test/hook-write-shape.test.ts`).
 */

type Doc = Record<string, unknown>;

/**
 * Query options accepted by `find` and `findOne`.
 *
 * NOT by `count` — see `HookCountQuery` below, whose legal set is smaller and
 * was measured rather than assumed. The predicate reasoning in the rest of this
 * block governs both types.
 *
 * The predicate key is `where` — and ONLY `where`. `filter` is deliberately
 * absent so a hook that reaches for it fails at COMPILE time.
 *
 * ⚠️ The RULE is unchanged; the REASON below is not the one this block used to
 * give, and the old one is still quoted around the repo, so it is named rather
 * than quietly replaced (#1229). This block used to say that `filter` "fails
 * SILENTLY" — that `findOne` dropped the key and degraded to "first row of the
 * object", and that `count` counted the WHOLE object. That described a real
 * kernel. It does not describe this one, and the two readings have OPPOSITE
 * safety consequences: believing the stale one makes an author over-estimate
 * the blast radius of every `filter` call site, in the unsafe direction.
 *
 * MEASURED per method against the object the kernel actually injects as
 * `ctx.api`. First taken on 17.2.0; RE-TAKEN on 17.3.0 during #1528; RE-TAKEN
 * AGAIN on 17.4.0 during #1883, by handing each key to a real
 * engine — the legal key sets and the `filter` fold came back UNCHANGED at
 * every taking. Not re-taken on 17.5.0. Every line is
 * pinned by an assertion in `test/hook-query-predicate.test.ts`, against a
 * real engine rather than the test harness, so that file is what re-measures
 * it on each new pin:
 *
 *   - `find`    — `filter` is ALIASED to `where`; the predicate is applied.
 *   - `findOne` — `filter` is ALIASED to `where`; the predicate is applied.
 *   - `count`   — `filter` is ALIASED to `where`; the predicate is applied.
 *   - `update` / `delete` — the same fold on the options bag.
 *
 * Nothing is silently dropped on this version: the engine REJECTS any option it
 * does not recognise, so `filters` (plural) and every misspelling throw, and
 * `findOne` with no predicate at all throws rather than returning an arbitrary
 * row. A bad predicate key can no longer produce an unscoped read here.
 *
 * So the reason for `where`-only is ONE IDIOM, not silent data loss — and it is
 * still a real reason, because MIXING the spellings is what breaks. A query
 * assembled in two places that ends up carrying both keys with different values
 * throws `Conflicting options … 'where', 'filter' are spellings of the same
 * parameter (canonical 'where')`, and an empty `where: {}` counts as a
 * different value, so a base predicate plus a `filter:` override is a runtime
 * throw rather than a merge. One spelling in this repo makes that unreachable.
 */
export interface HookQuery {
  where?: Doc;
  fields?: string[];
  top?: number;
}

/**
 * Query options accepted by `count`.
 *
 * Deliberately narrow, in the same sense as `HookUpdateOptions` below — except
 * that this one is not a policy choice about what a hook SHOULD reach for. It
 * is the engine's own legal set, and `count`'s really is just the predicate.
 *
 * This type exists because the alternative was measured wrong. All three read
 * methods were declared `HookQuery`, so the compiler blessed
 * `count({ where, fields })` and `count({ where, top })` — and the engine
 * throws on both, on every call. That is this file being WIDER than the surface
 * it describes, which is the failure it exists to prevent and the one it is
 * worst at noticing: nothing here is machine-checked, so a declaration is only
 * as true as the last person to measure it (#1528, the same class as #616).
 * Reaching for a projection or a row cap on a call that returns a NUMBER is a
 * compile error again.
 *
 * MEASURED against `@objectstack` 17.3.0, and RE-MEASURED word for word on
 * 17.4.0 (#1883; not on 17.5.0), on the object the kernel injects as
 * `ctx.api`, by handing each key to the engine and
 * reading its unknown-option guard — which prints the legal set verbatim, and
 * is the cheapest authoritative reading of it:
 *
 *   count('crm_account') does not recognise option 'top'. The engine executes
 *   none of it, so the call would succeed with the option silently ignored
 *   (#4371). Legal keys for count: context, where.
 *
 * `fields` produces the same message, word for word; the two were measured
 * separately rather than one inferred from the other. `find` / `findOne` accept
 * both — their legal set is `bypassTenantAudit, context, expand, fields, limit,
 * offset, orderBy, preserveAudit, search, searchFields, tenantId, tenantIds,
 * timezone, transaction, where`, and `top` reaches them as a declared alias of
 * `limit`, the same fold that makes `filter` an alias of `where` above. So the
 * asymmetry is real and belongs in the types, not in a comment asking the
 * reader to remember it.
 *
 * `context` is legal on the engine and omitted here on purpose, exactly as
 * `HookUpdateOptions` omits `multi`: a hook has no business rebuilding the
 * scope the kernel already handed it. Excess-property checking rejects it at
 * the call site.
 */
export interface HookCountQuery {
  where?: Doc;
}

/**
 * The document handed to `update` — the target `id` travels INSIDE it.
 *
 * `ctx.api.object(x)` is a repository facade, not an id-addressed CRUD client:
 * both surfaces the runtime can inject (`ObjectRepository` from
 * `@objectstack/objectql`, and `buildEngineRepoFacade` from
 * `@objectstack/runtime` for a sandboxed body) forward straight to
 * `engine.update(object, data, options)`, and the engine resolves the row from
 * `data.id` (falling back to `options.where.id`). There is no `(id, doc)`
 * overload anywhere on that path.
 *
 * Requiring `id` here is what makes the old `update(id, doc)` spelling a
 * COMPILE error rather than a runtime one: an id string is not a document.
 */
export type HookUpdateDoc = Doc & { id: string };

/**
 * Options accepted by `update`.
 *
 * Deliberately narrow. The engine's legal set is larger (`multi`, `upsert`,
 * `returning`, `transaction`, `timezone`, …) but every extra key is a way for a
 * hook to do something a hook should not — `multi` in particular turns a
 * single-row derived write into a bulk one. Anything a hook legitimately needs
 * is added here on purpose; excess-property checking rejects the rest at the
 * call site, which is how the `amount`-as-an-option throw this type used to
 * produce (#616) stays impossible.
 *
 * `where` is REQUIRED and duplicates `doc.id` on purpose: the row scope a write
 * runs under is the thing worth being explicit about, and it is the shape the
 * rest of the app already uses (`src/sales/actions/contact.actions.ts`, pinned in
 * `test/script-bodies.test.ts`). One idiom, not two.
 */
export interface HookUpdateOptions {
  where: Doc;
}

/**
 * Options of the one PREDICATE update a hook may make: a compare-and-set.
 *
 * A deliberate deviation from {@link HookUpdateOptions} (AGENTS.md Metadata
 * semantics rule 11, written down here and at the caller). `multi` is kept off
 * that type because it turns a single-row derived write into a bulk one; this
 * type keeps that door shut for every other call and opens it for exactly one
 * shape: a write whose `where` names the row's `id` AND the value the hook
 * read, so it lands only while the row still holds that value. A by-id update
 * cannot do that: the engine resolves the row from `doc.id` and does not test
 * the rest of `where` (the reason `parked/project-delivery/src/psa/actions/billing.actions.ts` stamps
 * through the predicate path too).
 *
 * Measured on 19.0.0-next.3 and held on 19.0.0-next.5, through the sandbox facade a lowered
 * hook body gets (`test/psa-prepare-billing-order-step.test.ts`): the
 * predicate update answers the NUMBER of rows it wrote (the SQL driver's
 * `updateMany` count), 1 when the compare held and 0 when another writer moved
 * the row first. The doc carries no `id`: on the predicate path the engine
 * drops it with a warning.
 *
 * The roster of callers, each a compare-and-set on one row (a new caller is
 * added here with its reason):
 *
 *   - `billing_step_derive_remainder` (`src/o2c/objects/billing_milestone.hook.ts`,
 *     hotcrm#2939, replacing hotcrm#2934's give-back): the order's generated
 *     plan step set to the order's total less its other steps after a billing
 *     step is deleted, against a billing run deriving it at the same time.
 *
 * No guard in `test/` reads hook write options, so this comment and the one at
 * the caller are the record; there is no roster file to add the deviation to.
 */
export interface HookCompareAndSetOptions {
  where: Doc & { id: string };
  multi: true;
}

/** Options accepted by `delete` — again a predicate, never a bare id. */
export interface HookDeleteOptions {
  where: Doc;
}

/**
 * The write surface. Only the methods that exist on BOTH injected shapes are
 * declared: `ObjectRepository` has `updateById`/`deleteById`/`aggregate` that
 * the sandbox facade does not, and NEITHER has `updateMany` (this type used to
 * declare it — a method call that would have thrown `is not a function`).
 * Declaring only the intersection means a hook cannot compile against a method
 * that may not be there at runtime.
 */
export interface HookObjectApi {
  count: (q: HookCountQuery) => Promise<number>;
  find: (q: HookQuery) => Promise<Array<Doc>>;
  findOne: (q: HookQuery) => Promise<Doc | null>;
  insert: (doc: Doc) => Promise<unknown>;
  update: {
    (doc: HookUpdateDoc, options: HookUpdateOptions): Promise<unknown>;
    /** The compare-and-set; answers the number of rows written. See {@link HookCompareAndSetOptions}. */
    (doc: Doc, options: HookCompareAndSetOptions): Promise<number>;
  };
  delete: (options: HookDeleteOptions) => Promise<unknown>;
}

export interface HookApi {
  object: (name: string) => HookObjectApi;
}

/**
 * `ctx.text(key, params)` — a sentence the hook writes into a record for
 * people to read, in the ORGANIZATION's language (objectstack 18.6.0,
 * objectstack#34374). The hook declares it under its own `texts` (`message`
 * is the English source and the fallback, `params` the names its `{{ }}`
 * holes fill from); the translation is `hooks.<hook>.texts.<key>.message` in
 * the locale pack of the package that registers the hook. The language is the
 * organization's Localization setting when somebody set it, else the app's
 * `i18n.defaultLocale` — never the language of the person whose save fired
 * the hook (`ctx.session.locale`, the wrong key for a stored value; see
 * `_person-name.ts`). A missing translation answers the declared sentence.
 *
 * The one exception is a sentence the hook only SHOWS (`ctx.notice`) and
 * stores nowhere: its entry declares `locale: 'caller'` (objectstack 19.1.0,
 * objectstack#47157), and it is worded in the saving person's language, else
 * the organization's (#3225).
 *
 * Declared here for the same reason as {@link HookApi}: the 18.6.0
 * `HookContext` type does not carry `text`, though the runtime injects it on
 * both a sandboxed body and an in-process handler. A hook that writes text
 * types its handler's context `HookContext & HookTextContext`, so the call
 * stays spelled `ctx.text('key', …)` — the literal the platform's save-time
 * check reads to refuse a key `texts` does not declare.
 */
export interface HookTextContext {
  text: (key: string, params?: Record<string, string>) => Promise<string>;
}

/**
 * `ctx.log` — the hook body's log surface (the `log` capability, which
 * `os build` grants a lowered handler that calls it). It writes to the host's
 * logger, prefixed with the hook's name, never to `console`. Declared here for
 * the same reason as {@link HookTextContext}: the pinned `HookContext` type
 * does not carry it, though the runtime installs it in the sandbox. A hook
 * that logs types its handler's context `HookContext & HookLogContext`.
 */
export interface HookLogContext {
  log?: {
    warn: (message: string, data?: Record<string, unknown>) => void;
    info: (message: string, data?: Record<string, unknown>) => void;
  };
}
