// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { CaseEscalationFlow } from '../src/service/flows/case-escalation.flow';
import { ContactWelcomeFlow } from '../src/sales/flows/contact-welcome.flow';
import { LeadAssignmentFlow } from '../src/sales/flows/lead-assignment.flow';
import { OpportunityApprovalFlow } from '../src/sales/flows/opportunity-approval.flow';
import { TimesheetApprovalFlow } from '../src/psa/flows/submission-approval.flow';
import { ExpenseRequestApprovalFlow } from '../src/expense/flows/expense-request-approval.flow';
import { ExpenseRequestProjectApprovalFlow } from '../src/psa/flows/expense-request-project-approval.flow';
import { allFlows } from '../objectstack.composition';
import {
  hotcrmStack, signUpPerson, guestInsert, systemUpdate, flowRuns, notificationsTo, runRecordFlow, conditionHolds,
  saveProbeFlow, deleteProbeFlow, submitDealForApproval,
  type Person,
} from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Runtime tests for the RECORD-CHANGE flows.
 *
 * The interesting logic in these lives in the start `condition` — a bare CEL
 * expression the engine wraps and evaluates against `record` / `previous`.
 * Nearly every comment in these flow files documents a re-fire loop or a
 * phantom-recipient bug that shipped, and every one of those was invisible to
 * `os validate` and to the metadata-contract tests, which can only see that a
 * condition string exists.
 *
 * These run on the shipped app booted by `@objectstack/verify`: a person's (or
 * the system's) real write fires the bound flow, and what comes out the other
 * side is read where the platform puts it — the record, the notification
 * outbox (`notificationsTo`, one row per addressed recipient), and the run
 * history (`flowRuns`; a flow whose start condition does not hold records no
 * run at all). Where no write can produce the record shape a case is about,
 * the flow is handed that record directly (`runRecordFlow`) and the case says
 * why.
 */

