// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { ObjectQL } from '@objectstack/objectql';
import { SqliteWasmDriver } from '@objectstack/driver-sqlite-wasm';
import { AutomationEngine, installBuiltinNodes } from '@objectstack/service-automation';
import { RecordChangeTrigger } from '@objectstack/trigger-record-change';
import stack from './helpers/composed-stack';
import { PSA_ON } from './helpers/psa-composition';
import { LARGE_DEAL_AMOUNT } from '../src/sales/objects/_thresholds';

/**
 * The organization every write here carries: since 18.1.0 the driver creates
 * the tenant column `NOT NULL`, so a write that names none is refused at the
 * database (objectstack#24940).
 */
const ORG = 'org_1';

/**
 * ═══ HOUSE RULE: record-change flow conditions must be TOTAL ═══════════════
 *
 * **Every `record.x` / `previous.x` read in a record-change flow's condition
 * carries a `has(...)` guard**, and every ordering comparison additionally
 * carries `!= null`. A condition must return a verdict for every record shape
 * the trigger can hand it — never abort. This file enforces it; you do not
 * have to remember it.
 *
 * This is the SAME house rule `test/object-validation-predicates.test.ts`
 * states for object `validations[]`, applied to a **different surface with a
 * different mechanism**. It was not inherited — #633 required all three
 * questions be measured against this path specifically, because the repo's
 * three CEL surfaces do not behave alike:
 *
 *   | surface                  | mechanism                     | absent key ⇒        |
 *   | ------------------------ | ----------------------------- | ------------------- |
 *   | object `validations[]`   | interpreted, per record       | rule SKIPPED (WARN) |
 *   | `sharing` rule condition | COMPILED to a pushdown filter | never interpreted   |
 *   | flow condition (here)    | interpreted, per run          | RUN FAILS (ERROR)   |
 *
 * The sharing row is why `has()` must NOT be added to `src/sharing/`:
 * `compileCelToFilter` rejects the whole function-call class, so a guarded
 * sharing rule becomes untranslatable and `plugin-sharing` silently stops
 * seeding it (#621 / PR #637; pinned in `test/sharing-seeding.test.ts` by
 * `sharing conditions cannot use has()`). That conclusion stops at the sharing
 * boundary. Flow conditions never reach a compiler — measured: the only
 * `compileCelToFilter` consumers in the installed platform are
 * `@objectstack/formula` (which defines it), `plugin-sharing` and
 * `plugin-security`. Neither `service-automation` nor `trigger-record-change`
 * calls it.
 *
 * ### The three questions #633 asked, and what was measured (17.0.0-rc.1)
 *
 * **1. What record shape does a record-change trigger hand the condition?**
 * Not a re-read, and not `{...previous, ...data}`. `RecordChangeTrigger`
 * builds `record` as `{ ...input.data, ...ctx.result }` — the mutation payload
 * with the **driver's post-write row** overlaid. A re-read is merged UNDER it
 * only when the object declares a `formula` field (read-time computed-field
 * hydration), and it can only add keys, never fill them. `previous` is
 * `ctx.previous`, the driver's PRIOR row — sparse in exactly the same way, and
 * `null` on insert and on bulk `updateMany` (ObjectQL reads no prior row
 * there). So on a driver that stores only the columns a row was written with,
 * the condition sees a record with keys genuinely MISSING:
 *
 *   | driver                            | absent column comes back as |
 *   | --------------------------------- | --------------------------- |
 *   | `@objectstack/driver-sql`         | key present, `null`         |
 *   | `@objectstack/driver-sqlite-wasm` | key present, `null`         |
 *   | `@objectstack/driver-memory`      | **key absent**              |
 *   | `@objectstack/driver-mongodb`     | **key absent**              |
 *
 * A field is absent whenever it is neither `required` nor defaulted and the
 * writer did not supply it. `crm_contact.owner_id` is the standing example:
 * nothing in the SCHEMA fills it — the acting user is stamped onto it by the
 * security middleware at insert time (#548), which a system write short-circuits
 * and this harness does not install at all. Either way the row reaches the
 * driver with no such column.
 *
 * **2. Interpreted or compiled?** Interpreted, every run.
 * `AutomationEngine.evaluateCondition` hands the source to `ExpressionEngine`
 * as strict CEL. Same evaluator family as validation predicates, so the same
 * abort table holds — `record.f != null` aborts on an absent key exactly like
 * `record.f == "v"` does, and only `has()` is total.
 *
 * **3. What happens on abort?** `evaluateCondition` THROWS. The throw is
 * caught by `AutomationEngine.execute`, which records the run as
 * `status: 'failed'` and returns `{ success: false, error }`; the automation
 * service then logs `Trigger-fired run of flow '<name>' failed: …` at ERROR.
 * The triggering WRITE still succeeds. So this is not the silent skip the
 * validation path performs — it is loud. It is still "declared ≠ enforced":
 * the automation does not happen, and nothing in the UI says so.
 *
 * ### Why nobody noticed: CEL `&&` absorbs errors
 *
 * Measured: `error && false` is `false`, while `error && true` aborts. So an
 * unguarded condition answers correctly for every record that fails some
 * OTHER conjunct — and aborts precisely on the records the flow was written to
 * act on. `case_escalation` skipped ordinary cases perfectly well for months
 * and blew up only on a critical one.
 *
 * ### The three defects this measured (all reproduced end-to-end below)
 *
 *   - `case_escalation_on_create` (since hotcrm#2842 the insert run of
 *     `case_escalation`) — a case BORN critical is stored with no
 *     `escalated_date` column; `record.escalated_date == null` aborted with
 *     `No such key: escalated_date`. The flow never ran on its own core
 *     population (a phone-in P1 is the common path, per its own file comment).
 *   - `contact_welcome` — nothing in the schema fills `owner_id`; the
 *     middleware stamp that does is skipped on a write with no user (seed data,
 *     integrations, any system context), so the row stores no `owner_id`
 *     column and `record.owner_id != null` aborted with
 *     `No such key: owner_id`. (Before #548 the same hole existed one step
 *     earlier, on an app-authored `owner` whose `os.user.id` default could not
 *     evaluate — same absent key, same abort.)
 *   - `lead_assignment` — `rating` is neither required nor defaulted;
 *     `record.rating >= 4` on edge `e2` aborted with `No such key: rating`, so
 *     an unrated lead got no SLA stamp and no alert.
 *
 * The other five conditions measured total as authored — but only because
 * `crm_task` / `crm_opportunity` / `crm_case` happen to mark those fields
 * `required` or give them defaults. That is a property of a neighbouring
 * schema, not of the predicate, and it is one `required: false` away from
 * changing. They carry guards too, and this file keeps them honest.
 */

