// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { AsyncLocalStorage } from 'node:async_hooks';
import { cel } from '@objectstack/spec';
import stack, { hookNamed } from './helpers/composed-stack';
import { REFUSAL_CODES } from '../src/sales/objects/_refusal';
import { ScheduleFollowUpFlow } from '../src/sales/flows/schedule-followup.flow';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * `do_not_call` is enforced (#1180).
 *
 * The field was declared on `crm_lead` and `crm_contact`, rendered in forms and
 * on detail pages, labelled "Do Not Call" in four locales — and read by nothing.
 * Its twin `email_opt_out` is honoured in three places, so the app demonstrably
 * knew how to keep a communication promise; it just only kept the email one.
 * ADR-0049 enforce-or-remove, ruled **enforce**.
 *
 * # What is pinned here, and why at this layer
 *
 * The enforcement is a REFUSAL ON THE WRITE (`task_do_not_call_guard`,
 * `event_do_not_call_guard`), not a `visible:` predicate on a button. The
 * predicate route — the shape `send_email` uses for `email_opt_out` — hides a
 * button in the Console and leaves the write reachable over REST, from an AI
 * tool call, from a flow and from an import. For a compliance-shaped promise in
 * the reference app every marketplace fork copies, "enforced unless you use the
 * mouse" is the same defect in a smaller font. The guards' own doc blocks carry
 * the full argument.
 *
 * # The line this file defends
 *
 * SCHEDULING a phone touch is refused; RECORDING one that already happened is
 * not. A `completed` Call task and a `held` Call event are evidence — refusing
 * them would delete the record of the call rather than prevent it, and would
 * punish exactly the rep who is being honest. That judgment call is the
 * substance of #1180, so both halves are pinned: the refusals AND the
 * deliberate non-refusals. A future author who "tightens" this by blocking
 * `log_call` breaks a test that explains why.
 *
 * # Which code path these assertions drive
 *
 * Real writes through the real engine: the shipped app booted through
 * `@objectstack/verify`'s handle, a sales rep scheduling against the people
 * they own. The guards run where every other hook runs — inside the engine's
 * write, before validation, with `ctx.api` reading as the caller — and a
 * refusal is the engine's own rejection of the write. That both guards are
 * body-only closures over nothing (a body reaching for an import would be a
 * `ReferenceError` once lowered) is the build's to refuse: `objectstack build`
 * lowers every registered hook through the platform's `extractHookBody`.
 *
 * On the SQL datasource. Until 18.0.0-next.0 this suite ran on `driver-memory`,
 * which hands back a column a row was never written with as ABSENT; that driver
 * now refuses every tenant-scoped call, and the maintainer's ruling on #2031
 * (「就应该在 sql 上测试，作废内存驱动的测试」) retires its legs. `contact_ok`
 * is still written without a `do_not_call` key, which is the shape a person
 * created without the flag has on the datasource the app runs on.
 */

type AnyRec = Record<string, any>;

// Both guards are registered (throws at load otherwise).
hookNamed('task_do_not_call_guard');
hookNamed('event_do_not_call_guard');

type Rec = Record<string, any>;

let verify: VerifyStack;
let rep: Person;
/** Person ids by fixture label. */
const person: Record<string, string> = {};

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@do-not-call.test', {
    name: 'DNC Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  const create = async (object: string, doc: Rec) =>
    String((await verify.hooks.run(object, 'insert', doc, { as: rep.token })).id);

  /**
   * People, as the driver hands them back — owned by the rep, who is the one
   * scheduling against them.
   *
   * `lead_ok` carries `do_not_call: false` and `contact_ok` OMITS the key
   * entirely — the two ways a person comes to be "not flagged": set false, or
   * never written. Both must pass, or the guard blocks every ordinary call in
   * the app.
   */
  person.account = await create('crm_account', { name: 'DNC Holdings' });
  person.lead_dnc = await create('crm_lead', {
    first_name: 'Dee', last_name: 'Flagged', company: 'DNC Holdings', email: 'dee@dnc.test', do_not_call: true,
  });
  person.lead_ok = await create('crm_lead', {
    first_name: 'Olly', last_name: 'Open', company: 'DNC Holdings', email: 'olly@dnc.test', do_not_call: false,
  });
  person.contact_dnc = await create('crm_contact', {
    first_name: 'Cass', last_name: 'Flagged', email: 'cass@dnc.test', crm_account: person.account, do_not_call: true,
  });
  person.contact_ok = await create('crm_contact', {
    first_name: 'Cole', last_name: 'Open', email: 'cole@dnc.test', crm_account: person.account,
  });
}, 120_000);

