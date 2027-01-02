// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { vi } from 'vitest';
import { QuickJSScriptRunner, hookBodyRunnerFactory } from '@objectstack/runtime';
import { extractHookBody } from '@objectstack/cli/hook-body';
import { wrapDeclarativeHook } from '@objectstack/objectql';
import { bootStackOnce, type BootOptions, type ObservedWrite, type VerifyStack, type WriteObservation } from '@objectstack/verify';
import { RecordChangeTriggerPlugin } from '@objectstack/trigger-record-change';
import { MessagingServicePlugin } from '@objectstack/service-messaging';
import { ApprovalsServicePlugin } from '@objectstack/plugin-approvals';
import { AuditPlugin } from '@objectstack/plugin-audit';
import { EmailServicePlugin, resolveEmailCapabilityArg, type EmailServicePluginOptions } from '@objectstack/plugin-email';
import { resolveCapabilityArgument } from '@objectstack/core';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import artifact from '../../objectstack.config';
import { placeSeedFiles } from './seed-files';
import { SEED_SETTLEMENT_SERVICE, type ISeedSettlementService } from '@objectstack/spec/contracts';
import { SystemUserId } from '@objectstack/spec/system';

/**
 * Each test process keeps its own `OS_HOME`, so a suite that disables a
 * package (`PATCH /packages/ID/disable`) cannot reach another process's boot.
 * The runtime persists the disabled list to `$OS_HOME/package-state/<env>.<project>.json`
 * — one file per checkout, shared by every vitest worker — and reads it at
 * boot. With a shared file, a suite booting while `module-disabled-actions`
 * held marketing off saw `crm_campaign` answer 404 OBJECT_PACKAGE_DISABLED, and
 * two suites toggling different packages could lose each other's enable in
 * the file's read-modify-write (hotcrm#2464 CI, 2026-11-15). A fresh directory
 * per process makes every boot start from "nothing disabled".
 */
process.env.OS_HOME = mkdtempSync(join(tmpdir(), 'hotcrm-verify-home-'));

/**
 * The app, booted through the platform's own in-process handle.
 *
 * Every suite that needs the real engine — a hook, a flow, an action, the
 * runtime registry — reaches it through `@objectstack/verify`'s `bootStackOnce`
 * over the SHIPPED artifact (`objectstack.config`, all four packages, as
 * `packages[]`). Nothing here executes anything: the boot, the write door
 * (`hooks.run` / `seed` / `rows`), the flow door (`flows.run` /
 * `flows.resume`), the action door (`actions.run`) and the registry
 * (`metadata`) are the platform's.
 *
 * ### Why one shared options object
 *
 * `bootStackOnce` memoises by (`config`, `opts`) IDENTITY. Every suite passes
 * this one constant, so every suite asking for "the app" gets one boot per
 * module registry instead of one per call. A suite that needs a different
 * boot (another driver, a tenancy posture, an override SecurityPlugin) calls
 * `bootStack` / `bootStackOnce` with its own options and says why.
 *
 * ### `extraPlugins` — the capabilities this app declares that the lean boot omits
 *
 * `bootStack` mounts objectql, the datasource, auth, security, sharing,
 * settings, analytics and — with `automation: true` — the automation service.
 * `objectstack serve` additionally mounts what this app's `requires[]`
 * (`src/sales/index.ts`) and the platform's always-on slate resolve to. Five of
 * those decide behaviour the suites pin, and the boot without them was
 * MEASURED to lack them (no `sys_inbox_message`, no `sys_approval_request`, no
 * `sys_activity`, no `sys_email`, and no record-change flow fired on a write):
 *
 *  - `triggers`   → `RecordChangeTriggerPlugin` — a write fires the
 *                   `record_change` flows bound to it, as on a real install;
 *  - `approvals`  → `ApprovalsServicePlugin` — the `approval` flow node;
 *  - `messaging`  → `MessagingServicePlugin` — the `notify` flow node delivers
 *                   to the inbox instead of degrading to a logged no-op;
 *  - audit        → `AuditPlugin` — `sys_activity` / `sys_comment`, which the
 *                   activity action bodies write (paired with auth+security by
 *                   `objectstack serve`);
 *  - email        → `EmailServicePlugin` — `sys_email`, which `send_email`
 *                   writes (always-on in the platform's capability slate).
 *
 * `extraPlugins` is the slot the handle documents for exactly this. The
 * capability → plugin mapping itself is the CLI's `CAPABILITY_PROVIDERS`,
 * which is not exported, so the five are named here: that list is the one
 * local path this boot keeps, reported upstream as a platform gap rather than
 * grown.
 *
 * ### What a suite sharing this boot must not assume
 *
 * The boot replays the app's seed data (`data[]`), exactly as `objectstack
 * dev` does, and every test in a file writes into the same database. So a
 * suite scopes every read to the rows it wrote (by id, or by a value only its
 * fixture carries), never asserts an exact count over a whole object, and
 * never calls `stop()`.
 */
process.env.OS_REGISTRY_LOG ??= 'silent';

/**
 * A mail transport that accepts every message and sends none — the test
 * stack's stand-in for a configured provider (see `bootOptions`). Not
 * `LogTransport`, on purpose: that one marks the service unconfigured.
 */
class NowhereEmailTransport {
  private sent = 0;

  async send(): Promise<{ messageId: string }> {
    this.sent += 1;
    return { messageId: `<test-${this.sent}@hotcrm.test>` };
  }
}

/**
 * The app's boot options, with fresh plugin instances — a plugin instance
 * belongs to the one kernel it is registered on. `overrides` is for a suite
 * whose subject IS another boot dimension (the datasource, say), and that
 * suite says why beside its call.
 */