type AnyRec = Record<string, any>;

const flows: AnyRec[] = (stack as any).flows ?? [];
const objects: AnyRec[] = (stack as any).objects ?? [];

/** `P` compiles to `{ dialect: 'cel', source }`; older conditions may be raw strings. */
function celSource(condition: unknown): string {
  if (typeof condition === 'string') return condition;
  if (condition && typeof condition === 'object') return String((condition as AnyRec).source ?? '');
  return '';
}

interface FlowCondition {
  /** `<flow>.<where>` — stable enough to name in a failure message. */
  id: string;
  flow: string;
  source: string;
}

/**
 * Every authored condition in a `record_change` flow that reads the TRIGGER
 * record — start conditions, node conditions, `decision` condition lists and
 * edge conditions alike. All four go through the same
 * `AutomationEngine.evaluateCondition`, and one of the three measured defects
 * (`lead_assignment`) lives on an EDGE, not on a start node: scoping this
 * sweep to start nodes would have left it uncovered.
 *
 * Conditions over flow-local variables (`vars.x`, `oppRecord.x` — the output
 * of a `get_record` node) are deliberately NOT included. They are a different
 * shape with a different failure mode and are owned by
 * `test/flow-variable-conditions.test.ts`, which measured them separately
 * (#643) and found TWO classes with opposite remedies: a field read off a
 * `get_record` output wants `has()` guards like these, while an unbindable
 * VARIABLE wants binding in the flow graph and must NOT be guarded. Do not
 * carry either conclusion across — that file's guards are additionally
 * `vars.`-scoped, because measured, the bare `has(oppRecord.f)` spelling still
 * aborts with `Unknown variable: oppRecord` on an unbound variable while
 * `has(vars.oppRecord)` answers `false`.
 */
const flowConditions: FlowCondition[] = flows
  .filter((f) => f.type === 'record_change')
  .flatMap((f) => {
    const out: FlowCondition[] = [];
    const add = (where: string, condition: unknown) => {
      const source = celSource(condition);
      if (source) out.push({ id: `${f.name}.${where}`, flow: f.name as string, source });
    };
    for (const n of (f.nodes ?? []) as AnyRec[]) {
      add(`node:${n.id}`, n.config?.condition);
      for (const c of (n.config?.conditions ?? []) as AnyRec[]) {
        add(`node:${n.id}[${c?.label}]`, c?.expression);
      }
    }
    for (const e of (f.edges ?? []) as AnyRec[]) add(`edge:${e.id}`, e.condition);
    return out;
  })
  .filter((c) => /\b(record|previous)\./.test(c.source));

/** Fields the condition reads off `scope` without a `has(...)` guard on that read. */
function unguarded(source: string, scope: 'record' | 'previous'): string[] {
  const read = new RegExp(String.raw`\b${scope}\.(\w+)`, 'g');
  const referenced = [...new Set([...source.matchAll(read)].map((m) => m[1]))];
  return referenced.filter(
    (field) => !new RegExp(String.raw`has\(${scope}\.${field}\)`).test(source),
  );
}