/**
 * Write a task / event as the rep. `previous` is the row an UPDATE edits: it is
 * written first (as the rep), so the guard sees it as the stored row.
 */
const write = async (object: string, input: Rec, previous?: Rec, event = 'beforeInsert') => {
  const resolve = (doc: Rec) => Object.fromEntries(
    Object.entries(doc).map(([k, v]) => [k, typeof v === 'string' && v in person ? person[v] : v]),
  );
  const base = { subject: 'Touch base', ...(object === 'crm_event' ? { start_datetime: '2030-03-01T09:00:00.000Z' } : {}) };
  if (event === 'beforeUpdate') {
    const { id: _ignored, ...prev } = previous ?? {};
    const stored = await verify.hooks.run(object, 'insert', { ...base, ...resolve(prev) }, { as: rep.token });
    const { id: _id, ...patch } = input;
    return verify.hooks.run(object, 'update', { id: stored.id, ...resolve(patch) }, { as: rep.token });
  }
  return verify.hooks.run(object, 'insert', { ...base, ...resolve(input) }, { as: rep.token });
};

const runTask = (input: Rec, previous?: Rec, event = 'beforeInsert') => write('crm_task', input, previous, event);
const runEvent = (input: Rec, previous?: Rec, event = 'beforeInsert') => write('crm_event', input, previous, event);

const FLAGGED_LEAD = 'lead_dnc';
const OK_LEAD = 'lead_ok';
const FLAGGED_CONTACT = 'contact_dnc';
const OK_CONTACT = 'contact_ok';

// ───────────────────────────────────────── the refusals, on both objects ──

describe('scheduling a phone touch against a Do Not Call person is refused', () => {
  it('refuses an open Call task on a flagged LEAD', async () => {
    await expect(
      runTask({ type: 'call', status: 'not_started', related_to_lead: FLAGGED_LEAD }),
    ).rejects.toThrow(/flagged Do Not Call/);
  });

  it('refuses an open Call task on a flagged CONTACT', async () => {
    await expect(
      runTask({ type: 'call', status: 'not_started', related_to_contact: FLAGGED_CONTACT }),
    ).rejects.toThrow(/flagged Do Not Call/);
  });

  it('refuses a planned Call event on a flagged LEAD', async () => {
    await expect(
      runEvent({ type: 'call', status: 'planned', related_to_lead: FLAGGED_LEAD }),
    ).rejects.toThrow(/flagged Do Not Call/);
  });

  it('refuses a planned Call event on a flagged CONTACT', async () => {
    await expect(
      runEvent({ type: 'call', status: 'planned', related_to_contact: FLAGGED_CONTACT }),
    ).rejects.toThrow(/flagged Do Not Call/);
  });

  /**
   * The two ways into a forbidden state that supply only ONE of the two keys.
   *
   * A guard reading `input` alone passes both: the first write never mentions
   * the parent, the second never mentions the type. Reading the EFFECTIVE value
   * (`input` falling back to `previous`) is what closes them, and it is the only
   * reason the guards carry an `effective()` helper rather than reading `input`.
   */
  it('refuses retyping an existing meeting task to Call under a flagged lead', async () => {
    await expect(
      runTask(
        { id: 't1', type: 'call' },
        { id: 't1', type: 'meeting', status: 'not_started', related_to_lead: FLAGGED_LEAD },
        'beforeUpdate',
      ),
    ).rejects.toThrow(/flagged Do Not Call/);
  });

  it('refuses re-parenting an existing Call task onto a flagged contact', async () => {
    await expect(
      runTask(
        { id: 't1', related_to_contact: FLAGGED_CONTACT },
        { id: 't1', type: 'call', status: 'not_started', related_to_contact: OK_CONTACT },
        'beforeUpdate',
      ),
    ).rejects.toThrow(/flagged Do Not Call/);
  });
});

// ─────────────────────────────── what the refusal exposes to a REST caller ──