let verify: VerifyStack;
let admin: string;
let rep: Person;
let agent: Person;
let accountId: string;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@flow-record-change.test', {
    name: 'Record Change Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  // Service grants, but NOT on the `crm_service_agent` rota: a case the agent
  // opens stays the agent's (`case_intake_assignment` hands ownerless cases
  // to the rota).
  agent = await signUpPerson(verify, 'agent@flow-record-change.test', {
    name: 'Record Change Agent', permissionSets: ['service_agent'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Record Change Co', owner_id: rep.id }]);
  accountId = String(account!.id);
}, 120_000);

const as = (who: Person) => ({ as: who.token });

/** The notifications of `topic` addressed to `userId` about the record at `url`. */
const notified = async (userId: string, topic: string, url: string) =>
  (await notificationsTo(verify, userId, topic)).filter((n) => n.payload?.actionUrl === url);

/**
 * The runs of `flow` for the record `id`, once the first history row has
 * landed. The engine writes a finished run's row after the run returns (its
 * `recordTerminal` write is not awaited), so a read straight after the write
 * that fired the flow can come back empty — measured on a guest web-to-lead
 * insert (#2060 item 6). For a case that asserts on the run itself.
 */
const landedRuns = (flow: string, id: string) => vi.waitFor(async () => {
  const rows = await flowRuns(verify, flow, id);
  expect(rows.length, `no ${flow} run recorded for ${id}`).toBeGreaterThan(0);
  return rows;
}, { timeout: 10_000, interval: 50 });

describe('opportunity_won_alert — start condition', () => {
  /**
   * The rep's open deal. A deal of $100K or more is seeded with its large-deal
   * approval already landed (`approval_status: 'approved'`): a save on one
   * still awaiting approval would open a request and lock it.
   */
  const deal = async (amount = 250_000): Promise<Rec> => {
    const [opp] = await verify.seed('crm_opportunity', [{
      name: `Big Deal ${++k}`, amount, stage: 'negotiation', close_date: '2030-06-30',
      approval_status: amount >= 100_000 ? 'approved' : 'not_required', crm_account: accountId, owner_id: rep.id,
    }]);
    return opp!;
  };
  const close = (opp: Rec, stage: 'closed_won' | 'closed_lost') =>
    verify.hooks.run('crm_opportunity', 'update', stage === 'closed_won'
      ? { id: opp.id, stage, win_reason: 'better_price' }
      : { id: opp.id, stage, loss_reason: 'competitor' }, as(rep));
  const alerts = (opp: Rec) => notified(rep.id, 'large_deal_won', `/crm_opportunity/${opp.id}`);

  it('fires on the TRANSITION into closed_won at or above $100K', async () => {
    const opp = await deal();
    await close(opp, 'closed_won');
    expect(await alerts(opp)).toHaveLength(1);
  });

  it('does NOT re-fire on a later edit of an already-won deal', async () => {
    // Without the `previous.stage` guard every subsequent edit of a won deal
    // (owner claims, approval stamps, description tweaks) re-sent the blast.
    const opp = await deal();
    await close(opp, 'closed_won');
    await verify.hooks.run('crm_opportunity', 'update', { id: opp.id, description: 'PO received' }, as(rep));
    expect(await alerts(opp), 'only the close itself').toHaveLength(1);
  });

  it('fires at EXACTLY the $100K threshold (#1087)', async () => {
    // The boundary case this flow used to miss. It cut at `>` while both
    // sharing rules cut at `>=`, so a deal at exactly $100,000 was shared with
    // leadership as a large deal and then closed without the large-deal alert.
    // Asserted against the engine, not against the condition string, because
    // the string is what the parity test reads — this is the behaviour.
    const opp = await deal(100_000);
    await close(opp, 'closed_won');
    expect(await alerts(opp), 'a deal at exactly $100,000 must alert on win').toHaveLength(1);
  });

  it('ignores deals below the $100K threshold', async () => {
    for (const amount of [99_999, 50_000]) {
      const opp = await deal(amount);
      await close(opp, 'closed_won');
      expect(await alerts(opp), `amount ${amount} should not alert`).toHaveLength(0);
    }
  });

  it('ignores deals that did not close won', async () => {
    const opp = await deal();
    await close(opp, 'closed_lost');
    expect(await alerts(opp)).toHaveLength(0);
  });

  it('notifies the owner without dot-walking the manager lookup', async () => {
    const opp = await deal();
    await close(opp, 'closed_won');

    const [alert, ...more] = await alerts(opp);
    expect(more).toHaveLength(0);
    expect(alert, 'the owner was not alerted').toBeDefined();
    // `{record.owner_id.manager}` interpolates to the literal "undefined" and the
    // message goes to a phantom user.
    expect(JSON.stringify(alert), 'a template dot-walked a lookup').not.toContain('undefined');
    expect(String(alert!.payload.templateData.name)).toContain(opp.name);
  });

  /**
   * The amount reads the way the record and the list show it (#2193). The
   * template's `{{amount}}` hole printed the raw value, "closed at 1200000";
   * it now goes through the renderer's `number:2` formatter, in the
   * recipient's locale. Read off the inbox row the dispatcher writes, which is
   * the text the bell panel shows; the row lands after the run, hence the wait.
   */
  it('shows the won amount formatted in the inbox, not the raw value (#2193)', async () => {
    const opp = await deal(1_200_000);
    await close(opp, 'closed_won');
    const row = await vi.waitFor(async () => {
      const rows = (await verify.rows('sys_inbox_message', { user_id: rep.id, topic: 'large_deal_won' }))
        .filter((r) => r.action_url === `/crm_opportunity/${opp.id}`);
      expect(rows, 'no inbox row for the won deal yet').toHaveLength(1);
      return rows[0]!;
    }, { timeout: 15_000, interval: 100 });
    expect(String(row.body_md)).toContain(`${opp.name} closed at 1,200,000.00.`);
    expect(String(row.body_md), 'the raw amount leaked through').not.toContain('1200000');
  });

  /**
   * Every locale pack carries the formatted hole, each in its own number
   * convention. Rendered through the booted email service, the renderer the
   * inbox and the email channel both call.
   */
  it('formats the won amount in every locale pack (#2193)', async () => {
    const email = verify.kernel.getService<Rec>('email');
    const expected: Record<string, string> = {
      'en-US': '1,200,000.00', 'zh-CN': '1,200,000.00', 'ja-JP': '1,200,000.00', 'es-ES': '1.200.000,00',
    };
    for (const [locale, amount] of Object.entries(expected)) {
      const rendered = await email.renderTemplate({
        template: 'crm.large_deal_won', data: { name: 'Wayne Enterprise License', amount: '1200000' }, locale,
      });
      expect(rendered.text, `${locale} pack`).toContain(amount);
      expect(rendered.text, `${locale} pack leaked the raw amount`).not.toContain('1200000');
    }
  });
});

describe('case_escalation — start condition', () => {
  /** A case the agent opened and works, at `priority`. */
  const openCase = (priority = 'medium', over: Rec = {}): Promise<Rec> =>
    verify.hooks.run('crm_case', 'insert', {
      subject: `Server down ${++k}`, description: 'It is down.', crm_account: accountId,
      status: 'new', priority, ...over,
    }, as(agent));
  const raise = (kase: Rec) =>
    verify.hooks.run('crm_case', 'update', { id: kase.id, priority: 'critical' }, as(agent));
  const runs = (kase: Rec) => flowRuns(verify, 'case_escalation', kase.id);

  it('fires for a fresh critical case', async () => {
    const kase = await openCase();
    await raise(kase);
    // The history row lands a moment after the write returns (objectstack#37742).
    expect(await landedRuns('case_escalation', kase.id)).toHaveLength(1);
  });

  it('does not re-fire once escalated_date is stamped', async () => {
    // The flow's own escalation write re-triggers record-after-update. The
    // guard must NOT be the `is_escalated` boolean: on SQLite/libsql a boolean
    // persists as integer 1, so `is_escalated != true` is `1 != true` = true
    // and the flow loops forever (it wedged a first-boot seed).
    const kase = await openCase();
    await raise(kase);
    const [escalated] = await verify.rows('crm_case', { id: kase.id });
    expect(escalated!.escalated_date, 'the escalation stamped nothing').toBeTruthy();
    await verify.hooks.run('crm_case', 'update', { id: kase.id, description: 'Still down.' }, as(agent));
    expect(await runs(kase), 'the flow re-fired on its own write or a later edit').toHaveLength(1);
  });

  it('does not re-escalate a case that is being resolved or closed', async () => {
    // Observed live: close_case wrote status "closed" and this flow immediately
    // rewrote it back to "escalated".
    for (const status of ['resolved', 'closed', 'escalated']) {
      const kase = await openCase();
      await systemUpdate(verify, 'crm_case', {
        id: kase.id, status, ...(status === 'escalated' ? {} : { resolution: 'Fixed the cable.' }),
      });
      await systemUpdate(verify, 'crm_case', { id: kase.id, priority: 'critical' });
      expect(await runs(kase), `status ${status} must not escalate`).toHaveLength(0);
    }
  });

  it('ignores non-critical cases', async () => {
    for (const priority of ['low', 'medium', 'high']) {
      const kase = await openCase(priority);
      await verify.hooks.run('crm_case', 'update', { id: kase.id, description: 'An edit.' }, as(agent));
      expect(await runs(kase), `priority ${priority} must not escalate`).toHaveLength(0);
    }
  });

  it('flags the case with the reason its validation rule requires', async () => {
    const kase = await openCase();
    await raise(kase);

    const [updated] = await verify.rows('crm_case', { id: kase.id });
    expect(Boolean(updated!.is_escalated)).toBe(true);
    expect(updated!.status).toBe('escalated');
    // `escalation_reason` must accompany `is_escalated` — the object's
    // `escalation_reason_required` validation rejects the write otherwise,
    // which silently aborted this flow until it was supplied.
    expect(updated!.escalation_reason, 'missing reason ⇒ the write is rejected').toBeTruthy();
    expect(updated!.escalated_date).toBeTruthy();
  });

  it('creates no task of its own — the status hook owns escalation tasks', async () => {
    // A task node here produced duplicate, disagreeing tasks (case owner/high
    // vs account owner/urgent) per escalation. On the real engine the status
    // hook (`case_status_side_effects`) does write the escalation task, so the
    // case ends with exactly ONE — and the flow's own run wrote none.
    const kase = await openCase();
    await raise(kase);
    const [run] = await landedRuns('case_escalation', kase.id);
    expect(
      (run!.summary?.nodes ?? []).filter((n: Rec) => n.nodeType === 'create_record'),
      'case_escalation ran a create node',
    ).toHaveLength(0);
    const tasks = await vi.waitFor(async () => {
      const rows = await verify.rows('crm_task', { related_to_case: kase.id });
      expect(rows.length, 'the status hook wrote no escalation task').toBeGreaterThan(0);
      return rows;
    }, { timeout: 10_000, interval: 50 });
    expect(tasks, 'more than one escalation task').toHaveLength(1);
  });
});

describe('contact_welcome — start condition', () => {
  const create = (over: Rec = {}): Promise<Rec> =>
    verify.hooks.run('crm_contact', 'insert', {
      first_name: 'Ada', last_name: `Lovelace ${++k}`, email: `ada${k}@flow-record-change.test`,
      crm_account: accountId, email_opt_out: false, ...over,
    }, as(rep));
  const prompts = (contact: Rec) => notified(rep.id, 'contact_welcome', `/crm_contact/${contact.id}`);

  it('fires for an owned contact who has not opted out', async () => {
    const contact = await create();
    expect(await prompts(contact)).toHaveLength(1);
  });

  it('respects email_opt_out', async () => {
    const contact = await create({ email_opt_out: true });
    expect(await prompts(contact)).toHaveLength(0);
  });

  it('skips ownerless contacts (nobody to prompt)', async () => {
    // No write produces one: a person's insert that leaves `owner_id` empty is
    // stamped with its creator. So the flow is handed the ownerless record
    // itself, and the engine answers with its own verdict on the start
    // condition.
    const stamped = await create({ owner_id: null });
    expect(stamped.owner_id, 'a person’s ownerless contact was left ownerless').toBe(rep.id);
    const result = await runRecordFlow(verify, 'contact_welcome', 'crm_contact', {
      id: `ownerless_${++k}`, first_name: 'Ada', last_name: 'Lovelace', owner_id: null, email_opt_out: false,
    });
    expect(result.output).toEqual({ skipped: true, reason: 'condition_not_met' });
  });

  it('addresses the prompt to the owner with a resolved name', async () => {
    const contact = await create({ last_name: 'Lovelace' });
    const [prompt, ...more] = await prompts(contact);
    expect(more).toHaveLength(0);
    expect(prompt, 'the owner was not prompted').toBeDefined();
    expect(String(prompt!.payload.templateData.first_name)).toContain('Ada');
    expect(String(prompt!.payload.templateData.last_name)).toContain('Lovelace');
  });
});

describe('task_urgent_alert — start condition', () => {
  const create = (over: Rec = {}): Promise<Rec> =>
    verify.hooks.run('crm_task', 'insert', {
      subject: `Fix outage ${++k}`, priority: 'urgent', status: 'not_started', ...over,
    }, as(rep));
  const alerts = (task: Rec) => notified(rep.id, 'urgent_task', `/crm_task/${task.id}`);

  it('fires for a new urgent, incomplete task', async () => {
    const task = await create();
    expect(await alerts(task)).toHaveLength(1);
  });

  it('gates on the status enum, not the is_completed boolean', async () => {
    // On SQLite/libsql booleans persist as integer 1, so `is_completed != true`
    // is `1 != true` = always true and the guard never trips.
    const task = await create({ status: 'completed' });
    expect(Boolean(task.is_completed), 'the completed task is not flagged completed').toBe(true);
    expect(await alerts(task)).toHaveLength(0);
  });

  it('ignores non-urgent tasks', async () => {
    for (const priority of ['low', 'normal', 'high']) {
      const task = await create({ priority });
      expect(await alerts(task), `priority ${priority} must not alert`).toHaveLength(0);
    }
  });

  it('alerts the owner at warning severity', async () => {
    const task = await create({ subject: 'Fix outage' });
    const [alert, ...more] = await alerts(task);
    expect(more).toHaveLength(0);
    expect(alert, 'the owner was not alerted').toBeDefined();
    expect(alert!.payload.severity).toBe('warning');
    expect(String(alert!.payload.templateData.subject)).toContain('Fix outage');
  });
});

describe('lead_assignment — hot-lead SLA routing', () => {
  // Each lead is one the administrator logs in the rep's name: a standard lead
  // the rep wrote for themselves alerts nobody (#2073 item 7, the describe
  // below), so both branches are read off a lead someone else assigned.
  const create = (rating: number): Promise<Rec> =>
    verify.hooks.run('crm_lead', 'insert', {
      first_name: 'Ada', last_name: `Lead ${++k}`, company: `Acme ${k}`,
      email: `lead${k}@flow-record-change.test`, rating, owner_id: rep.id,
    }, { as: admin });
  const alerts = (lead: Rec) => notified(rep.id, 'lead_routing', `/crm_lead/${lead.id}`);

  /**
   * Both branch guards assert the population this flow actually writes.
   *
   * They read `h.notifications.length + h.store.crm_task.length` until #1772 —
   * a sum over two populations, which proves NEITHER is non-empty. That shape
   * is worth naming, because it is what an author reaches for when they are
   * already thinking about vacuity: it looks like it covers both walks below
   * and covers neither.
   *
   * Here the disjunct that can never contribute is the task half:
   * `lead_assignment` authors `update_record` (the SLA date stamp on the lead)
   * and `notify`, and NO `create_record` node at all, so `h.store.crm_task`
   * cannot receive a row from this flow on any input. Its "SLA" is a
   * `next_followup_date` value, never a task row.
   *
   * Measured, both legs in the same file and command: with edge `e4`
   * retargeted from `notify_hot` to `end` (the hot lead loses its alert) and
   * one pre-existing `crm_task` row seeded into the store, the sum form stayed
   * GREEN — the seeded row alone satisfied it while the alert was gone.
   */
  it('routes a hot lead (rating ≥ 4) down the accelerated SLA branch', async () => {
    const lead = await create(5);
    expect((await alerts(lead)).length, 'hot lead produced no follow-up alert').toBeGreaterThan(0);
  });

  it('routes a cold lead down the standard branch', async () => {
    const lead = await create(1);
    expect((await alerts(lead)).length, 'cold lead produced no follow-up alert').toBeGreaterThan(0);
  });

  it('renders both SLA branch alerts with no field left as the literal "undefined"', async () => {
    for (const rating of [5, 1]) {
      const lead = await create(rating);
      const sent = await alerts(lead);
      expect(sent.length, `rating ${rating} sent nothing`).toBeGreaterThan(0);
      for (const n of sent) {
        expect(JSON.stringify(n), `rating ${rating} notification dot-walked a lookup`)
          .not.toContain('undefined');
      }
    }
  });
});

/**
 * Who the routing alert reaches (#2073 item 7).
 *
 * A write that carries a user is stamped with that user as owner, so before
 * the creator test on edge `e10` every lead a rep created alerted that same rep
 * "New lead to assign … is awaiting assignment" — measured on the 2026-10-12
 * hosted pass for a form lead (owner = the rep) and an API lead with no owner,
 * and re-measured on 18.0.0-next.5 through the doors below (the hot path and
 * the web form sent the same assigner wording to the owner).
 * The standard alert is now the assignment notice: it goes to an owner someone
 * ELSE put the lead with (the round-robin, a colleague), and a person's own
 * standard lead sends nothing. The hot alert is the 24h follow-up SLA and still
 * reaches the owner of their own hot lead (the flow's header says why).
 *
 * Each lead is written through a door a person uses — the data API as the rep
 * (the create form posts there), the anonymous web form — and every alert this
 * flow sent about it is read, to anyone, on any channel. The empty answers are
 * read after the run has landed and passed its notify node over, so "nobody"
 * is a verdict, not a race.
 */
describe('lead_assignment — who the routing alert reaches (#2073 item 7)', () => {
  type Sent = { to: string; channel: string; template: string };
  /** Every routing alert sent about lead `id`, to anyone, on any channel. */
  const sentAbout = async (id: string): Promise<Sent[]> =>
    (await verify.rows('sys_notification_delivery', { topic: 'lead_routing' }))
      .filter((n) => n.payload?.actionUrl === `/crm_lead/${id}`)
      .map((n) => ({ to: String(n.recipient_id), channel: String(n.channel), template: String(n.payload?.template) }))
      .sort((a, b) => a.channel.localeCompare(b.channel));
  /** POST /data/crm_lead as `token`; the new lead's id. */
  const post = async (token: string, lead: Rec): Promise<string> => {
    const res = await verify.apiAs(token, 'POST', '/data/crm_lead', {
      first_name: 'Ada', last_name: `Routed ${++k}`, company: `Routed Co ${k}`,
      email: `routed${k}@flow-record-change.test`, ...lead,
    });
    expect(res.status, 'the lead was not created').toBe(201);
    return String(((await res.json()) as Rec).id);
  };
  /** The lead's one finished run, and the status of `notify` in it. */
  const ranPast = async (id: string, notify: string) => {
    const [run, ...more] = await landedRuns('lead_assignment', id);
    expect(more).toHaveLength(0);
    expect(run?.status).toBe('completed');
    return (run?.summary?.nodes ?? []).find((n: Rec) => n.nodeId === notify)?.status;
  };

  it('a rep’s own lead from the create form (owner = the rep) alerts nobody', async () => {
    const id = await post(rep.token, { owner_id: rep.id, rating: 2 });
    expect(await ranPast(id, 'notify_std'), 'notify_std was not passed over').toBe('skipped');
    const [stored] = await verify.rows('crm_lead', { id });
    expect(stored!.next_followup_date, 'the SLA stamp did not land').toBeTruthy();
    expect(await sentAbout(id), 'the rep was alerted about a lead they created').toEqual([]);
  }, 30_000);

  it('a rep’s own lead through the API with no owner (stamped the rep’s) alerts nobody', async () => {
    const id = await post(rep.token, { rating: 2 });
    const [stored] = await verify.rows('crm_lead', { id });
    expect(stored!.owner_id, 'not the creator-stamped lead this case is about').toBe(rep.id);
    expect(await ranPast(id, 'notify_std'), 'notify_std was not passed over').toBe('skipped');
    expect(await sentAbout(id), 'the rep was alerted about a lead they created').toEqual([]);
  }, 30_000);

  it('a web-to-lead lead alerts the rep the round-robin gave it to, with the assignment notice', async () => {
    const res = await verify.api('/forms/contact-us/submit', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ first_name: 'Ada', last_name: `Web ${++k}`, email: `web${k}@flow-record-change.test`, company: 'Web Co', description: 'Please call.' }),
    });
    expect(res.status).toBe(201);
    const id = String(((await res.json()) as Rec).id);
    await ranPast(id, 'notify_std');
    const [stored] = await verify.rows('crm_lead', { id });
    expect(stored!.owner_id, 'the web lead was not routed to the rep').toBe(rep.id);
    expect(stored!.rating, 'not the standard lead this case is about').toBeLessThan(4);
    expect(await sentAbout(id)).toEqual([{ to: rep.id, channel: 'inbox', template: 'crm.lead_routing_new' }]);
  }, 30_000);

  it('a lead a colleague logs in the rep’s name alerts the rep, not the colleague', async () => {
    const id = await post(admin, { owner_id: rep.id, rating: 2 });
    await ranPast(id, 'notify_std');
    expect(await sentAbout(id)).toEqual([{ to: rep.id, channel: 'inbox', template: 'crm.lead_routing_new' }]);
  }, 30_000);

  it('a rep’s own HOT lead still alerts the rep: the 24h follow-up SLA, inbox and email', async () => {
    const id = await post(rep.token, { rating: 5 });
    await ranPast(id, 'notify_hot');
    expect(await sentAbout(id)).toEqual([
      { to: rep.id, channel: 'email', template: 'crm.lead_routing_hot' },
      { to: rep.id, channel: 'inbox', template: 'crm.lead_routing_hot' },
    ]);
  }, 30_000);
});