/**
 * Operands of an ORDERING comparison (`<`, `<=`, `>`, `>=`).
 *
 * `has()` is not sufficient here: an explicit `null` PASSES `has()` and the
 * comparison then aborts with `no such overload: dyn<null> > int`. Ordering
 * operands need `has(...)` for the absent key and `!= null` for the null
 * value — the second hazard `object-validation-predicates.test.ts` documents.
 */
const OPERAND = String.raw`record\.\w+|previous\.\w+|\w+\([^()]*\)|-?[\d.]+|"[^"]*"`;
const RELATIONAL = new RegExp(String.raw`(${OPERAND})\s*(<=|>=|<|>)\s*(${OPERAND})`, 'g');

function orderedOperands(source: string): string[] {
  const fields = new Set<string>();
  for (const [, lhs, , rhs] of source.matchAll(RELATIONAL)) {
    for (const operand of [lhs, rhs]) {
      if (/^(record|previous)\.\w+$/.test(operand)) fields.add(operand);
    }
  }
  return [...fields];
}

describe('record-change flow conditions guard every field they read', () => {
  it('finds conditions to check at all', () => {
    // Guard the guard: a typo in the extraction above would make every sweep
    // below pass over an empty list.
    expect(flowConditions.length).toBeGreaterThanOrEqual(9);
    expect(flowConditions.some((c) => c.id.endsWith('.node:start'))).toBe(true);
    expect(flowConditions.some((c) => c.id.includes('.edge:'))).toBe(true);
    expect(flowConditions.some((c) => /\bprevious\./.test(c.source))).toBe(true);
  });

  it('reads no record field without has(...)', () => {
    const offenders = flowConditions
      .map((c) => ({ id: c.id, unguarded: unguarded(c.source, 'record') }))
      .filter((c) => c.unguarded.length > 0);

    expect(
      offenders,
      'These flow conditions read a trigger-record field with no has(…) guard. On a ' +
        'record whose post-write shape omits the key — driver-memory and driver-mongodb ' +
        'store only the columns a row was written with — strict CEL aborts, the ' +
        'automation engine records the run as FAILED and the flow does not run. Use ' +
        '`has(record.f) && record.f <op> …` for "f holds a value" and ' +
        '`(!has(record.f) || …)` for "f is absent or …".',
    ).toEqual([]);
  });

  it('reads no previous field without has(...)', () => {
    // `previous` is the driver's PRIOR row — sparse the same way `record` is,
    // and null on insert and on bulk `updateMany`. A bare `previous == null`
    // term does not cover a prior row that simply lacks the key (measured).
    const offenders = flowConditions
      .map((c) => ({ id: c.id, unguarded: unguarded(c.source, 'previous') }))
      .filter((c) => c.unguarded.length > 0);

    expect(offenders).toEqual([]);
  });

  it('null-guards every operand of every ordering comparison', () => {
    const offenders = flowConditions
      .map((c) => ({
        id: c.id,
        // Either polarity counts. `has(f) && f != null && f > 3` is the
        // "f holds a value" shape; `!has(f) || f == null || f < 3` is its
        // complement, used where two branches must PARTITION (lead_assignment).
        // Both are total; demanding only `!=` would reject the correct one.
        unguarded: orderedOperands(c.source).filter(
          (operand) => !new RegExp(String.raw`${operand.replace('.', String.raw`\.`)}\s*[!=]=\s*null`).test(c.source),
        ),
      }))
      .filter((c) => c.unguarded.length > 0);

    expect(
      offenders,
      'An ordering comparison needs `!= null` as well as `has(…)`: an explicit null ' +
        'passes has() and then aborts with `no such overload: dyn<null> > int`.',
    ).toEqual([]);
  });
});

/**
 * The same property, measured on the real engine instead of grepped.
 *
 * The sweeps above are regexes over source text and can be satisfied by a
 * guard sitting in the wrong place. This hands every condition to the real
 * `AutomationEngine.evaluateCondition` — the exact method
 * `AutomationEngine.execute` calls for a start condition and
 * `traverseNext` calls for an edge — across the shapes a sparse driver
 * produces, and fails on any throw.
 *
 * A `false` here is a PASS: the condition reached a verdict. Only an abort is
 * the defect.
 */