describe('the shape of the refusal (repo issue #1075)', () => {
  /**
   * #1180 asked for `code` and `status` assertions on the rejection, and this
   * test used to answer that both were `undefined` — measured, not assumed, and
   * flagged as a tripwire that should go red the day #1075 landed. It did, and
   * this is the strengthened form the comment promised.
   *
   * The class chosen for Do Not Call is `prohibited` (`FORBIDDEN` / 403), not
   * one of the 409 conflict classes, and the distinction is the actionable part
   * for an integration: a 409 says "resolve the conflicting state and retry",
   * while a DNC flag is a compliance prohibition that must NOT be auto-retried.
   * The remedy sentence stays in the message, where a human reads it; the
   * status is what a machine branches on.
   *
   * The wording pins below are unchanged and stay in ADDITION to the envelope —
   * the phrasing is a real contract (#693 / #719), not a substitute for one.
   */
  it('carries a precise message AND the #1075 refusal envelope', async () => {
    const caught = await runTask({
      type: 'call',
      status: 'not_started',
      related_to_lead: FLAGGED_LEAD,
    }).then(
      () => null,
      (e: AnyRec) => e as AnyRec,
    );

    expect(caught, 'the write was expected to be refused').toBeTruthy();
    const err = caught as AnyRec;

    expect(String(err.message)).toMatch(/flagged Do Not Call/);
    // Names the remedy, not just the refusal — a rep who cannot act on the
    // message will clear the flag, which is the outcome the field exists to
    // prevent.
    expect(String(err.message)).toMatch(/Log a completed call|non-phone activity type/);

    // The envelope #1075 installed, read as a pair — a code without a status
    // maps to 500 / INTERNAL_ERROR, so asserting them together is what keeps a
    // half-applied envelope from passing.
    expect([err.code, err.status]).toEqual([
      REFUSAL_CODES.prohibited.code,
      REFUSAL_CODES.prohibited.status,
    ]);
  });
});

// ─────────────────────────────────── recording a call is NEVER refused ──

describe('recording a call that already happened stays reachable', () => {
  it('allows a COMPLETED Call task on a flagged lead', async () => {
    await expect(
      runTask({ type: 'call', status: 'completed', related_to_lead: FLAGGED_LEAD }),
    ).resolves.toBeTruthy();
  });

  it('allows a HELD Call event on a flagged contact — this is what log_call writes', async () => {
    await expect(
      runEvent({ type: 'call', status: 'held', related_to_contact: FLAGGED_CONTACT }),
    ).resolves.toBeTruthy();
  });

  /**
   * The judgment call of #1180, pinned against the metadata rather than
   * restated in prose: `log_call` writes `status: 'held'`, so the guard above
   * cannot catch it — and it carries no `visible:` predicate either. Both
   * halves are asserted, because either one alone could be "fixed" by a future
   * author without noticing the other.
   */
  it('leaves every log_call action ungated, on every object', () => {
    const actions: AnyRec[] = (stack as AnyRec).actions ?? [];
    const logCalls = actions.filter((a) => a.name === 'log_call');
    expect(logCalls.length, 'no log_call action is registered').toBeGreaterThan(0);
    for (const a of logCalls) {
      expect(a.visible, `log_call on ${a.objectName} acquired a visibility gate`).toBeUndefined();
      expect(String(a.body?.source)).toContain("const EVENT_STATUS = \"held\"");
    }
  });
});

// ───────────────────────────────────────── the flag is about the PHONE ──

describe('do_not_call does not widen into do_not_contact', () => {
  it('allows a Meeting task on a flagged lead', async () => {
    await expect(
      runTask({ type: 'meeting', status: 'not_started', related_to_lead: FLAGGED_LEAD }),
    ).resolves.toBeTruthy();
  });

  it('allows an Email task on a flagged contact — that is email_opt_out\'s promise', async () => {
    await expect(
      runTask({ type: 'email', status: 'not_started', related_to_contact: FLAGGED_CONTACT }),
    ).resolves.toBeTruthy();
  });

  /**
   * `schedule_meeting` hardcodes `type: 'meeting'` (not a user choice), so a
   * planned meeting is out of the guard's reach BY CONSTRUCTION, not by
   * oversight. A person who will not take calls may still be met in person or
   * over video. Pinned so a later "consistency" pass cannot quietly widen the
   * field's meaning.
   */
  it('allows a planned Meeting event on a flagged lead, and schedule_meeting still books one', async () => {
    await expect(
      runEvent({ type: 'meeting', status: 'planned', related_to_lead: FLAGGED_LEAD }),
    ).resolves.toBeTruthy();

    const actions: AnyRec[] = (stack as AnyRec).actions ?? [];
    const scheduleMeetings = actions.filter((a) => a.name === 'schedule_meeting');
    expect(scheduleMeetings.length).toBeGreaterThan(0);
    for (const a of scheduleMeetings) {
      expect(String(a.body?.source)).toContain('const EVENT_TYPE = "meeting"');
    }
  });
});