/**
 * A lead with NO owner (#2060 item 6).
 *
 * Web-to-lead lands ownerless — parked in the `lead_intake` queue — whenever
 * `lead_intake_assignment` finds nobody holding `crm_sales_rep` (or its pool read
 * fails; the platform reads it as a system step, so the form's own grant does
 * not decide it), and a seed or integration write carries whatever owner it was given. The SLA stamp
 * is the routing decision about the lead and lands either way; the alert has
 * nobody to go to. `notify` refuses an audience that evaluates to nothing, so
 * without the owner gates the run FAILED at the notify node after the stamp
 * (measured on 18.0.0-next.0: "notify: at least one recipient is required …
 * `record.owner_id`").
 *
 * The lead is written through the system's seed door (no owner stamp, no flow
 * fired) and handed to the flow the way the trigger hands it a write, so the
 * case does not depend on how intake left it ownerless. Both shapes the
 * trigger can hand over are run: `owner_id: null` (a SQL driver, the public
 * form door) and the key ABSENT (driver-memory / driver-mongodb store only the
 * columns a row was written with). An OWNED lead still alerting its owner, on
 * both branches, is the describe above and the integration-written case below.
 */
describe('lead_assignment — a lead with no owner (#2060)', () => {
  const CASES = [
    { rating: 5, notify: 'notify_hot', owner: 'null' },
    { rating: 5, notify: 'notify_hot', owner: 'absent' },
    { rating: 1, notify: 'notify_std', owner: 'null' },
    { rating: 1, notify: 'notify_std', owner: 'absent' },
  ] as const;

  it.each(CASES)('rating $rating, owner_id $owner: the SLA lands, $notify is passed over, the run completes', async ({ rating, notify, owner }) => {
    const [seeded] = await verify.seed('crm_lead', [{
      first_name: 'Ada', last_name: `Ownerless ${++k}`, company: `Ownerless Co ${k}`,
      email: `ownerless${k}@flow-record-change.test`, rating,
    }]);
    const id = String(seeded!.id);
    const [held] = await verify.rows('crm_lead', { id });
    const { owner_id: _owner, ...unowned } = held!;
    const record = owner === 'null' ? { ...unowned, owner_id: null } : unowned;

    const result = await runRecordFlow(verify, 'lead_assignment', 'crm_lead', record);
    expect(result.success, `the run failed on a lead with no owner: ${String(result.error ?? '')}`).toBe(true);

    const [stored] = await verify.rows('crm_lead', { id });
    expect(stored!.next_followup_date, 'the SLA stamp did not land').toBeTruthy();

    const [run, ...more] = await landedRuns('lead_assignment', id);
    expect(more).toHaveLength(0);
    expect(run?.status).toBe('completed');
    const step = (run?.summary?.nodes ?? []).find((n: Rec) => n.nodeId === notify);
    expect(step?.status, `${notify} was not passed over`).toBe('skipped');

    const sent = (await verify.rows('sys_notification_delivery', { topic: 'lead_routing' }))
      .filter((n) => n.payload?.actionUrl === `/crm_lead/${id}`);
    expect(sent, 'an alert went out for a lead with no owner').toHaveLength(0);
  });
});