describe('flow conditions are TOTAL on the real engine', () => {
  const silent: any = { info() {}, warn() {}, error() {}, debug() {}, trace() {} };
  silent.child = () => silent;
  const engine = new AutomationEngine(silent);

  /** Evaluate exactly as the engine does; return the abort message, or null. */
  function abortOf(source: string, vars: AnyRec): string | null {
    try {
      (engine as unknown as {
        evaluateCondition(e: unknown, v: Map<string, unknown>): boolean;
      }).evaluateCondition({ dialect: 'cel', source }, new Map(Object.entries(vars)));
      return null;
    } catch (err) {
      return String((err as Error).message).split('\n')[0];
    }
  }

  /** Every field name the condition reads off `scope`. */
  const readsOf = (source: string, scope: 'record' | 'previous') => [
    ...new Set([...source.matchAll(new RegExp(String.raw`\b${scope}\.(\w+)`, 'g'))].map((m) => m[1])),
  ];

  /**
   * Plausible values for one field, taken from the condition's OWN literals.
   *
   * Filling a field with an arbitrary value does not test totality, it tests
   * type agreement: `record.amount = "x"` makes `record.amount > 100000` abort
   * with `no such overload: dyn<string> > int`, which is a mis-typed record,
   * not a missing key, and no driver produces it. Drawing the values from the
   * literals the predicate already compares against keeps every probe
   * type-correct while still covering both sides of each comparison — which
   * matters because CEL's `&&` ABSORBS an error beside a false operand, so a
   * probe that leaves some other clause false would hide the abort.
   */
  function candidatesFor(source: string, scope: string, field: string): unknown[] {
    const LITERAL = String.raw`"[^"]*"|-?\d+(?:\.\d+)?|true|false|null`;
    const ref = String.raw`\b${scope}\.${field}\b`;
    const OPS = String.raw`==|!=|>=|<=|>|<`;
    const found = [
      ...source.matchAll(new RegExp(String.raw`${ref}\s*(?:${OPS})\s*(${LITERAL})`, 'g')),
      ...source.matchAll(new RegExp(String.raw`(${LITERAL})\s*(?:${OPS})\s*${ref}`, 'g')),
    ].map((m) => m[1]);

    const values = new Set<unknown>([null]);
    let sawString = false;
    for (const raw of found) {
      if (raw === 'null') continue;
      if (raw === 'true' || raw === 'false') { values.add(raw === 'true'); values.add(raw !== 'true'); continue; }
      if (raw.startsWith('"')) { values.add(raw.slice(1, -1)); sawString = true; continue; }
      const n = Number(raw);
      // Straddle the threshold so both sides of an ordering test are probed.
      values.add(n); values.add(n - 1); values.add(n + 1);
    }
    // A value matching no string literal, so `!=` chains are probed true too.
    if (sawString) values.add('__neither__');
    return [...values];
  }

  /** Cartesian product of per-field candidates, capped so the sweep stays cheap. */
  function shapesFor(source: string, scope: 'record' | 'previous', omit?: string): Record<string, unknown>[] {
    let out: Record<string, unknown>[] = [{}];
    for (const field of readsOf(source, scope)) {
      if (field === omit) continue;
      const next: Record<string, unknown>[] = [];
      for (const base of out) {
        for (const value of candidatesFor(source, scope, field)) next.push({ ...base, [field]: value });
      }
      out = next.slice(0, 400);
    }
    return out;
  }

  it.each(flowConditions.map((c) => [c.id, c] as const))(
    '%s answers on a record with no keys at all',
    (_id, c) => {
      expect(abortOf(c.source, { record: {}, previous: {} })).toBeNull();
    },
  );

  it.each(flowConditions.map((c) => [c.id, c] as const))(
    '%s answers when previous is null (insert, or a bulk updateMany)',
    (_id, c) => {
      const record = Object.fromEntries(readsOf(c.source, 'record').map((f) => [f, null]));
      expect(abortOf(c.source, { record, previous: null })).toBeNull();
    },
  );

  it.each(flowConditions.map((c) => [c.id, c] as const))(
    '%s answers when every field is present but null',
    (_id, c) => {
      const record = Object.fromEntries(readsOf(c.source, 'record').map((f) => [f, null]));
      const previous = Object.fromEntries(readsOf(c.source, 'previous').map((f) => [f, null]));
      expect(abortOf(c.source, { record, previous })).toBeNull();
    },
  );

  it.each(flowConditions.map((c) => [c.id, c] as const))(
    '%s answers when any single referenced key is the one that is missing',
    (_id, c) => {
      // The shape a real write produces: most columns came back, one did not.
      // Sweeping one at a time catches a guard that only appears to work
      // because a neighbouring clause short-circuits first — and CEL's `&&`
      // ABSORBS errors next to a false operand, so a whole-shape test alone
      // would miss it.
      const bad: string[] = [];
      const probe = (scope: 'record' | 'previous', missing: string) => {
        for (const record of shapesFor(c.source, 'record', scope === 'record' ? missing : undefined)) {
          for (const previous of shapesFor(c.source, 'previous', scope === 'previous' ? missing : undefined)) {
            const abort = abortOf(c.source, { record, previous });
            if (abort) {
              bad.push(
                `${scope}.${missing} absent (record=${JSON.stringify(record)} ` +
                `previous=${JSON.stringify(previous)}): ${abort}`,
              );
              return; // one witness per missing key is enough to fail on
            }
          }
        }
      };

      for (const missing of readsOf(c.source, 'record')) probe('record', missing);
      for (const missing of readsOf(c.source, 'previous')) probe('previous', missing);

      expect(bad, `${c.id} aborted when a single key was absent:\n  ${bad.join('\n  ')}`).toEqual([]);
    },
  );

  /**
   * The counterpart to `sharing conditions cannot use has()` in
   * `test/sharing-seeding.test.ts`. That test pins that `has()` is REJECTED on
   * the sharing surface; this one pins that it is ACCEPTED and correct here.
   * Together they stop either conclusion being carried across the boundary —
   * which is the mistake #633 was opened to prevent.
   */
  it('has() evaluates in the flow engine, unlike on the sharing surface', () => {
    const has = (vars: AnyRec) => abortOf('has(record.f)', vars);
    expect(has({ record: { f: 'v' } })).toBeNull();
    expect(has({ record: { f: null } })).toBeNull();
    expect(has({ record: {} })).toBeNull();

    const ev = (source: string, vars: AnyRec) =>
      (engine as unknown as {
        evaluateCondition(e: unknown, v: Map<string, unknown>): boolean;
      }).evaluateCondition({ dialect: 'cel', source }, new Map(Object.entries(vars)));

    expect(ev('has(record.f)', { record: { f: 'v' } })).toBe(true);
    expect(ev('has(record.f)', { record: { f: null } })).toBe(true);
    expect(ev('has(record.f)', { record: {} })).toBe(false);
    // …and on a `previous` that is null outright, rather than throwing.
    expect(ev('has(previous.f)', { previous: null })).toBe(false);
  });

  it('is the reason the guards are needed: the unguarded forms abort', () => {
    // The abort table, re-measured on THIS evaluator rather than inherited
    // from the validation path. If a platform upgrade makes strict CEL
    // tolerant of absent keys, this test fails and the guards can be revisited
    // — that is the intended signal, not a nuisance.
    expect(abortOf('record.f != null', { record: {} })).toMatch(/No such key: f/);
    expect(abortOf('record.f == "v"', { record: {} })).toMatch(/No such key: f/);
    expect(abortOf('record.f > 3', { record: {} })).toMatch(/No such key: f/);
    // `has()` passes an explicit null; the ordering comparison then aborts.
    expect(abortOf('has(record.f) && record.f > 3', { record: { f: null } }))
      .toMatch(/no such overload/);
    expect(abortOf('has(record.f) && record.f != null && record.f > 3', { record: { f: null } }))
      .toBeNull();
    // A bare `previous == null` term does not cover a SPARSE previous row.
    expect(abortOf('previous == null || previous.f != "x"', { previous: {} }))
      .toMatch(/No such key: f/);
  });

  it('CEL && absorbs errors beside a false operand — why this went unnoticed', () => {
    // This is the mechanism that let unguarded conditions look correct: they
    // answer fine for every record that fails some other conjunct, and abort
    // only on the records the flow was written to act on.
    expect(abortOf('record.missing == 1 && record.b == "no"', { record: { b: 'x' } })).toBeNull();
    expect(abortOf('record.missing == 1 && record.b == "x"', { record: { b: 'x' } }))
      .toMatch(/No such key: missing/);
  });
});