export const bootOptions = (overrides: Partial<BootOptions> = {}): BootOptions => ({
  automation: true,
  extraPlugins: [
    new MessagingServicePlugin(),
    new ApprovalsServicePlugin(),
    new AuditPlugin(),
    // Constructed with the argument `objectstack serve` gives it, by the same
    // rule: `resolveCapabilityArgument('email', …)` (`@objectstack/core`), which
    // the handle's own served-provider loop reads too. It reads the
    // deployment's mail configuration (`OS_EMAIL_*`, the config's `email`) and,
    // with none, picks the log transport and a default `no-reply@` sender.
    // Built bare, the service had no sender, so it refused every notification
    // email and the outbox retried each one (#2175).
    //
    // The mail environment is pinned EMPTY (`env: {}`): the rule falls back to
    // `process.env` when it is handed none, so a shell carrying a real mail
    // setup (`OS_EMAIL_PROVIDER=smtp`, `OS_EMAIL_SMTP_*`, `OS_EMAIL_API_KEY`,
    // `OS_EMAIL_FROM`) would make the suite deliver through that transport, and
    // a refusing one turns this boot's mail `failed` on that machine alone. The
    // argument models an install with no mail settings instead, whatever the
    // machine's `OS_EMAIL_*`.
    //
    // Its transport is then replaced by one that delivers to nowhere but is
    // not the log transport: since objectstack 18.4.0 the email channel asks
    // `isConfigured()`, which the log transport answers `false`, and a
    // notification then writes no email delivery at all (it records
    // `suppressed_channels: [{ channel: 'email', reason:
    // 'transport_not_configured' }]`). The suites that prove a flow emails
    // someone read that delivery, so they run as an install whose mail is set
    // up. Nothing leaves the process.
    new EmailServicePlugin({
      ...(resolveCapabilityArgument('email', {
        stack: artifact, packageRoot: process.cwd(), providerModule: { resolveEmailCapabilityArg }, env: {},
      }).argument as EmailServicePluginOptions),
      transport: new NowhereEmailTransport(),
    }),
    new RecordChangeTriggerPlugin(),
  ],
  ...overrides,
});

export const HOTCRM_BOOT: BootOptions = bootOptions();

/** The app's stack — one boot per module registry (see above). */
// The seed files' bytes, as `objectstack build` carries them (#2317).
placeSeedFiles(artifact as Record<string, any>);

/**
 * Waits until the boot's seed has been handed to the dev admin — every seeded
 * row, not a sample of them.
 *
 * Since the seed carries files (#2317), the platform DEFERS the whole inline
 * seed to `kernel:bootstrapped`, after the storage service is ready (18.3.0:
 * "[Seeder] inline seed deferred to kernel:bootstrapped — its datasets carry
 * seed files"). The seed-ownership claim then runs first as PROVISIONAL
 * ("handed 0 seeded record(s)"), and again when the seed settles
 * (`app:seeded`) — after the boot has returned. The platform announces no end
 * of that second pass, so the wait reads its effect: every row the seed
 * landed on (the `seed-settlement` service's `seededRecordIds`, the very list
 * the claim re-owns) holds an owner, on every app object that has one.
 *
 * Why the whole set (#2953): the pass re-owns about 470 rows across 28 objects
 * and yields between pages. The knowledge articles, which this used to probe,
 * are claimed part-way through: measured on 19.0.0-next.5, about 220 rows were
 * still unowned when they were, and the rest landed some 1.5 s later — inside
 * the first one or two cases of every file, which absorbed the pass's CPU and
 * its audit writes (objectstack#39849 measured it, ruled no platform defect).
 */
export const seedClaimSettled = async (stack: VerifyStack): Promise<void> => {
  // Once per boot, and only the SEEDED rows: a suite writes ownerless rows of
  // its own after the first wait.
  if (claimSettled.has(stack)) return;
  const tally = stack.kernel.getService<ISeedSettlementService>(SEED_SETTLEMENT_SERVICE);
  if (typeof tally?.seededRecordIds !== 'function') {
    throw new Error('the seed-settlement service names no seeded rows on this pin, so the ownership claim cannot be waited for');
  }
  const owned = stack.metadata.objects().filter((o) => o.name.startsWith('crm_') && o.fields?.owner_id);
  await vi.waitFor(async () => {
    if (tally.snapshot().inFlight > 0) throw new Error(`${tally.snapshot().inFlight} seed source(s) still writing`);
    // The first object still holding an unowned seeded row fails the poll, so
    // a poll costs a read or two while the pass runs; only the last one reads
    // every object.
    for (const { name } of owned) {
      const ids = tally.seededRecordIds!(name);
      if (ids.length === 0) continue;
      const rows = await stack.rows(name, { id: { $in: [...ids] } });
      const n = rows.filter((r) => r.owner_id == null || r.owner_id === SystemUserId.SYSTEM).length;
      if (n > 0) throw new Error(`${n} seeded ${name} row(s) still unowned`);
    }
  }, { timeout: 60_000, interval: 50 });
  claimSettled.add(stack);
};
const claimSettled = new WeakSet<VerifyStack>();

export const hotcrmStack = async (): Promise<VerifyStack> => {
  const stack = await bootStackOnce(artifact, HOTCRM_BOOT);
  await seedClaimSettled(stack);
  return stack;
};

/**
 * Make this file's boot run every hook in the form production runs it: the
 * body `objectstack build` lowers its handler to, in the sandbox. Call it
 * before {@link hotcrmStack}.
 *
 * For a suite about what only that form does: the platform stores the lines of
 * one save with one insert where no hook could tell, and it cannot see what a
 * handler running in-process does, so with handlers it stores them one by one
 * (hotcrm#3175).
 */
export const lowerHooks = (): void => {
  for (const pkg of (artifact as unknown as { packages: Row[] }).packages) {
    for (const hook of (pkg.manifest.hooks ?? []) as Row[]) {
      if (typeof hook.handler !== 'function') continue;
      const { source, capabilities } = extractHookBody(hook.handler, `hook '${String(hook.name)}'`);
      hook.body = { language: 'js', source, capabilities, timeoutMs: 5000 };
      delete hook.handler;
    }
  }
};

/**
 * A second build of the app's configuration, from FRESH module instances — for
 * a suite that keeps a second stack live beside {@link hotcrmStack}.
 *
 * Since 18.0.0-next.0 `bootStack` refuses a second live kernel of ONE
 * configuration object (`RESOURCE_CONFLICT`, objectstack#22301): a live boot
 * holds references into the configuration's nested definitions and plugin
 * instances, so a second boot over the same object would share them. The
 * remedy the refusal names is to build the configuration again from fresh
 * module instances — never a `{ ...artifact }` copy — which is what
 * `vi.resetModules()` and a dynamic import do. ⚠️ The reset reaches every
 * module imported after it, so a test file that imports a local module
 * dynamically after calling this gets a fresh instance of it.
 */
export const buildArtifactAgain = async (): Promise<typeof artifact> => {
  vi.resetModules();
  const fresh = (await import('../../objectstack.config')).default;
  placeSeedFiles(fresh as Record<string, any>);
  return fresh;
};