describe('opportunity_approval — start condition', () => {
  const startCondition = (OpportunityApprovalFlow.nodes as Rec[])
    .find((n) => n.id === 'start')?.config?.condition;

  it('declares a start condition that gates on the approval-worthy transition', () => {
    // Accepts either authoring form: a bare string (which the engine wraps
    // into a CEL envelope for START conditions) or an explicit
    // `{ dialect, source }` envelope. Pinning `typeof === 'string'` made this
    // fail the moment the flow was legitimately converted to the envelope
    // form — it was asserting the notation, not the thing that matters, which
    // is that a gate exists and carries an expression at all.
    const source =
      typeof startCondition === 'string'
        ? startCondition
        : (startCondition as { source?: unknown } | undefined)?.source;
    expect(
      typeof source === 'string' && source.length > 0,
      `opportunity_approval lost its start condition (got ${JSON.stringify(startCondition)})`,
    ).toBe(true);
  });

  it('does not re-enter for an opportunity already pending approval', async () => {
    // The flow writes `approval_status`, which re-triggers the update half of
    // its own `record-after-write` binding; without a guard it re-enters for
    // the same record (the engine logs "flow re-entered for the same record
    // while still running"). A large deal the rep creates enters approval on
    // insert, and the pending stamp that write lands must not open a second
    // request through the update half.
    // Since hotcrm#3206 the deal enters approval when the rep presses Submit
    // for Approval, not on the insert.
    const opp = await verify.hooks.run('crm_opportunity', 'insert', {
      name: `Pending Deal ${++k}`, amount: 750_000, stage: 'needs_analysis', close_date: '2030-06-30',
      crm_account: accountId,
    }, as(rep));
    await submitDealForApproval(verify, String(opp.id), rep.token);
    const [stored] = await verify.rows('crm_opportunity', { id: opp.id });
    expect(stored!.approval_status).toBe('pending');
    expect(await flowRuns(verify, 'opportunity_approval', opp.id), 'one run: the submission, and no re-entry').toHaveLength(1);
    // Since hotcrm#2842 the write-back re-fires the SAME flow while its run is
    // still open, where the engine's own re-entry guard would also swallow it.
    // So the run count alone no longer shows the CONDITION refused it: the
    // update half's verdict on that write is asserted directly.
    expect(conditionHolds(verify, startCondition, {
      record: { ...stored, approval_requested: true, approval_status: 'pending' },
      previous: { ...stored, approval_requested: true, approval_status: 'not_required' },
    }), 'the pending stamp satisfies the start condition').toBe(false);
  });

  describe('the large-deal line is inclusive (#1087)', () => {
    // The governance half of the card's truth table, measured through the
    // engine. The parity test reads the operator out of the shipped condition
    // string; this asserts what that operator DOES, on both halves of the one
    // `record-after-write` flow — a deal born at exactly $100,000 has to enter
    // approval for the same reason one edited up to it does.
    /**
     * A rep's open deal at `amount`, edited up to it (update run) or born at
     * it (insert run), then submitted with Submit for Approval (hotcrm#3206).
     * Under the line the button refuses (`submit_under_line`), so nothing runs.
     */
    const submitted = async (id: string): Promise<string> => {
      await submitDealForApproval(verify, id, rep.token).catch((e: Rec) => {
        expect(e.code, 'only the under-the-line refusal is expected').toBe('VALIDATION_FAILED');
      });
      return id;
    };
    const GATES = [
      ['update run', 'opportunity_approval', async (amount: number) => {
        const [opp] = await verify.seed('crm_opportunity', [{
          name: `Edited Deal ${++k}`, amount: 50_000, stage: 'negotiation', close_date: '2030-06-30',
          crm_account: accountId, owner_id: rep.id,
        }]);
        await verify.hooks.run('crm_opportunity', 'update', { id: opp!.id, amount }, as(rep));
        return submitted(String(opp!.id));
      }],
      ['insert run', 'opportunity_approval', async (amount: number) => submitted(String((
        await verify.hooks.run('crm_opportunity', 'insert', {
          name: `Born Deal ${++k}`, amount, stage: 'needs_analysis', close_date: '2030-06-30', crm_account: accountId,
        }, as(rep))
      ).id))],
    ] as const;

    // No `$` in these titles: vitest reads `$name` in an `it.each` template as
    // an object-property interpolation, so `$100,000` renders as
    // "undefined,000" and the failure names an amount nobody wrote.
    it.each(GATES)('%s routes a deal at EXACTLY 100,000 for approval', async (_label, flow, write) => {
      const id = await write(100_000);
      expect(await flowRuns(verify, flow, id)).toHaveLength(1);
      const [stored] = await verify.rows('crm_opportunity', { id });
      expect(stored!.approval_status).toBe('pending');
    });

    it.each(GATES)('%s leaves 99,999 alone', async (_label, flow, write) => {
      const id = await write(99_999);
      expect(await flowRuns(verify, flow, id)).toHaveLength(0);
    });
  });
});