/**
 * End-to-end, on a real engine over a real SQLite database.
 *
 * Everything above evaluates conditions in isolation. This boots a real
 * ObjectQL, a real `AutomationEngine`, and the real `RecordChangeTrigger` that
 * wires them together, then performs the ordinary writes that reproduced each
 * of the three defects. They were reproduced on `driver-memory`, whose
 * post-write row omitted every unwritten column; before the guards landed
 * every one of these logged
 * `Trigger-fired run of flow '…' failed: condition failed to evaluate as CEL`
 * and the automation silently did not happen.
 *
 * Since the maintainer's ruling on #2092 every test runs on SQL. Measured on
 * 18.0.0-next.0 for #2092, with `case_escalation_on_create`'s start condition
 * put back to its unguarded form: a born-critical case written through the
 * trigger no longer hands the condition an absent key on EITHER driver (the
 * run evaluates, no abort), while the same condition handed a record without
 * `escalated_date` directly still aborts with `No such key`. That matches the
 * 18.0.0-next.0 upgrade's own note (#2091): the trigger's `record` is
 * materialised over every declared field. So these writes are not expected to
 * reach the absent-key shape; what they pin is that each flow runs end to end
 * without a condition abort on the driver a deployed install uses. The
 * absent-key shape (a sparse datasource such as `driver-mongodb`) is held by
 * the `answers on a record with no keys at all` and `any single referenced key
 * is the one that is missing` sweeps above.
 */