/**
 * The app with the lead conversion gate ARMED, the one way an install arms it:
 * `crm_lead.conversion_approval_status` defaults to `pending`. The gate ships
 * OFF (REQ-0005), so on the shipped default no lead is ever born `pending` and
 * `lead_conversion_approval` never opens a request. Pass it a fresh build
 * ({@link buildArtifactAgain}): one configuration object holds one live kernel.
 */
export const armedLeadGate = (base: typeof artifact): typeof artifact => {
  const a = base as unknown as Row;
  return {
    ...a,
    packages: (a.packages as Row[]).map((p) => ({
      ...p,
      manifest: {
        ...p.manifest,
        objects: ((p.manifest.objects ?? []) as Row[]).map((o) => (o.name !== 'crm_lead' ? o : {
          ...o,
          fields: {
            ...o.fields,
            conversion_approval_status: { ...o.fields.conversion_approval_status, defaultValue: 'pending' },
          },
        })),
      },
    })),
  } as typeof artifact;
};

/**
 * The names of every object the booted runtime registers that this app does
 * not author — the platform's objects, read from the registry rather than from
 * any package roster.
 */
export const platformObjectNames = (stack: VerifyStack, appObjectNames: ReadonlySet<string>): Set<string> =>
  new Set(stack.metadata.objects().map((o) => o.name).filter((n) => !appObjectNames.has(n)));

/** Every field the runtime registers on `object` — authored and system-injected. */
export const registeredFields = (stack: VerifyStack, object: string): string[] =>
  Object.keys(stack.metadata.object(object)?.fields ?? {});

type Row = Record<string, any>;

/** A signed-up person: their bearer token and their user id. */
export interface Person {
  token: string;
  id: string;
}

/**
 * Sign up a person and give them the standing a fixture names — position rows
 * (`sys_user_position.position` holds the position NAME, which is what
 * `expandPositionUsers` filters on) and permission-set grants
 * (`sys_user_permission_set.permission_set`, the set's NAME).
 *
 * The grant names its set since 18.0.0-next.0 (ADR-0131 D4): no seeder writes
 * a `sys_permission_set` row for a declared set any more (upstream c8a9783,
 * #15204 stage 6b-2), so there is no row id to look up. The name is checked
 * against the sets the booted registry serves, so a misspelt fixture still
 * fails here, by name, rather than granting nothing.
 *
 * Fixture SETUP, written as the system through `seed`, the way the platform's
 * own bootstrap writes RBAC rows: the person is not the surface under test, and
 * routing their provisioning through a caller's data door would make the proof
 * depend on that caller's grants. A fresh sign-up is a plain member until then.
 *
 * A position row carries the person's organization, as an administrator's
 * assignment in Setup does (a non-system insert is stamped with the writer's
 * active organization). Since 18.0.0-next.0 every boot has one — the Default
 * Organization (ADR-0131 D3) — and every request carries it, and the approval
 * service's position expansion reads holders of the REQUEST's organization
 * only, so an organization-less row routes no approval. Permission-set grants
 * stay organization-less, a grant the platform applies in every organization.
 */
export async function signUpPerson(
  stack: VerifyStack,
  email: string,
  opts: { name?: string; positions?: string[]; permissionSets?: string[] } = {},
): Promise<Person> {
  const token = await stack.signUp(email, undefined, opts.name);
  const context = await stack.contextFor(token);
  const id = String(context.userId);
  const organization = context.tenantId ? { organization_id: String(context.tenantId) } : {};
  for (const position of opts.positions ?? []) {
    await stack.seed('sys_user_position', [{ user_id: id, position, ...organization }]);
  }
  for (const name of opts.permissionSets ?? []) {
    const served = stack.metadata.items<{ name?: string }>('permission').some((set) => set.name === name);
    if (!served) throw new Error(`no permission set named "${name}" is registered on this stack`);
    await stack.seed('sys_user_permission_set', [{ user_id: id, permission_set: name }]);
  }
  return { token, id };
}

/**
 * Switch a PACKAGED flow on or off the way an administrator does: the
 * packaged-flow switch, `POST /api/v1/automation/:name/toggle`, as the dev
 * admin (objectstack#34655). The choice is a row in the activation ledger
 * (`sys_metadata_activation`) and wins over the flow's shipped
 * `defaultActive`. A suite whose subject is a flow that ships OFF
 * (`quote_accepted_contract_draft`, hotcrm#2558) switches it on here, through
 * the real door, rather than booting an edited artifact.
 */
export async function switchFlow(stack: VerifyStack, flowName: string, enabled: boolean): Promise<void> {
  const admin = await stack.signIn();
  const res = await stack.apiAs(admin, 'POST', `/automation/${flowName}/toggle`, { enabled });
  if (!res.ok) throw new Error(`switching ${flowName} ${enabled ? 'on' : 'off'} answered ${res.status}: ${await res.text()}`);
}

/**
 * The run history of `flowName` for the record `recordId` triggered — the
 * engine's own `sys_automation_run` rows, `summary_json` parsed. A
 * record-triggered flow's result never reaches the writer whose save fired it,
 * so this is where its verdict is read: `status`, `error`, and the summary's
 * per-node and per-gate accounting. No row at all means the start condition
 * did not hold (the engine records no run for a trigger it declined).
 */
export async function flowRuns(stack: VerifyStack, flowName: string, recordId: string): Promise<Row[]> {
  const rows = await stack.rows('sys_automation_run', { flow_name: flowName, trigger_record_id: recordId });
  return rows.map((r) => ({ ...r, summary: r.summary_json ? JSON.parse(String(r.summary_json)) : undefined }));
}

/**
 * {@link flowRuns}, once the first history row has landed. Since
 * 19.0.0-next.2 (objectstack#37742) a record-triggered run's history row is no
 * longer committed with the write that fired it: it lands a moment after that
 * write returns, so a read straight after the write can come back empty. For a
 * case that asserts on a run it expects; a case that asserts NO run stays on
 * {@link flowRuns}.
 */
export const landedFlowRuns = (stack: VerifyStack, flowName: string, recordId: string): Promise<Row[]> =>
  vi.waitFor(async () => {
    const rows = await flowRuns(stack, flowName, recordId);
    if (rows.length === 0) throw new Error(`no ${flowName} run recorded for ${recordId}`);
    return rows;
  }, { timeout: 10_000, interval: 50 });