/**
 * One flow per rule, for the insert AND the update (hotcrm#2842).
 *
 * Five rules were once a pair each: an afterUpdate flow and an `_on_create`
 * twin spreading it, because a record-change flow then bound exactly one hook
 * event. `record-after-write` binds both in one flow, so each rule is one flow
 * again, with one name, one run history and one set of translation keys. The
 * create-leg verdict of each merged start condition (`previous` is null there)
 * is held to the retired twin's in `test/flow-condition-totality.test.ts`.
 */
describe('record-after-write: one flow covers the insert and the update', () => {
  // opportunity_approval left the list in hotcrm#3206: it starts on the press
  // of Submit for Approval, an update, and binds record-after-update.
  const MERGED = [
    CaseEscalationFlow, TimesheetApprovalFlow,
    ExpenseRequestApprovalFlow, ExpenseRequestProjectApprovalFlow,
  ] as unknown as Rec[];
  const startOf = (f: Rec) => (f.nodes as Rec[]).find((n) => n.id === 'start')!;

  it.each(MERGED.map((f) => [f.name as string, f] as const))('%s binds record-after-write', (_name, flow) => {
    expect(startOf(flow).config.triggerType).toBe('record-after-write');
  });

  it('opportunity_approval binds record-after-update, with no insert-time twin (hotcrm#3206)', () => {
    expect(startOf(OpportunityApprovalFlow as unknown as Rec).config.triggerType).toBe('record-after-update');
    const names = (allFlows as unknown as Rec[]).map((f) => f.name as string);
    expect(names).toContain('opportunity_approval');
    expect(names).not.toContain('opportunity_approval_on_create');
  });

  it('no insert-time twin of them is registered any more', () => {
    const names = (allFlows as unknown as Rec[]).map((f) => f.name as string);
    for (const flow of MERGED) {
      expect(names, `${flow.name} is not registered`).toContain(flow.name);
      expect(names, `${flow.name}_on_create is back`).not.toContain(`${flow.name}_on_create`);
    }
  });

  it('case_escalation escalates a case born critical', async () => {
    const born = await verify.hooks.run('crm_case', 'insert', {
      subject: `Born critical ${++k}`, description: 'Phoned in as a P1.', crm_account: accountId,
      status: 'new', priority: 'critical',
    }, as(agent));

    const [updated] = await verify.rows('crm_case', { id: born.id });
    expect(Boolean(updated!.is_escalated), 'a case born critical was never escalated').toBe(true);
    expect(updated!.status).toBe('escalated');
    expect(updated!.escalation_reason).toBeTruthy();
    expect(await flowRuns(verify, 'case_escalation', String(born.id)), 'one run: the insert, and no re-escalation').toHaveLength(1);
  });

  it('opportunity_approval refuses a pending deal on the insert run', async () => {
    // A deal cannot be BORN pending — an insert's `approval_status` is
    // stamped by the platform, not taken from the caller — so the flow is
    // handed the pending record itself, with no prior row, the shape of the
    // insert run.
    const pending = {
      id: `pending_${++k}`, amount: 750_000, approval_status: 'pending', stage: 'negotiation', owner_id: rep.id,
    };
    const run = await runRecordFlow(verify, 'opportunity_approval', 'crm_opportunity', pending);
    expect(run.output).toEqual({ skipped: true, reason: 'condition_not_met' });
  });
});