describe('conditions answer end-to-end on the real engine', () => {
  const objMap = Object.fromEntries(objects.map((o) => [o.name as string, o]));

  interface Booted {
    ql: AnyRec;
    /** Every trigger-fired run, in order. */
    runs: { flow: string; success: boolean; error?: string }[];
    close(): Promise<void>;
  }

  async function boot(flowNames: string[]): Promise<Booted> {
    const silent: any = { info() {}, warn() {}, error() {}, debug() {}, trace() {} };
    silent.child = () => silent;

    const ql: AnyRec = (await ObjectQL.create({
      datasources: { default: new SqliteWasmDriver({ filename: ':memory:' }) },
      objects: objMap as never,
      // `logger` is honoured at runtime but is not on the published options
      // type. Without it this suite prints every engine INFO line plus the
      // downstream `notify` / `runAs` errors these flows legitimately hit in a
      // user-less harness, which reads as a broken build when it is not.
      ...({ logger: silent } as object),
    })) as never;
    await ql.syncSchemas();

    const engine = new AutomationEngine(silent);
    installBuiltinNodes(engine, {
      logger: silent,
      getService: (n: string) =>
        n === 'data' || n === 'objectql'
          ? ql
          : n === 'messaging' || n === 'notification' || n === 'email'
            ? { async emit() { return { notificationId: 'n', delivered: 1, failed: 0 }; } }
            : undefined,
    } as never);

    const runs: { flow: string; success: boolean; error?: string }[] = [];
    const original = engine.execute.bind(engine);
    (engine as unknown as AnyRec).execute = async (name: string, ctx: AnyRec) => {
      const result: AnyRec = await original(name, ctx as never);
      runs.push({ flow: name, success: result?.success !== false, error: result?.error });
      return result;
    };

    for (const name of flowNames) {
      const flow = flows.find((f) => f.name === name);
      expect(flow, `flow ${name} is not registered on the stack`).toBeDefined();
      engine.registerFlow(name, flow as never);
    }
    engine.registerTrigger(new RecordChangeTrigger(ql as never, silent) as never);

    return { ql, runs, close: () => ql.close() };
  }

  /**
   * Runs whose CONDITION could not be evaluated.
   *
   * Deliberately narrower than "runs that failed": these flows also fail
   * downstream in this harness for unrelated reasons (a `notify` node whose
   * `{record.owner_id}` recipient is empty because nothing stamped an owner
   * onto a user-less write, a `runAs: 'user'` refusal because a system write
   * carries none).
   * Those are real, separate concerns and are not what this file asserts.
   */
  const conditionAborts = (b: Booted) =>
    b.runs
      .filter((r) => /failed to evaluate as CEL|No such key|no such overload/.test(r.error ?? ''))
      .map((r) => `${r.flow}: ${String(r.error).split('\n')[0]}`);

  it('case_escalation: a case BORN critical still evaluates, on the insert run', async () => {
    const b = await boot(['case_escalation']);
    try {
      const api = b.ql.createContext({ isSystem: true, tenantId: ORG });
      await api.object('crm_case').insert({
        subject: 'Prod outage', description: 'Everything is down',
        priority: 'critical', status: 'new',
      });
      expect(b.runs.map((r) => r.flow)).toContain('case_escalation');
      expect(conditionAborts(b)).toEqual([]);
    } finally {
      await b.close();
    }
  }, 60_000);

  it('contact_welcome: a contact written with no resolvable owner still evaluates', async () => {
    const b = await boot(['contact_welcome']);
    try {
      const api = b.ql.createContext({ isSystem: true, tenantId: ORG });
      const account = await api.object('crm_account').insert({ name: 'Acme Corp' });
      await api.object('crm_contact').insert({
        first_name: 'Ada', last_name: 'Lovelace',
        email: 'ada@acme.com', crm_account: account.id,
      });
      expect(b.runs.map((r) => r.flow)).toContain('contact_welcome');
      expect(conditionAborts(b)).toEqual([]);
    } finally {
      await b.close();
    }
  }, 60_000);

  it('lead_assignment: an unrated lead takes the standard branch instead of aborting', async () => {
    const b = await boot(['lead_assignment']);
    try {
      const api = b.ql.createContext({ isSystem: true, tenantId: ORG });
      await api.object('crm_lead').insert({
        first_name: 'Jo', last_name: 'Smith', company: 'Acme',
        status: 'new', email: 'jo@acme.com',
      });
      expect(b.runs.map((r) => r.flow)).toContain('lead_assignment');
      expect(conditionAborts(b)).toEqual([]);
      // The lead really was routed: the standard branch stamped an SLA on it.
      const stored = await api.object('crm_lead').findOne({ where: { company: 'Acme' } });
      expect(stored, 'the unrated lead vanished').toBeTruthy();
    } finally {
      await b.close();
    }
  }, 60_000);

  it('the remaining record-change flows evaluate across an insert and an update', async () => {
    const b = await boot([
      'case_escalation',
      'opportunity_approval', 'opportunity_won_alert',
      'task_urgent_alert',
    ]);
    try {
      const api = b.ql.createContext({ isSystem: true, tenantId: ORG });

      await api.object('crm_task').insert({ subject: 'Fix the thing', priority: 'urgent' });

      const account = await api.object('crm_account').insert({ name: 'Acme Corp' });
      const opp = await api.object('crm_opportunity').insert({
        name: 'Big Deal', amount: 750_000, stage: 'negotiation',
        close_date: '2026-12-31', crm_account: account.id,
      });
      // `win_reason` is `requiredWhen` stage is closed_won (#593) — the engine
      // rejects the close without it, exactly as it rejects the case close
      // below without a `resolution`. Supplied here so this file keeps testing
      // what it is about (flow-condition totality) rather than failing on a
      // neighbouring object rule.
      await api.object('crm_opportunity').update(
        { stage: 'closed_won', win_reason: 'best_fit' },
        { where: { id: opp.id } },
      );

      const kase = await api.object('crm_case').insert({
        subject: 'Login broken', description: 'Cannot sign in',
        priority: 'high', status: 'new',
      });
      await api.object('crm_case').update(
        { status: 'closed', resolution: 'Reset the session store' },
        { where: { id: kase.id } },
      );

      expect(b.runs.length, 'no flow fired at all — the harness is not wired').toBeGreaterThan(0);
      expect(conditionAborts(b)).toEqual([]);
    } finally {
      await b.close();
    }
  }, 60_000);
});