/**
 * The notifications addressed to `userId` (optionally of one `topic`) — the
 * messaging outbox's `inbox`-channel rows, written inside the run that called
 * `notify`. The inbox row itself lands later, when the dispatcher drains the
 * outbox, so a count read off `sys_inbox_message` right after the write is a
 * race; this one is not. `payload` carries the template, its data and the
 * action URL.
 */
export const notificationsTo = (stack: VerifyStack, userId: string, topic?: string): Promise<Row[]> =>
  stack.rows('sys_notification_delivery', { recipient_id: userId, channel: 'inbox', ...(topic ? { topic } : {}) });

/**
 * A retry the outbox parks for longer than this after an attempt is out of
 * reach of the test that runs next: one test's whole default budget (vitest's
 * `testTimeout`, 5 s). A retry due sooner is part of the aftermath to wait for.
 */
const DELIVERY_NEAR_TERM_MS = 5_000;

/**
 * How long one delivery may go unanswered before the wait FAILS, naming every
 * write it observed. A bound on a failure, not a wait: the wait resolves the
 * moment the dispatcher answers the delivery. It sits well inside the 120 s
 * budget of the `beforeAll` that calls this, and above the dispatcher's own
 * idle ceiling (`dispatchMaxIdleIntervalMs`, 30 s by default), the longest it
 * can leave a due delivery unclaimed.
 */
const DELIVERY_ANSWER_BOUND_MS = 60_000;

/** The messaging outbox's delivery rows: one per recipient and channel of each notification. */
const DELIVERY = 'sys_notification_delivery';

/** The id of the delivery row a write inserted; `undefined` for any other write. */
const insertedDeliveryId = (write: ObservedWrite): string | undefined => {
  if (write.object !== DELIVERY || write.operation !== 'insert' || write.outcome.status !== 'resolved') return undefined;
  const id = (write.data as Row | undefined)?.id;
  if (id == null) throw new Error(`a ${DELIVERY} insert carried no id, so its delivery cannot be waited for`);
  return String(id);
};

/**
 * Wait until the dispatcher has worked off delivery `id`: an attempt was made
 * and it left the row finished (`success`, `suppressed`, `dead`), or parked
 * for a retry beyond {@link DELIVERY_NEAR_TERM_MS}. An attempt is the
 * dispatcher's acknowledging `update` addressed to the row's id, the one
 * write that stamps `last_attempted_at`; the claim and the reap address rows
 * by predicate and stamp nothing of the kind.
 */
async function deliveryWorkedOff(observation: WriteObservation, id: string): Promise<void> {
  const answered = new Set<ObservedWrite>();
  for (;;) {
    const attempt = await observation.settled((w) => {
      if (w.object !== DELIVERY || w.operation !== 'update' || answered.has(w)) return false;
      return (w.where as Row | undefined)?.id === id && 'last_attempted_at' in ((w.data as Row | undefined) ?? {});
    }, { timeoutMs: DELIVERY_ANSWER_BOUND_MS });
    answered.add(attempt);
    if (attempt.outcome.status === 'refused') {
      throw new Error(`the engine refused the dispatcher's acknowledgement of delivery ${id}`, { cause: attempt.outcome.error });
    }
    const left = attempt.data as Row;
    if (left.status !== 'pending' || left.next_attempt_at == null) return;
    if (Number(left.next_attempt_at) - Number(left.last_attempted_at) >= DELIVERY_NEAR_TERM_MS) return;
  }
}

/**
 * Run `fn` (a sweep, a write that notifies) and resolve with what it returns
 * once the messaging outbox has worked off every notification delivery
 * enqueued while it ran: the async aftermath of `notify`, waited for on the
 * work itself rather than on the clock.
 *
 * `notify` only ENQUEUES: one `sys_notification_delivery` row per recipient
 * and channel, inside the run (which is why {@link notificationsTo} can be read
 * straight after it). The dispatcher delivers afterwards, on its own loop: a
 * channel send and an acknowledging update per row. On this boot's synchronous
 * SQLite driver that work is one unbroken run of promise continuations, so
 * anything waiting on a timer or on the thread pool waits for ALL of it, and
 * a person's session lookup does — the next `hooks.run(…, { as })` pays for the
 * whole drain. Measured on #2157: the backlog sweep of `case_sla_monitor`
 * enqueues 60 deliveries (30 notifications, inbox and email), and the next
 * test's `contextFor` spent 1.8–2.5 s behind them, against a 3 ms sweep.
 *
 * A retry due soon is waited out as well: the outbox retries a delivery whose
 * channel failed, and one due within {@link DELIVERY_NEAR_TERM_MS} of its
 * attempt can land in the next test's window. Measured on #2157, before this
 * boot's email service was constructed with a sender (#2175): the email
 * channel then failed every attempt (no from address), the outbox retried each
 * delivery about 1 s later, then about 10 s later, and the first retry landed
 * in the next test's window (0.5 s of its 0.6 s) while the second did not
 * reach it.
 *
 * The window is time, not cause (`observeWrites`): a delivery another writer
 * enqueues while `fn` runs, or while this waits, is waited for too, and a
 * delivery `fn` triggers after its own return (a record-change flow that
 * notifies) is picked up for as long as the wait is open.
 */
export async function settleNotificationDeliveries<T>(stack: VerifyStack, fn: () => Promise<T>): Promise<T> {
  let result: T | undefined;
  await stack.observeWrites(async (observation) => {
    result = await fn();
    const waited = new Set<string>();
    for (;;) {
      const next = observation.writes.map(insertedDeliveryId).filter((id): id is string => id !== undefined && !waited.has(id));
      if (next.length === 0) return;
      for (const id of next) waited.add(id);
      await Promise.all(next.map((id) => deliveryWorkedOff(observation, id)));
    }
  });
  return result as T;
}

/**
 * Evaluate a flow condition on the booted stack's own automation service —
 * the evaluator every flow of this app runs its start conditions and edges
 * through — exactly as the engine does: a bare string start condition is
 * wrapped into its CEL envelope first. For a predicate whose fact is the
 * truth table itself, over record shapes no write can produce (a key a sparse
 * datasource omits, a prior row the engine did not read). The automation
 * service is a kernel service the handle does not front.
 */