/**
 * Execution identity under a USER-LESS trigger (#684).
 *
 * The metadata side of this invariant — every record-change flow declares
 * `runAs: 'system'` — lives in `actions-flows-integrity.test.ts`, enumerated
 * from the compiled stack so a new flow cannot slip past it. What that guard
 * cannot show is WHY, so these run the real flows off a write that carries
 * NO trigger user — a system write (the seed loader, an integration, another
 * `runAs:'system'` flow) or a guest web-to-lead submission — and assert on
 * what comes out.
 *
 * Direction of the counter-proof, decided before running it: with `runAs`
 * stripped back to the schema default the run must FAIL at its first data node
 * with the engine's `[runAs]` refusal, and the record must be untouched. On
 * 17.7.0 two of the three flows do not even get that far: the platform's
 * flow-authoring door refuses the `runAs`-less variant outright, because its
 * update node writes `readonly` fields that a `runAs: 'user'` run would have
 * silently stripped (`flow-update-readonly-field`). The third registers, and
 * is run user-less on a stored record (`runRecordFlow` — the trigger hands it
 * no user), and refuses as predicted.
 */
describe('record-change flows under a user-less trigger (#684)', () => {
  /** The flow as it was authored before #684: `runAs` back at its default. */
  const withoutRunAs = (flow: Rec): Rec => {
    const { runAs: _dropped, ...rest } = flow;
    return rest;
  };

  /** Register `flow` under `name` through the authoring door; the response. */
  const register = (name: string, flow: Rec) => saveProbeFlow(verify, admin, { ...flow, name });

  /** Register `flow` under `name` for the duration of `body` (it must register). */
  const withFlow = async <T>(name: string, flow: Rec, body: () => Promise<T>): Promise<T> => {
    const registered = await register(name, flow);
    expect(registered.status, await registered.clone().text()).toBe(200);
    try {
      return await body();
    } finally {
      expect((await deleteProbeFlow(verify, admin, name)).status).toBe(200);
    }
  };

  const nodeStatus = (summary: Rec | undefined, id: string) =>
    (summary?.nodes ?? []).find((n: Rec) => n.nodeId === id)?.status;

  it('case_escalation escalates a case written with no session', async () => {
    // A queued case the agent owns, raised to critical by a system write.
    const kase = await verify.hooks.run('crm_case', 'insert', {
      subject: `Integration P1 ${++k}`, description: 'Raised by the monitoring integration.',
      crm_account: accountId, status: 'new', priority: 'medium',
    }, as(agent));
    await systemUpdate(verify, 'crm_case', { id: kase.id, priority: 'critical' });

    const [run] = await landedRuns('case_escalation', kase.id);
    expect(String(run?.error ?? ''), 'the runAs refusal is back').not.toContain('[runAs]');
    expect(run?.status).toBe('completed');
    const [stored] = await verify.rows('crm_case', { id: kase.id });
    expect(stored!.status).toBe('escalated');
    expect(Boolean(stored!.is_escalated)).toBe(true);
    expect(await notified(agent.id, 'case_escalated', `/crm_case/${kase.id}`)).toHaveLength(1);
  });

  it('…and REFUSES the same flow once runAs is dropped (the shape #684 fixed)', async () => {
    // Refused before it can run at all: the authoring door names the two
    // readonly stamps a user-scoped run would silently drop.
    const res = await register('case_escalation_without_runas', withoutRunAs(CaseEscalationFlow as unknown as Rec));
    expect(res.status).toBe(422);
    const body = await res.json() as Rec;
    expect(body.code).toBe('INVALID_METADATA');
    expect((body.issues as Rec[]).map((i) => i.rule)).toContain('flow-update-readonly-field');
    // Own budget (hotcrm#2943): the first probe save of the file installs the throwaway package, and the /meta save door is heavier than the retired POST /automation; on 19.0.0-next.5 this case took 1.5 s (0.8 s on next.3 through POST /automation) locally, at risk of 5 s on a loaded CI shard.
  }, 15_000);

  it('opportunity_approval reaches its approval node for a system-created deal', async () => {
    // The governance hole the acceptance sweep demonstrated: a $150K renewal
    // created by the runAs:'system' contract_renewal sweep fired this flow
    // user-less and died at `get_opportunity`, leaving the deal unlocked at
    // approval_status 'not_required' with no request ever opened.
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Acme Renewal ${++k}`, amount: 50_000, stage: 'negotiation', close_date: '2030-06-30',
      approval_status: 'not_required', crm_account: accountId, owner_id: rep.id,
    }]);
    // Since hotcrm#3206 a raise opens nothing; the submission does. A system
    // write of the request flag is that submission with no user on it.
    await systemUpdate(verify, 'crm_opportunity', { id: deal!.id, amount: 150_000 });
    expect(await flowRuns(verify, 'opportunity_approval', deal!.id), 'a raise opened the approval').toHaveLength(0);
    await systemUpdate(verify, 'crm_opportunity', { id: deal!.id, approval_requested: true });

    const [run] = await flowRuns(verify, 'opportunity_approval', deal!.id);
    expect(String(run?.error ?? ''), 'the deal is bypassing approval again').not.toContain('[runAs]');
    // The run parks at `manager_review` with a request open — the deal is in
    // approval, as a person-created one would be.
    expect(run?.status).toBe('paused');
    expect(await verify.rows('sys_approval_request', { record_id: deal!.id })).toHaveLength(1);
    const [stored] = await verify.rows('crm_opportunity', { id: deal!.id });
    expect(stored!.approval_status).toBe('pending');
  });

  it('…and never gets that far once runAs is dropped', async () => {
    const res = await register('opportunity_approval_without_runas', withoutRunAs(OpportunityApprovalFlow as unknown as Rec));
    expect(res.status).toBe(422);
    const body = await res.json() as Rec;
    expect(body.code).toBe('INVALID_METADATA');
    expect((body.issues as Rec[]).map((i) => i.rule)).toContain('flow-update-readonly-field');
    // Own budget (hotcrm#2943): a probe save through the /meta door into the throwaway package, heavier than the retired POST /automation; near the 5 s default on a loaded CI shard.
  }, 15_000);

  it('lead_assignment stamps the SLA on a web-to-lead submission', async () => {
    // A guest submission: no trigger user at all.
    const lead = await guestInsert(verify, 'crm_lead', {
      first_name: 'Ada', last_name: `Web ${++k}`, company: `Web Co ${k}`,
      email: `web${k}@flow-record-change.test`, rating: 5,
    });
    const [run] = await landedRuns('lead_assignment', String(lead.id));
    expect(String(run?.error ?? '')).not.toContain('[runAs]');
    // Owned or not, the run ends successfully (#2060 item 6): an ownerless
    // lead used to fail at its notify node after the SLA stamp below.
    expect(run?.status, String(run?.error ?? '')).toBe('completed');
    const [stored] = await verify.rows('crm_lead', { id: lead.id });
    expect(stored!.next_followup_date, 'hot lead got no SLA date').toBeTruthy();
    // `lead_intake_assignment` reads the rep pool as a platform step (ADR-0142
    // D5), so the web lead lands on the file's one rep — and the hot-lead alert
    // reaches them.
    expect(stored!.owner_id, 'a web lead was not routed to the rep').toBe(rep.id);
    expect(await notified(rep.id, 'lead_routing', `/crm_lead/${lead.id}`), 'the web lead alerted nobody').toHaveLength(1);
  });

  it('lead_assignment alerts the owner of an integration-written lead', async () => {
    // The integration shape: a lead that arrives OWNED, with no trigger user.
    // The system's seed door writes it without firing record-change flows, so
    // the flow is handed the stored row the way the trigger hands it a write —
    // user-less.
    const [lead] = await verify.seed('crm_lead', [{
      first_name: 'Ada', last_name: `Integration ${++k}`, company: `Integration Co ${k}`,
      email: `integration${k}@flow-record-change.test`, rating: 5, owner_id: rep.id,
    }]);
    const [held] = await verify.rows('crm_lead', { id: lead!.id });
    const result = await runRecordFlow(verify, 'lead_assignment', 'crm_lead', held!);
    expect(String(result.error ?? '')).not.toContain('[runAs]');
    const [stored] = await verify.rows('crm_lead', { id: lead!.id });
    expect(stored!.next_followup_date, 'hot lead got no SLA date').toBeTruthy();
    expect(await notified(rep.id, 'lead_routing', `/crm_lead/${lead!.id}`)).toHaveLength(1);
  });

  it('…and gets neither SLA nor alert once runAs is dropped', async () => {
    const [lead] = await verify.seed('crm_lead', [{
      first_name: 'Ada', last_name: `Integration ${++k}`, company: `Integration Co ${k}`,
      email: `integration${k}@flow-record-change.test`, rating: 5, owner_id: rep.id,
    }]);
    const [stored] = await verify.rows('crm_lead', { id: lead!.id });
    const result = await withFlow('lead_assignment_without_runas', withoutRunAs(LeadAssignmentFlow as unknown as Rec), () =>
      runRecordFlow(verify, 'lead_assignment_without_runas', 'crm_lead', stored!));
    expect(result.success).toBe(false);
    expect(String(result.error)).toContain('[runAs] refusing a data operation');
    const [after] = await verify.rows('crm_lead', { id: lead!.id });
    expect(after!.next_followup_date, 'no SLA date was stamped').toBeNull();
    expect(await notified(rep.id, 'lead_routing', `/crm_lead/${lead!.id}`)).toHaveLength(0);
    // Own budget (hotcrm#2943): a probe save through the /meta door plus the wait until the engine arms it, then a run; near the 5 s default on a loaded CI shard.
  }, 15_000);

  /**
   * MEASURED, and deliberately recorded because the issue that prompted #684
   * over-stated it: the notify-only record-change flows (`contact_welcome`,
   * `task_urgent_alert`, `opportunity_won_alert`) were NOT refused on
   * 17.0.0-rc.2. The guard fires at `get_record` / `create_record` /
   * `update_record` / `delete_record`, and `notify` dispatches through the
   * messaging service without a run data context, so a user-less run of these
   * completes and delivers.
   *
   * `case_csat_followup` was the fourth flow this case covered, and it was the
   * one that carried the measurement through a `wait` node — the run suspended
   * at its P1D timer with the notify on the far side. #1428 retired that flow
   * with the two fields it existed to collect, so the leg went with it; the
   * three above still pin the same measurement.
   *
   * They carry `runAs: 'system'` anyway — the declaration records that
   * record-change automation runs as the platform, so a data node added later
   * inherits a reasoned elevation instead of a production refusal. This case
   * pins the measurement so nobody "fixes" a break that was never there, and
   * so the day it DOES start being refused, we hear about it here.
   */
  it('the notify-only siblings deliver either way (they were never the broken ones)', async () => {
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Ada', last_name: `Integration ${++k}`, email: `contact${k}@flow-record-change.test`,
      crm_account: accountId, owner_id: rep.id, email_opt_out: false,
    }]);
    const [stored] = await verify.rows('crm_contact', { id: contact!.id });
    const url = `/crm_contact/${contact!.id}`;

    const shipped = await runRecordFlow(verify, 'contact_welcome', 'crm_contact', stored!);
    expect(String(shipped.error ?? '')).not.toContain('[runAs]');
    expect(await notified(rep.id, 'contact_welcome', url), 'a notify-only flow was refused — the guard widened').toHaveLength(1);

    const variant = await withFlow('contact_welcome_without_runas', withoutRunAs(ContactWelcomeFlow as unknown as Rec), () =>
      runRecordFlow(verify, 'contact_welcome_without_runas', 'crm_contact', stored!));
    expect(String(variant.error ?? '')).not.toContain('[runAs]');
    expect(await notified(rep.id, 'contact_welcome', url), 'a notify-only flow was refused — the guard widened').toHaveLength(2);
    // Own budget (hotcrm#2943): two probe saves through the /meta door, each waiting until the engine arms it, then two runs; near the 5 s default on a loaded CI shard.
  }, 15_000);
});