/**
 * ═══ record-after-write: the create leg of each merged start condition ═════
 *
 * Five rules were authored twice, once per hook event, because a record-change
 * flow once bound exactly one event: an afterUpdate flow and an `_on_create`
 * twin spreading it (`timesheet_approval_on_create` and its four siblings,
 * retired by hotcrm#2842). `record-after-write` binds afterInsert AND
 * afterUpdate in ONE flow, and on the insert leg the engine binds `previous` to
 * `null` (`seedRunVariables`, `@objectstack/service-automation`: "bound ALWAYS
 * — to `null` on the create/insert leg"). So each surviving flow's single start
 * condition now answers the create run too, where the update-only terms read a
 * null `previous`.
 *
 * Two things must hold for the merge to keep behaviour, and this measures both
 * on the real `AutomationEngine.evaluateCondition` rather than trusting a
 * string comparison:
 *   1. With `previous: null`, the condition never ABORTS — `has(previous.x)`
 *      on a null base answers `false` instead of throwing, so every
 *      `(!has(previous.x) || …)` term reads true on the create run.
 *   2. With `previous: null`, it admits exactly the record shapes the retired
 *      insert twin admitted. The sweep `answers when previous is null` above
 *      cannot show this: it nulls every record field, so the record terms are
 *      false and CEL's `&&` absorbs whatever the `previous` term does. Here
 *      the record runs over a grid that includes every admitting shape.
 *
 * The one deliberate difference is `opportunity_approval`: its update leg also
 * admits `approval_status == "rejected"` (#2334: a rejected deal's next save is
 * its resubmission), which the retired twin did not. A user's insert cannot
 * carry it — `approval_status` is `readonly: true`, and objectql strips a
 * static readonly column from a non-system INSERT (17.4.0, see
 * `test/readonly-write-semantics.test.ts`), so the field default lands — and a
 * seed row never fires a flow (`skipTriggers`). A system insert of a deal
 * already `rejected` is therefore sent for approval the way its next save
 * would be; the grid below admits that shape and no other extra one.
 *
 * `RETIRED_INSERT_TWIN` is each twin's start condition as it stood on main at
 * d72de4179 (the `_on_create` flows), kept here as the reference the create
 * leg is held to.
 */