export const conditionHolds = (stack: VerifyStack, condition: unknown, vars: Record<string, unknown>): boolean => {
  const automation = stack.kernel.getService<{ evaluateCondition(c: unknown, v: Map<string, unknown>): boolean }>('automation');
  const expr = typeof condition === 'string' ? { dialect: 'cel', source: condition } : condition;
  return automation.evaluateCondition(expr, new Map(Object.entries(vars)));
};

// ─────────────────────── the doors the handle does not have (platform gaps) ────
//
// What this app's business facts turn on and the 17.7.0 handle has no door
// for keeps ONE local path each here — the engine's own `objectql` /
// `automation` service on the verify-booted kernel, nothing re-implemented —
// until the handle grows one. Each is reported upstream as a platform gap;
// ⛔ a fact that needs another path is a new gap to report, not a helper to
// grow here.

/** The system context the platform's own automation and seed loader write under. */
const SYSTEM = { isSystem: true } as const;

/**
 * A system-context UPDATE (no user, no session). `seed` is the handle's system
 * door and it only inserts; `hooks.run` always runs as a signed-in person.
 */
export const systemUpdate = (stack: VerifyStack, object: string, doc: Row): Promise<Row> =>
  stack.kernel.getService<Row>('objectql').update(object, doc, { where: { id: doc.id }, context: SYSTEM });

/**
 * An order a person owns, in `doc.status` (hotcrm#3090). A person creates an
 * order only as a Draft, and one with no contract is confirmed only through
 * `sales_order_approval`; a fixture whose subject is what an existing order
 * carries — its plan, invoices, payments, figures, its contract — has it
 * written as an import writes it: as the system, in its status, owned by the
 * person `as` names (unless `doc` names an owner). A Draft is the person's own
 * create, as before. As before, an order written already Confirmed gets no
 * generated plan step (that follows a move INTO Confirmed). The approval
 * itself is `test/sales-order-approval.test.ts`'s subject. Answers the row.
 */
export const insertOrderAs = async (stack: VerifyStack, doc: Row, as: string): Promise<Row> => {
  if (doc.status == null || doc.status === 'draft') return stack.hooks.run('crm_sales_order', 'insert', doc, { as }) as Promise<Row>;
  const owner = String((await stack.contextFor(as)).userId);
  return systemInsert(stack, 'crm_sales_order', { owner_id: owner, ...doc });
};

/**
 * Sign off an account a person created, as its approver would (hotcrm#2981).
 *
 * A person's new account is born into account approval (`account_approval`
 * opens the request and mirrors `pending` onto it, REQ-0003), and while it is
 * Pending its quotes cannot be accepted and it gets no new order, contract or
 * delivery project. A fixture whose subject is the deal that follows, not the
 * sign-off, approves the account first; the verdict is written as the system,
 * the column being `readonly` to people. The request stays open in the inbox,
 * which no such suite reads. `test/account-approval-deal-gate.test.ts` is the
 * suite whose subject is the gate itself.
 */
export const approveAccount = async (stack: VerifyStack, id: string): Promise<void> => {
  await systemUpdate(stack, 'crm_account', { id, approval_status: 'approved' });
};

/**
 * A committed `sys_file` owned by `ownerId` — what an upload leaves behind —
 * and its id, the value a `file` field stores (ADR-0104 D3 wave 2). The
 * engine admits a person's write of a file id only when the file is one they
 * may open, so the file is the writer's own, as an upload makes it. Used for
 * the Signed Copy that Activated (contract) and Accepted (quote) require
 * (#2317): a fixture that moves a contract to `activated` or a quote to
 * `accepted` carries one.
 */
export const committedFile = async (
  stack: VerifyStack | { insert(object: string, doc: Row, opts: unknown): Promise<unknown> },
  ownerId: string,
  extra: Row = {},
): Promise<string> => {
  const name = 'signed-copy.pdf';
  const doc = {
    key: `attachments/${ownerId}-${++fileSeq}-${name}`, name, mime_type: 'application/pdf', size: 1,
    scope: 'attachments', status: 'committed', owner_id: ownerId,
    ...extra, // e.g. `organization_id`, on an install that holds more than one
  };
  // A suite on its own kernel hands its `objectql` service instead of the handle.
  const row = 'seed' in stack
    ? (await stack.seed('sys_file', [doc]))[0]
    : await stack.insert('sys_file', doc, { context: { isSystem: true } }) as Row;
  return String((row as Row).id);
};
let fileSeq = 0;

/**
 * A system-context INSERT (no user, no session) that, unlike `seed`, fires the
 * record-change flows: an integration's or a backfill's write.
 */
export const systemInsert = (stack: VerifyStack, object: string, doc: Row): Promise<Row> =>
  stack.kernel.getService<Row>('objectql').insert(object, doc, { context: SYSTEM });

/**
 * A PREDICATE (bulk) UPDATE as `as`: one payload for every row `where`
 * matches (`multi: true`) — the engine's `updateMany` dispatch. `hooks.run`
 * addresses exactly one row by `input.id`, and the REST bulk ingress
 * (`POST /data/:object/updateMany`) iterates by-id updates, so the handle has no
 * door onto the predicate path at all.
 */
export const predicateUpdate = async (
  stack: VerifyStack,
  object: string,
  doc: Row,
  where: Row,
  as: string,
): Promise<unknown> =>
  stack.kernel.getService<Row>('objectql').update(object, doc, { where, multi: true, context: await stack.contextFor(as) });

/**
 * A GUEST write: an anonymous public-form submission (web-to-case /
 * web-to-lead) — no user AND no `isSystem`, the context the app's guest
 * branches key on. The platform's anonymous door is `POST /forms/:slug/submit`
 * (`@objectstack/rest` `registerFormEndpoints`), which writes under exactly
 * this execution context: the form's one-object grant, the `guest_portal`
 * permission set, `anonymous`. The handle's dispatcher did not serve that
 * route on 17.7.0 (`ENDPOINT_NOT_FOUND`); since 18.0.0-next.0 `stack.api`
 * reaches it, and a case about the door's ANSWER goes through it (#2014). This
 * helper stays for the cases about what the hooks STORE: the door also drops
 * every key the form does not collect, so a fixture that passes another key is
 * modelling a form that collects it.
 */
export const guestInsert = (stack: VerifyStack, object: string, doc: Row): Promise<Row> =>
  stack.kernel.getService<Row>('objectql').insert(object, doc, {
    context: { publicFormGrant: { object }, permissions: ['guest_portal'], anonymous: true },
  });