// ───────────────────────────────────────── an unflagged person is untouched ──

describe('an unflagged person is unaffected', () => {
  it('allows an open Call task on a lead with do_not_call: false', async () => {
    await expect(
      runTask({ type: 'call', status: 'not_started', related_to_lead: OK_LEAD }),
    ).resolves.toBeTruthy();
  });

  it('allows an open Call task on a contact whose do_not_call was never written', async () => {
    await expect(
      runTask({ type: 'call', status: 'not_started', related_to_contact: OK_CONTACT }),
    ).resolves.toBeTruthy();
  });

  it('allows a Call task parented to a non-person (an account), reading nothing', async () => {
    // `do_not_call` lives on people only; an account parent must not cost a
    // read of either person object. Observed on the real engine's own `find`.
    //
    // The engine is the whole kernel's, so a spy on it also sees reads this
    // write did not cause: work still settling from the boot or from an
    // earlier case (CI shard 8 caught one `crm_contact` read landing in this
    // window, on 19.1.0 and on main). Only the reads made inside this write's
    // own async context are counted: the write runs under a marker, and a
    // read counts when the marker is in scope where the engine is called.
    const ql = verify.kernel.getService<Rec>('objectql');
    const thisWrite = new AsyncLocalStorage<true>();
    const ours: Array<[unknown, ...unknown[]]> = [];
    const original = ql.find;
    const finds = vi.spyOn(ql, 'find').mockImplementation(function (this: unknown, ...args: any[]) {
      if (thisWrite.getStore()) ours.push(args as [unknown, ...unknown[]]);
      return original.apply(this, args);
    });
    try {
      await expect(
        thisWrite.run(true, () => runTask({ type: 'call', status: 'not_started', related_to_account: 'account' })),
      ).resolves.toBeTruthy();
      const personReads = ours.filter(([object]) => object === 'crm_lead' || object === 'crm_contact');
      expect(personReads, 'the guard read a person for a task that names none').toHaveLength(0);
      expect(ours.length, 'the spy saw no engine read caused by the write — it is not watching the write').toBeGreaterThan(0);
    } finally {
      finds.mockRestore();
    }
  });
});

// ─────────────────────────── the entry point the card named reaches the guard ──

describe('the schedule_followup screen flow is covered by the task guard', () => {
  /**
   * The card asked whether the phone OPTION could be gated in the follow-up
   * screen instead. It cannot: a screen field's `options` are static metadata
   * (`crm_task.type`'s own options, projected), evaluated with no record in scope, so
   * there is no expression in which "hide Call for THIS lead" can be written.
   * Refusing at the point the phone type is chosen is what the metadata can
   * express — and it costs the flow no change at all, because the flow reaches
   * `crm_task` through the same write the guard sits on.
   *
   * This pins the linkage, so a refactor that moved the flow off `crm_task`
   * (or stopped forwarding the picked type) would surface here rather than
   * silently reopening the hole.
   */
  it('creates a crm_task carrying the user-picked activity type', () => {
    const create = ScheduleFollowUpFlow.nodes.find((n) => n.id === 'create_task') as AnyRec;
    expect(create).toBeTruthy();
    expect(create.config.objectName).toBe('crm_task');
    expect(create.config.fields.type).toEqual(cel`has(vars.activityType) ? activityType : null`);

    const screen = ScheduleFollowUpFlow.nodes.find((n) => n.id === 'screen_1') as AnyRec;
    const typeField = screen.config.fields.find((f: AnyRec) => f.name === 'activityType');
    expect(
      typeField.options.some((o: AnyRec) => o.value === 'call'),
      'the follow-up screen no longer offers Call — this guard may be dead',
    ).toBe(true);
  });
});