describe('record-after-write: the create leg (previous null) admits what the retired insert twin did', () => {
  const silent: any = { info() {}, warn() {}, error() {}, debug() {}, trace() {} };
  silent.child = () => silent;
  const engine = new AutomationEngine(silent);
  const evaluate = (source: string, vars: AnyRec): boolean =>
    (engine as unknown as {
      evaluateCondition(e: unknown, v: Map<string, unknown>): boolean;
    }).evaluateCondition({ dialect: 'cel', source }, new Map(Object.entries(vars)));

  const L = LARGE_DEAL_AMOUNT;
  const SUBMITTED = `has(record.status) && record.status == "submitted"`;
  const NO_PROJECT = `(!has(record.crm_project) || record.crm_project == null || record.crm_project == "")`;
  const HAS_PROJECT = `has(record.crm_project) && record.crm_project != null && record.crm_project != ""`;
  // Project Delivery's two flows, and the no-project guard it hands the
  // expense module, are in the build only with `HOTCRM_PSA=on` (hotcrm#3214):
  // without it the manager path's twin is the submission alone.
  const AUTHORED_TWIN: Record<string, string> = {
    case_escalation: `has(record.priority) && record.priority == "critical"
      && (!has(record.escalated_date) || record.escalated_date == null)
      && (!has(record.status)
        || (record.status != "escalated" && record.status != "resolved" && record.status != "closed"))`,
    timesheet_approval: SUBMITTED,
    expense_request_approval: PSA_ON ? `(${SUBMITTED}) && (${NO_PROJECT})` : SUBMITTED,
    expense_request_project_approval: `(${SUBMITTED}) && (${HAS_PROJECT})`,
    opportunity_approval: `has(record.amount) && record.amount != null && record.amount >= ${L}
      && (!has(record.approval_status) || record.approval_status == "not_required" || record.approval_status == null)
      && (!has(record.stage) || (record.stage != "closed_won" && record.stage != "closed_lost"))`,
  };
  const PSA_FLOWS = ['timesheet_approval', 'expense_request_project_approval'];
  const RETIRED_INSERT_TWIN = Object.fromEntries(Object.entries(AUTHORED_TWIN).filter(([name]) => PSA_ON || !PSA_FLOWS.includes(name)));

  /** A field absent from the record, as a sparse driver hands it. */
  const ABSENT = Symbol('absent');
  const STATUS = [ABSENT, null, 'draft', 'submitted', 'approved', 'rejected'];
  const GRID: Record<string, Record<string, unknown[]>> = {
    case_escalation: {
      priority: [ABSENT, null, 'low', 'high', 'critical'],
      escalated_date: [ABSENT, null, '2026-11-01T09:00:00.000Z'],
      status: [ABSENT, null, 'new', 'in_progress', 'escalated', 'resolved', 'closed'],
    },
    timesheet_approval: { status: STATUS },
    expense_request_approval: { status: STATUS, crm_project: [ABSENT, null, '', 'prj_1'] },
    expense_request_project_approval: { status: STATUS, crm_project: [ABSENT, null, '', 'prj_1'] },
    opportunity_approval: {
      amount: [ABSENT, null, 0, L - 1, L, L + 1, 750_000],
      approval_status: [ABSENT, null, 'not_required', 'pending', 'approved', 'rejected'],
      stage: [ABSENT, null, 'negotiation', 'closed_won', 'closed_lost'],
    },
  };

  const recordsOf = (grid: Record<string, unknown[]>): AnyRec[] =>
    Object.entries(grid).reduce<AnyRec[]>(
      (acc, [field, values]) =>
        acc.flatMap((base) => values.map((v) => (v === ABSENT ? { ...base } : { ...base, [field]: v }))),
      [{}],
    );

  const startConditionOf = (name: string): string => {
    const flow = flows.find((f) => f.name === name);
    expect(flow, `flow ${name} is not registered on the stack`).toBeDefined();
    const start = (flow!.nodes as AnyRec[]).find((n) => n.id === 'start');
    return celSource(start?.config?.condition);
  };

  it('has(previous.x) answers false, and its negation true, on a null previous', () => {
    expect(evaluate('has(previous.status)', { record: {}, previous: null })).toBe(false);
    expect(evaluate('!has(previous.status) || previous.status != "submitted"', { record: {}, previous: null })).toBe(true);
    expect(evaluate('!has(previous.approval_status) || previous.approval_status != "pending"', { record: {}, previous: null }))
      .toBe(true);
  });

  it.each(Object.keys(RETIRED_INSERT_TWIN))('%s: with previous null, never aborts and admits what the twin admitted', (name) => {
    const merged = startConditionOf(name);
    const records = recordsOf(GRID[name]!);
    const mismatches: string[] = [];
    let admitted = 0;
    for (const record of records) {
      let got: boolean;
      try {
        got = evaluate(merged, { record, previous: null });
      } catch (err) {
        mismatches.push(`${JSON.stringify(record)}: ABORTED — ${String((err as Error).message).split('\n')[0]}`);
        continue;
      }
      const twin = evaluate(RETIRED_INSERT_TWIN[name]!, { record, previous: null });
      // `opportunity_approval` only: a deal already `rejected` is admitted as
      // its `not_required` twin would be — the resubmission rule (#2334).
      const expected = name === 'opportunity_approval' && record.approval_status === 'rejected'
        ? evaluate(RETIRED_INSERT_TWIN[name]!, { record: { ...record, approval_status: 'not_required' }, previous: null })
        : twin;
      if (got) admitted++;
      if (got !== expected) mismatches.push(`${JSON.stringify(record)}: merged ${got}, expected ${expected} (twin ${twin})`);
    }
    expect(mismatches, `${name}'s create leg diverged from its retired insert twin`).toEqual([]);
    // Not vacuous: the grid reaches the shapes the flow exists to act on.
    expect(admitted, `${name}: no record in the grid was admitted`).toBeGreaterThan(0);
  });
});