/**
 * Run a record-triggered flow on `record` through the booted automation
 * service, the way the record-change trigger hands it a write, with no trigger
 * user — for the two triggers no handle door produces. Every write door fires a
 * record flow on a row the engine just wrote, as a person (`hooks.run`) or not
 * at all (`seed` skips record-change flows, as the platform's seed replay
 * does). So neither a USER-LESS trigger (an integration's or a system job's
 * write) nor a record the engine no longer holds (deleted between the trigger
 * and the flow's `get_record`) has a door. Resolves with the engine's own
 * result.
 */
export const runRecordFlow = (stack: VerifyStack, flowName: string, object: string, record: Row): Promise<Row> =>
  stack.kernel.getService<Row>('automation').execute(flowName, {
    record, object, event: 'record_change', params: { ...record },
  });

/**
 * Start a scheduled flow the way its schedule trigger does.
 *
 * Since 18.0.0-next.0 the trigger door refuses a `runAs: 'system'` flow of type
 * `schedule`, `autolaunched` or `record_change` to every caller but the system
 * principal, an admin's session included (objectstack ca135dc, #22310: "This
 * caller may not start this flow"). The handle's `flows.run` answers through
 * that door and takes a person only, so it no longer starts a sweep at all. The
 * one starter left is the one production has: a tick of
 * `@objectstack/trigger-schedule`, which hands the booted `automation` service
 * `{ event: 'schedule', params, callerParamKeys: [] }` with no user, and no
 * `tenantId` because no flow here declares an organization (the `single`
 * posture resolves the install's one organization beneath the run). This hands
 * the service that context (the tick's own `jobId` / `schedule` seeds are left
 * out; no flow here reads them) and answers as the door did: the run's result
 * with `flowName`, or a rejection when the engine reports the run unsuccessful,
 * so a sweep that dies still fails where it is started. It rejects on the
 * engine's own `success: false` (a paused run excepted), a superset of what the
 * door refused. The missing door is raised upstream from #2031.
 */
export async function runScheduledFlow(stack: VerifyStack, flowName: string): Promise<Row> {
  const result: Row = await stack.kernel.getService<Row>('automation').execute(flowName, {
    event: 'schedule', params: {}, callerParamKeys: [],
  });
  if (result?.success === false && result.status !== 'paused') {
    throw Object.assign(new Error(String(result.error || `flow '${flowName}' run failed`)), {
      name: 'VerifyRefusal', code: String(result.code ?? 'FLOW_FAILED'),
      ...(result.errorMessage !== undefined ? { errorMessage: result.errorMessage } : {}),
      ...(result.summary !== undefined ? { summary: result.summary } : {}),
    });
  }
  return { ...result, flowName };
}

/** One write the engine received while a recorder was attached. */
export interface EngineWrite {
  op: 'insert' | 'update' | 'delete';
  object: string;
  /**
   * The argument list as the caller handed it over — each plain-object argument
   * copied at call time, because the engine's own `before*` hooks write into
   * the document in place afterwards.
   */
  args: unknown[];
  /** How the engine answered it — awaited by a suite that must see an `async` hook finish. */
  settled: Promise<{ ok: true; value: unknown } | { ok: false; error: unknown }>;
}

/**
 * Watch the writes the engine receives — and, for a suite whose fact is about
 * what happens when one is REFUSED, refuse it.
 *
 * Two things the handle cannot show: what a hook HANDED the engine (a refused
 * write leaves no row to read back), and when an `async: true` hook has
 * finished (the write that fired it has already returned). Both are read off
 * the real engine's own `insert` / `update` / `delete`, through a spy that
 * calls straight through; `fault` swaps one call's answer for a rejection,
 * which is how "the engine refused this write" is staged without a stand-in
 * engine. `restore()` detaches it — call it in a `finally`.
 */
export function recordEngineWrites(
  stack: VerifyStack,
  fault?: (op: EngineWrite['op'], object: string, args: unknown[]) => Error | undefined,
) {
  const ql = stack.kernel.getService<Row>('objectql');
  const writes: EngineWrite[] = [];
  // From 18.6.0 the write door opens a unit of work for an object with a
  // `before*` hook, or an `after*` hook able to abort, and then calls its own
  // `insert` / `update` / `delete` again inside it, handing over the SAME
  // argument objects (objectstack a8e09bb; `inAfterAbortUnit(() =>
  // this.update(object, data, options))`). That is one write, not two: the
  // inner call is passed through unrecorded, so a suite counting what a hook
  // handed the engine counts it once, and a `fault` refuses it once.
  const inFlight = { insert: new Set<unknown>(), update: new Set<unknown>(), delete: new Set<unknown>() };
  const spies = (['insert', 'update', 'delete'] as const).map((op) => {
    const real = ql[op].bind(ql) as (...args: unknown[]) => Promise<unknown>;
    return vi.spyOn(ql, op).mockImplementation(((...args: unknown[]) => {
      const key = args[1];
      if (key && typeof key === 'object' && inFlight[op].has(key)) return real(...args);
      const object = String(args[0]);
      const handedOver = args.map((a) => (a && typeof a === 'object' && !Array.isArray(a) ? { ...(a as Row) } : a));
      const injected = fault?.(op, object, args);
      if (key && typeof key === 'object') inFlight[op].add(key);
      const answer = injected ? Promise.reject(injected) : real(...args);
      const settled = answer.then((value) => ({ ok: true as const, value }), (error) => ({ ok: false as const, error }));
      void settled.then(() => inFlight[op].delete(key));
      writes.push({ op, object, args: handedOver, settled });
      return answer;
    }) as never);
  });
  return {
    writes,
    /** The writes one object received, optionally of one kind. */
    of: (object: string, op?: EngineWrite['op']) =>
      writes.filter((w) => w.object === object && (op === undefined || w.op === op)),
    restore: () => { for (const spy of spies) spy.mockRestore(); },
  };
}

/**
 * Resolve once the engine has received no write to `objects` for `quietMs`:
 * the `async: true` hooks still running from earlier writes have finished.
 * For a suite that must open a recorder on a clean window, when no single row
 * says the earlier async work is done. Rejects after `timeoutMs`.
 */
export async function writesQuietOn(stack: VerifyStack, objects: string[], quietMs = 1_000, timeoutMs = 15_000): Promise<void> {
  const recorder = recordEngineWrites(stack);
  try {
    const started = Date.now();
    let seen = -1;
    let since = started;
    for (;;) {
      const n = recorder.writes.filter((w) => objects.includes(w.object)).length;
      if (n !== seen) { seen = n; since = Date.now(); }
      if (Date.now() - since >= quietMs) break;
      if (Date.now() - started > timeoutMs) throw new Error(`${objects.join(', ')} still written after ${timeoutMs} ms`);
      await new Promise((r) => setTimeout(r, 50));
    }
    await Promise.all(recorder.writes.map((w) => w.settled));
  } finally {
    recorder.restore();
  }
}

/** Today as `YYYY-MM-DD`, on the UTC calendar — matching what the hooks stamp. */
export const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * `YYYY-MM-DD` `days` from now (negative for the past), on the **UTC calendar
 * throughout** — the same calendar `today()` renders on, and the one the
 * platform resolves a bare `{TODAY()}` token to.
 *
 * ⚠️ The arithmetic must NOT go through `setDate`/`getDate`. Those read and
 * write the **local** calendar, and rendering the result with `toISOString()`
 * then mixes two calendars inside one expression. Across a DST spring-forward
 * the local day is 23 h long, so a `setDate` shift preserves wall-clock time and
 * the instant lands one UTC day late. No run at `TZ=UTC` can catch that.
 */
export const daysFromNow = (days: number): string => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/**
 * Run a hook the way the SHIPPED artifact runs it: the body `objectstack build`
 * lowers it to (the platform's own `extractHookBody`), in the runtime's QuickJS
 * sandbox (`hookBodyRunnerFactory`), against the real engine of the booted
 * stack. Resolves with the write's input after the sandbox wrote its mutations
 * back; rejects with what the shipped path throws (`SandboxError`).
 *
 * The handle boots the source config, so every write through it runs a hook's
 * handler in-process — the one form production never runs. A fact that is
 * about the SHIPPED path itself (what a REST caller receives when a lowered
 * body refuses) has no door on the 17.7.0 handle; this is its one path,
 * reported upstream. Every other suite drives hooks through `hooks.run`.
 */
let shippedRunner: QuickJSScriptRunner | undefined;
export async function runShippedHook(
  stack: VerifyStack,
  hook: Row,
  ctx: { event: string; input?: Row; previous?: Row; result?: Row; as?: string; object?: string; referentialCascadeDelete?: boolean; provenance?: Row },
  // The host logger a body's `ctx.log` writes to (the `log` capability). Left
  // out, the runtime discards the body's lines with one console note.
  logger?: Row,
): Promise<Row> {
  const { source, capabilities } = extractHookBody(hook.handler, `hook '${String(hook.name)}'`);
  const bind = hookBodyRunnerFactory((shippedRunner ??= new QuickJSScriptRunner()), {
    ql: stack.kernel.getService('objectql') as never,
    appId: 'hotcrm',
    ...(logger ? { logger: logger as never } : {}),
  });
  // `texts` travels with the hook as the artifact carries it: a lowered body
  // that asks `ctx.text(key)` is refused for a key the hook does not declare
  // (objectstack 18.6.0, #2494).
  const handler = bind({
    name: hook.name, object: hook.object, events: hook.events,
    ...(hook.texts !== undefined ? { texts: hook.texts } : {}),
    body: { language: 'js', source, capabilities, timeoutMs: 5000 },
  } as never);
  if (!handler) throw new Error(`hook ${String(hook.name)}: the platform refused its lowered body`);
  // A hook with `batch: true` (hotcrm#3175) is handed the records of an insert.
  // The platform's own wrapper makes that context, here a batch of one.
  const run = hook.batch === true ? wrapDeclarativeHook(hook as never, handler as never) : handler;
  // The caller, as the platform resolves them — the execution context the
  // engine hands every hook, which is what the sandbox's `ctx.api` reads under.
  const executionContext = ctx.as ? await stack.contextFor(ctx.as) : undefined;
  const user = executionContext?.userId ? { id: executionContext.userId } : undefined;
  // `ctx.session`, projected from that context the way the engine projects it
  // for every hook (`buildSession`, `@objectstack/objectql`
  // `engine-execution-plumbing.ts`, not exported): the caller's id, active
  // organization and positions, built-in identities included. The sandbox
  // reads its own `session` off this key, so without it a body that tells an
  // administrator apart by `positions` (#2387) saw no caller at all here
  // while the served path hands it one (measured on 18.2.0).
  const session = executionContext
    ? {
        userId: executionContext.userId,
        organizationId: executionContext.tenantId,
        positions: executionContext.positions,
        ...(executionContext.isSystem ? { isSystem: true } : {}),
      }
    : undefined;
  const input: Row = { ...(ctx.input ?? {}) };
  // The engine dispatches ONE object per write, so a hook naming several is
  // told which one with `ctx.object`.
  // An `after*` hook reads the stored row from `result` (#2060 item 9).
  // `referentialCascadeDelete` is the engine's declared cascade-delete marker,
  // handed over as the engine hands it; the runtime decides what crosses into
  // the sandbox (#2088). `provenance` is the engine's server-stamped origin
  // mark (`flowRunId` on a flow data node's write), handed over the same way;
  // since 18.2.0 the runtime carries it into the body (#2285).
  await run({
    event: ctx.event, input, previous: ctx.previous, result: ctx.result, user, session, executionContext,
    object: ctx.object ?? hook.object, referentialCascadeDelete: ctx.referentialCascadeDelete,
    provenance: ctx.provenance,
    // A batch context carries the caller by its `api`, as the engine hands it.
    ...(hook.batch === true && executionContext
      ? { api: stack.kernel.getService<Row>('objectql').createContext(executionContext) }
      : {}),
  } as never);
  return input;
}

/**
 * Move a Draft contract to Activated as an approved one is (#3086): Pending
 * Signature, then the signed copy Activated requires (#2317), filed as a
 * system write. Pending Signature is what `contract_approval` writes once
 * the approval approves; it is put on the DRIVER here, past the hooks and the
 * flows, so a fixture whose subject is not the approval opens no request and
 * leaves no lock (`contract-approval.test.ts` is the suite whose subject is
 * the approval itself). A person may link an order only to an Activated
 * framework agreement (hotcrm#2917), so a fixture that links one by hand
 * activates it first.
 */
export const activateContract = async (stack: VerifyStack, id: string, ownerId: string): Promise<void> => {
  await approveContract(stack, id);
  await systemUpdate(stack, 'crm_contract', { id, signed_copy: await committedFile(stack, ownerId) });
};

/** A Draft contract as its approval leaves it (#3086): Pending Signature, on the driver. */
export const approveContract = async (stack: VerifyStack, id: string): Promise<void> => {
  const ql = stack.kernel.getService<Row>('objectql');
  await (ql.getDriverForObject('crm_contract') as Row).update('crm_contract', id, { status: 'pending_signature' });
};

/**
 * Run Draft Contract on an order as `token`, through the flow door the action
 * uses, and answer its first screen with `contractForm` (hotcrm#2961: Order
 * Contract or Framework Agreement). Returns the run as it stands after the
 * answer — `paused` on the result screen once drafted, `refused` with nothing
 * written — or as it stood at the start when the run did not pause on the
 * form (a refusal before the question).
 */
export async function draftContractFromOrder(
  stack: VerifyStack, orderId: string, token: string, contractForm: 'order' | 'framework' = 'order',
): Promise<Row> {
  const started = await stack.flows.run('sales_order_draft_contract', { recordId: orderId, objectName: 'crm_sales_order' }, { as: token }) as Row;
  if (started.status !== 'paused' || (started.screen as Row | undefined)?.nodeId !== 'choose_form') return started;
  return await stack.flows.resume(started as never, { contractForm }, { as: token }) as Row;
}

/**
 * The package a test's throwaway metadata is saved into (objectstack#39386,
 * 19.0.0-next.5). A NEW metadata item names the package it belongs to, the
 * package must be installed and writable, and the app's seven packages are
 * code packages that take no runtime save. `POST /automation`, the door the
 * flow probes used before, is retired with it: a flow is saved through
 * `PUT /meta/flow/NAME?package=…`. A flow triggered on an object another
 * package ships needs a package that depends on that package, so the probe
 * depends on every package the build carries.
 */
export const PROBE_PACKAGE = 'app.objectstack.hotcrm-test-probe';

const PROBE_DEPENDENCIES = Object.fromEntries(
  // Every package the build carries: Project Delivery only when it is on (hotcrm#3214).
  ((artifact as unknown as Row).packages as Row[]).map((p) => [p.manifest.id as string, '*']),
);

/** Install {@link PROBE_PACKAGE} on this stack once; a second call is a no-op. */
export async function ensureProbePackage(stack: VerifyStack, admin: string): Promise<void> {
  if ((await stack.apiAs(admin, 'GET', `/packages/${PROBE_PACKAGE}`)).status === 200) return;
  const res = await stack.apiAs(admin, 'POST', '/packages', {
    manifest: { id: PROBE_PACKAGE, version: '0.0.1', name: 'HotCRM test probe', type: 'module', dependencies: PROBE_DEPENDENCIES },
  });
  if (res.status >= 300) throw new Error(`installing ${PROBE_PACKAGE}: ${res.status} ${await res.text()}`);
}

/**
 * Save a throwaway flow into {@link PROBE_PACKAGE}; the door's response.
 *
 * The `/meta` door answers before the automation engine has armed the flow:
 * measured on 19.0.0-next.5, an `execute` in the same tick as the `200`
 * answers "Flow '…' not found", and one a timer tick later runs it (`POST
 * /automation`, which this replaces, armed it before answering). So an
 * accepted save waits, bounded, until the engine serves the flow.
 */
export async function saveProbeFlow(stack: VerifyStack, admin: string, flow: { name: string }): Promise<Response> {
  await ensureProbePackage(stack, admin);
  const res = await stack.apiAs(admin, 'PUT', `/meta/flow/${flow.name}?package=${PROBE_PACKAGE}`, flow);
  if (res.status !== 200) return res;
  const engine = stack.kernel.getService<{ getFlowRegistration(name: string): { state?: string } }>('automation');
  const armed = (): boolean => engine.getFlowRegistration(flow.name)?.state === 'registered';
  for (let i = 0; i < 100 && !armed(); i++) await new Promise((resolve) => setTimeout(resolve, 20));
  if (!armed()) {
    throw new Error(`flow ${flow.name} was saved but never armed: ${JSON.stringify(engine.getFlowRegistration(flow.name))}`);
  }
  return res;
}

/** Remove a flow {@link saveProbeFlow} saved; the door's response. */
export const deleteProbeFlow = (stack: VerifyStack, admin: string, name: string): Promise<Response> =>
  stack.apiAs(admin, 'DELETE', `/meta/flow/${name}?package=${PROBE_PACKAGE}`);

/**
 * Submit a deal for Large Deal Approval the way a rep does (hotcrm#3206):
 * the Submit for Approval button, through the real action door, as `token`.
 * A save no longer sends a deal for approval.
 */
export const submitDealForApproval = (stack: VerifyStack, id: string, token: string): Promise<unknown> =>
  stack.actions.run('crm_opportunity', 'submit_opportunity_approval', { as: token, recordId: id, params: {} });

/**
 * A quote whose approval is already granted (hotcrm#3207, #3208), for a suite
 * whose subject is not the quote approval: its fixture quote has no lines, and
 * a quote with no lines needs a sales manager's approval
 * (`quote_approval_status`, `src/revenue/objects/quote.approval.hook.ts`)
 * before a person submits, presents or accepts it.
 *
 * Two system writes, in the order the approval makes them: the verdict first
 * (the hook stamps what was approved from the quote as it stands, an empty
 * discount on a quote with no lines), then an Approved Subtotal no fixture
 * reaches, so a later price change in the suite stays within it.
 */
export const grantQuoteApproval = async (stack: VerifyStack, id: string): Promise<void> => {
  await systemUpdate(stack, 'crm_quote', { id, discount_approval_status: 'approved' });
  await systemUpdate(stack, 'crm_quote', { id, approved_subtotal: 1_000_000_000 });
};

/**
 * The same, as the columns of a quote written already approved by a seed: a
 * fixture quote created Presented for a suite whose subject is not the quote
 * approval. The Approved Discount % of 100 and the Approved Subtotal cover any
 * price the suite writes.
 */
export const QUOTE_APPROVED = { discount_approval_status: 'approved', approved_subtotal: 1_000_000_000, approved_discount: 100 } as const;
