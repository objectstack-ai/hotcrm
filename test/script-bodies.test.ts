// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { PSA_ON } from './helpers/psa-composition';
import { extractHookBody } from '@objectstack/cli/hook-body';
import type { VerifyStack } from '@objectstack/verify';
import stack, { hookNamed } from './helpers/composed-stack';
import { createLineItemPriceFill } from '../src/revenue/objects/_line-item-price-fill';
import {
  hotcrmStack, signUpPerson, recordEngineWrites, systemUpdate, today, type Person,
} from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * Every sandboxed body this app ships, executed — and what each one writes.
 *
 * The action bodies run through the one door that carries the whole action
 * contract: `@objectstack/verify`'s `actions.run` over the shipped app (the
 * dispatcher's permission gate, its param validation, the subject-record load
 * under the caller's scope, then the body in the runtime's QuickJS sandbox,
 * writing through the real engine). The hook bodies run where every hook runs —
 * inside a real write through `hooks.run`. What is asserted is read back off
 * the rows the engine stored, or off the writes it received.
 *
 * Real people run them: a sales rep on the sales objects, a service agent on
 * the case and the knowledge base. Campaign enrolment and Mark Responded left
 * this file in #2167: none of the three is a script body any more (two flow
 * actions and a declarative update, all written as the caller), and their
 * pins live in `test/campaign-enrollment-doors.test.ts`.
 *
 * What lowering each body is the BUILD's to refuse: `os lint --strict`
 * (`pnpm lint`) fails a hook that no longer lowers to a metadata-only body
 * (`hook-body/not-lowerable`), so that sweep is not repeated here. The price
 * fill's lowering is kept below because its factory is this app's own shape.
 */

type AnyRec = Record<string, any>;

const stackActions: AnyRec[] = (stack as AnyRec).actions ?? [];

/** The key the runtime registers an action under — object-scoped actions repeat names. */
const keyOf = (a: AnyRec): string => `${a.objectName ?? 'global'}:${a.name}`;

/** Every action the runtime will execute as a sandboxed body. */
const SCRIPT_ACTIONS = stackActions.filter((a) => a.body?.language === 'js');

let verify: VerifyStack;
let rep: Person;
let agent: Person;
let finance: Person;
let director: Person;
/** One real record per object an action is dispatched against. */
const record: Record<string, AnyRec> = {};
let k = 0;

const create = async (object: string, doc: AnyRec, who: Person = rep): Promise<AnyRec> =>
  verify.hooks.run(object, 'insert', doc, { as: who.token });
const stored = async (object: string, id: string): Promise<AnyRec> =>
  (await verify.rows(object, { id }))[0]!;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@script-bodies.test', {
    name: 'Ada Lovelace', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  agent = await signUpPerson(verify, 'agent@script-bodies.test', {
    name: 'Sam Agent', positions: ['crm_service_agent'], permissionSets: ['service_agent'],
  });

  record.crm_account = await create('crm_account', { name: 'Script Body Co' });
  record.crm_contact = await create('crm_contact', {
    first_name: 'Ada', last_name: 'Lovelace', email: 'ada@example.com', crm_account: record.crm_account.id,
  });
  record.crm_lead = await create('crm_lead', {
    first_name: 'Lena', last_name: 'Lead', company: 'Script Body Co', email: 'lena@script-bodies.test',
  });
  record.crm_opportunity = await create('crm_opportunity', {
    name: 'Acme Expansion', crm_account: record.crm_account.id, primary_contact: record.crm_contact.id,
    stage: 'qualification', amount: 50_000, close_date: '2030-06-30',
  });
  record.crm_case = await create('crm_case', {
    subject: 'Script body case', description: 'Raised for the activity bodies.', crm_account: record.crm_account.id,
  }, agent);
  const [article] = await verify.seed('crm_knowledge_article', [{
    title: 'Reset your password', status: 'published', audience: 'public',
    body: 'Open Settings › Security and choose Reset password.', summary: 'How to reset a password.',
  }]);
  record.crm_knowledge_article = article!;
  // The expense module's two bodies (#2559): the rep's own expense, and an
  // approved report for finance to mark paid.
  finance = await signUpPerson(verify, 'finance@script-bodies.test', {
    name: 'Fay Finance', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
  record.crm_expense = await create('crm_expense', {
    name: 'Script body taxi', expense_date: '2026-11-10', category: 'travel', amount: 25,
  });
  const [report] = await verify.seed('crm_expense_report', [{ name: 'Script body report', owner_id: rep.id, status: 'approved' }]);
  record.crm_expense_report = report!;
  // Submit for a Trip (#2580) shares the submit body: a second expense of the
  // rep's, so the two runs do not meet, and an approved travel request.
  record.trip_expense = await create('crm_expense', {
    name: 'Script body hotel', expense_date: '2026-11-11', category: 'lodging', amount: 120,
  });
  const [trip] = await verify.seed('crm_expense_request', [{
    name: 'Script body trip', destination: 'Beijing', start_date: '2026-11-10', end_date: '2026-11-12',
    estimated_amount: 500, owner_id: rep.id, status: 'approved',
  }]);
  record.crm_expense_request = trip!;
  // A billable project (hotcrm#2621): on a seed order, the rep staffed at a
  // rate card, one approved timesheet with one hour on it. Only in a build
  // that carries Project Delivery (hotcrm#3214); without it Prepare Billing
  // is not an action of the stack, so nothing below asks for the project.
  if (PSA_ON) {
    const [order] = await verify.rows('crm_sales_order', {});
    director = await signUpPerson(verify, 'director@script-bodies.test', {
      name: 'Dana Director', positions: ['crm_project_director'], permissionSets: ['project_manager', 'finance_controller'],
    });
    const admin = await verify.signIn();
    const card = await verify.hooks.run('crm_rate_card', 'insert', {
      name: 'Script body rate', seniority: 'senior', unit: 'hour', cost_rate: 50, bill_rate: 100,
    }, { as: admin });
    const [project] = await verify.seed('crm_project', [{
      name: 'Script body project', kind: 'delivery', status: 'active', crm_account: order!.crm_account, crm_sales_order: order!.id,
    }]);
    record.crm_project = project!;
    await verify.seed('crm_project_member', [{ crm_project: project!.id, person: rep.id, responsibility: 'consultant', rate_card: card.id }]);
    const [sheet] = await verify.seed('crm_timesheet', [{
      owner_id: rep.id, crm_project: project!.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
    }]);
    await verify.seed('crm_time_entry', [{ crm_timesheet: sheet!.id, entry_date: '2026-03-02', hours: 1, is_billable: true }]);
  }
  // An invoice request of the rep's (hotcrm#3054) on an order of the rep's
  // account with one line, for Copy from Order Lines. The account is seeded:
  // one the rep creates waits for account approval, which refuses an order.
  const [requestAccount] = await verify.seed('crm_account', [{ name: 'Script Body Billing Co', type: 'customer', owner_id: rep.id }]);
  const [requestOrder] = await verify.seed('crm_sales_order', [{
    name: 'Script body request order', crm_account: requestAccount!.id, status: 'draft', owner_id: rep.id,
  }]);
  await verify.seed('crm_sales_order_line', [{ crm_sales_order: requestOrder!.id, product_title: 'Server', quantity: 2, unit_price: 1000, discount: 0 }]);
  record.crm_invoice_request = await create('crm_invoice_request', { crm_sales_order: requestOrder!.id });
  // A second request, already approved (hotcrm#3057), for Register Invoice:
  // seeded straight at To Invoice with one line, so the body has a rate to fill.
  const [registerable] = await verify.seed('crm_invoice_request', [{
    crm_sales_order: requestOrder!.id, crm_account: requestAccount!.id, requested_by: rep.id, status: 'to_invoice',
  }]);
  await verify.seed('crm_invoice_request_line', [{ crm_invoice_request: registerable!.id, item_name: 'Server', quantity: 1, unit_price: 1_130, tax_rate: 13 }]);
  record.registerable_request = registerable!;
  // An issued invoice with a red reversal request (hotcrm#3059), for Register
  // Red Reversal: the request makes the invoice In Progress, and is then
  // marked Approved the way its approval's last step does.
  const [reversible] = await verify.seed('crm_invoice', [{
    ...INVOICE_KIND, invoice_number: 'SB-RR-0001', crm_account: requestAccount!.id, issue_date: '2026-03-09', amount: 1_130, status: 'issued',
  }]);
  const [reversal] = await verify.seed('crm_invoice_reversal', [{ crm_invoice: reversible!.id, reason: 'wrong_invoice' }]);
  await systemUpdate(verify, 'crm_invoice_reversal', { id: reversal!.id, status: 'approved' });
  record.reversible_invoice = reversible!;
}, 180_000);

/** Who dispatches each action: the agent works the case and the articles, finance the expense report, a project director the project, the rep the rest. */
const actorFor = (key: string): Person => {
  if (key.startsWith('crm_case:') || key.startsWith('crm_knowledge_article:')) return agent;
  if (key.startsWith('crm_expense_report:')) return finance;
  if (key.startsWith('crm_project:')) return director;
  if (key === 'crm_invoice_request:register_invoice') return finance;
  if (key === 'crm_invoice:register_red_reversal') return finance;
  return rep;
};

/** Run an action through the real door, as its actor, on its object's record. */
const runAction = (key: string, opts: { recordId?: string; params?: AnyRec; as?: Person } = {}) => {
  const [objectName, name] = key.split(':') as [string, string];
  return verify.actions.run(objectName, name, {
    as: (opts.as ?? actorFor(key)).token,
    ...('recordId' in opts ? (opts.recordId === undefined ? {} : { recordId: opts.recordId }) : { recordId: record[objectName]!.id }),
    params: opts.params ?? {},
  }) as Promise<AnyRec>;
};

describe('every script action body executes under QuickJS', () => {
  /**
   * One invocation per action, shaped the way its own doc comment says it is
   * dispatched. The bar is deliberately the runtime's: a body that references a
   * missing identifier, uses a construct the sandbox forbids, or calls the
   * engine with an argument shape it rejects fails here — none of which
   * `os validate`, `build`, or a metadata assertion can see.
   */
  const INVOCATIONS: Record<string, () => AnyRec> = {
    'crm_opportunity:clone_opportunity': () => ({}),
    'crm_contact:mark_primary': () => ({}),
    'crm_contact:send_email': () => ({ subject: 'Hello', body: 'Body text' }),
    // The expense module (#2559): one expense from its record page, the same
    // body against a travel request (#2580), and Mark as Paid with its two
    // params.
    'crm_expense:submit_for_reimbursement': () => ({}),
    'crm_expense:submit_trip_for_reimbursement': () => ({ _selectedIds: [record.trip_expense!.id], crm_expense_request: record.crm_expense_request!.id }),
    'crm_expense_report:mark_expense_report_paid': () => ({ payment_date: '2026-11-17', payment_reference: 'TRF-1' }),
    // Prepare Billing (hotcrm#2621), by an administrator on a project with an
    // order and one approved billable hour; its business facts are
    // `test/psa-prepare-billing.test.ts`'s.
    // Only where Project Delivery is in the build (hotcrm#3214).
    ...(PSA_ON ? { 'crm_project:prepare_billing': () => ({ through_date: '2026-03-08' }) } : {}),
    // Copy from Order Lines (hotcrm#3054): the one rate every copied line takes.
    'crm_invoice_request:copy_order_lines': () => ({ tax_rate: 13 }),
    // Register Invoice (hotcrm#3057), by finance on the approved request: the
    // number and date it asks for, and the type and medium the form prefills
    // from the request.
    'crm_invoice_request:register_invoice': () => ({ invoice_number: 'SB-0001', issue_date: '2026-03-09', invoice_type: 'vat_special', invoice_medium: 'e_invoice' }),
    // Register Red Reversal (hotcrm#3059), by finance on the invoice whose
    // red reversal request is approved: the red invoice and its confirmation form.
    'crm_invoice:register_red_reversal': () => ({
      red_invoice_number: 'SB-RED-0001', red_issue_date: '2026-03-20', red_confirmation_number: 'SB-RCF-0001',
      red_initiator: 'seller', red_confirmation_status: 'not_needed',
    }),
    // The knowledge-article counters' writers (#601): both INSERT a
    // `crm_article_feedback` row keyed by the voter.
    'crm_knowledge_article:mark_article_helpful': () => ({}),
    'crm_knowledge_article:mark_article_not_helpful': () => ({}),
    // The activity family (#592): the same three bodies, generated once per
    // sales object, each dispatched against ITS OWN object.
    ...Object.fromEntries(['crm_lead', 'crm_contact', 'crm_account', 'crm_opportunity', 'crm_case'].flatMap((o) => [
      [`${o}:log_call`, () => ({ subject: 'Intro call', duration: 15 })],
      [`${o}:log_meeting`, () => ({ subject: 'Kickoff' })],
      [`${o}:schedule_meeting`, () => ({ subject: 'Deep dive', start: '2026-09-01T09:00:00.000Z', duration: 60, location: 'Zoom' })],
    ])),
  };

  it('covers every action the runtime will sandbox', () => {
    // Keyed the way the runtime keys its own registry, so fifteen distinct
    // activity bodies are fifteen distinct cases rather than three.
    const covered = new Set(Object.keys(INVOCATIONS));
    const uncovered = SCRIPT_ACTIONS.filter((a) => !covered.has(keyOf(a))).map(keyOf);
    expect(uncovered, `script bodies nothing executes:\n  ${uncovered.join('\n  ')}`).toEqual([]);
    const stale = [...covered].filter((key) => !SCRIPT_ACTIONS.some((a) => keyOf(a) === key));
    expect(stale, `INVOCATIONS names actions that no longer exist:\n  ${stale.join('\n  ')}`).toEqual([]);
  });

  it.each(SCRIPT_ACTIONS.map(keyOf))('%s', async (key) => {
    // Register Invoice runs on the approved request, Register Red Reversal on
    // the invoice in progress, every other on its object's own record.
    const recordId = key === 'crm_invoice_request:register_invoice' ? record.registerable_request!.id
      : key === 'crm_invoice:register_red_reversal' ? record.reversible_invoice!.id : undefined;
    const result = await runAction(key, { params: INVOCATIONS[key]!(), ...(recordId ? { recordId } : {}) });
    expect(result, `${key} returned nothing`).toBeTruthy();
  });
});

describe('what the record actions write', () => {
  it('clone_opportunity copies the required fields onto a fresh prospecting deal', async () => {
    const result = await runAction('crm_opportunity:clone_opportunity');
    const clone = await stored('crm_opportunity', result.id);
    expect(clone.name).toBe('Copy of Acme Expansion');
    expect(clone.crm_account).toBe(record.crm_account!.id);
    expect(clone.amount).toBe(50_000);
    expect(clone.stage).toBe('prospecting');
    expect(clone.owner_id).toBe(rep.id);
    // A 90-day horizon computed INSIDE the VM — `Date` is one of the few host
    // globals a body may rely on, and this proves it is really there.
    expect(clone.close_date).toMatch(/^\d{4}-\d{2}-\d{2}/);
    expect(new Date(clone.close_date).getTime()).toBeGreaterThan(Date.now());
  });

  it('mark_primary calls update with the engine facade’s (data, options) shape', async () => {
    const contact = await create('crm_contact', {
      first_name: 'Prim', last_name: 'Ary', email: `prim${++k}@script-bodies.test`, crm_account: record.crm_account!.id,
    });
    const engine = recordEngineWrites(verify);
    try {
      await runAction('crm_contact:mark_primary', { recordId: contact.id });
    } finally {
      engine.restore();
    }
    const [call] = engine.of('crm_contact', 'update');
    expect(call!.args[1]).toEqual({ id: contact.id, is_primary: true });
    expect((call!.args[2] as AnyRec).where).toEqual({ id: contact.id });
    expect((await stored('crm_contact', contact.id)).is_primary).toBe(true);
  });

  it('send_email hands the message to the mail door and its entry to the timeline door', async () => {
    const engine = recordEngineWrites(verify);
    let result: AnyRec;
    try {
      result = await runAction('crm_contact:send_email', { params: { subject: 'Hello', body: 'Body text' } });
    } finally {
      engine.restore();
    }
    const email = await stored('sys_email', result!.emailId);
    const activity = await stored('sys_activity', result!.activityId);
    expect(email.to_addresses).toBe('ada@example.com');
    // The door hands the mail over QUEUED; delivering it is the email service's
    // job, and with the platform's service mounted it may already have moved
    // the row on (the dev transport sends at once).
    //
    // The recorder's window is time, not cause. The messaging dispatcher sends
    // an earlier write's notification emails on its own loop, so another
    // writer's `sys_email` insert can land in the window ahead of the door's
    // (#2175, measured: the `contact_welcome` email for a contact created
    // earlier in this file). The insert read here is the one the engine
    // answered with the id the body got back, never the window's first.
    const answered = await Promise.all(
      engine.of('sys_email', 'insert').map(async (write) => ({ write, answer: await write.settled })),
    );
    const own = answered.filter(({ answer }) => answer.ok && (answer.value as AnyRec | undefined)?.id === result!.emailId);
    expect(own, 'exactly one sys_email insert was answered with the id send_email returned').toHaveLength(1);
    const handedOver = own[0]!.write;
    expect((handedOver.args[1] as AnyRec).status).toBe('queued');
    expect(['queued', 'sent']).toContain(email.status);

    // What the mail door says about the message, not the body: the rep is its
    // sender of record, it goes out from the deployment's configured address
    // with the rep named in the display name, and a reply reaches the rep.
    expect(email.sent_by).toBe(rep.id);
    expect(email.from_address).toContain('Ada Lovelace');
    expect(email.from_address).not.toContain('rep@script-bodies.test');
    expect(email.reply_to).toBe('rep@script-bodies.test');
    expect(email.related_object).toBe('crm_contact');
    expect(email.related_id).toBe(record.crm_contact!.id);

    // The timeline entry names the contact and carries the mail log row's id in
    // its metadata. It has no `source`: the timeline door reads a source in the
    // caller's scope, and a sales rep cannot read the mail log. `email_id` is
    // not one of the metadata keys the door reserves for the platform (it
    // refuses those), so the entry it wrote is the measurement.
    expect(activity.object_name).toBe('crm_contact');
    expect(activity.record_id).toBe(record.crm_contact!.id);
    expect(activity.source_object).toBeNull();
    expect(activity.source_id).toBeNull();
    // The id is the one the engine answered the door's `sys_email` insert with
    // (the row read above), which the body only holds once that first await
    // has resolved, so this also proves the body's two awaits really sequenced
    // across the VM boundary.
    expect(JSON.parse(activity.metadata)).toEqual({
      kind: 'email', to: 'ada@example.com', subject: 'Hello', email_id: email.id,
    });
    expect(activity.type).toBe('completed');
    expect(activity.summary).toBe('Email: Hello');
    // The door stamps where the entry came from: this action.
    expect(activity.origin).toMatch(/\/action:send_email$/);
    expect(activity.record_label).toBe(record.crm_contact!.full_name);
    expect(activity.record_label).toBe('Ada Lovelace');
    expect(result!).toEqual({ emailId: email.id, activityId: activity.id });
  });
});

// ───────────────── send_email's entry, as the platform writes it and the rep reads it ──

const sendEmail = () => runAction('crm_contact:send_email', { params: { subject: 'Hello', body: 'Body text' } });

/** The contact's newest timeline entries, read the way the record page reads them, as `who`. */
async function contactTimeline(who: Person): Promise<AnyRec[]> {
  const res = await verify.apiAs(who.token, 'POST', `/data/crm_contact/${record.crm_contact!.id}/page`, {
    activity: { top: 50 },
  });
  expect(res.status, 'the record page refused the timeline read').toBe(200);
  const body = (await res.json()) as AnyRec;
  return (body.data?.activity?.records ?? []) as AnyRec[];
}

describe('send_email adds its entry through the platform door', () => {
  it('names the rep by the platform display name, not the raw user id', async () => {
    // #678 was this column carrying the rep's 32-character id. The door now
    // stamps the actor and the platform's display name; the body writes neither.
    const result = await sendEmail();
    const activity = await stored('sys_activity', result.activityId);
    expect(activity.actor_id).toBe(rep.id);
    expect(activity.actor_name).toBe('Ada Lovelace');
    expect(activity.actor_name).not.toBe(rep.id);
  });

  it("is on the contact's timeline when the rep reads it", async () => {
    // Measured as the rep, not as an administrator: the entry carries no
    // `source` because the rep cannot read the mail log, and the rep still has
    // to see the email on the contact.
    const result = await sendEmail();
    const entry = (await contactTimeline(rep)).find((row) => row.id === result.activityId);
    expect(entry, "the rep does not see the email on the contact's timeline").toBeDefined();
    expect(entry!.summary).toBe('Email: Hello');
    const meta = typeof entry!.metadata === 'string' ? JSON.parse(entry!.metadata) : entry!.metadata;
    expect(meta.email_id).toBe(result.emailId);
  });

  /**
   * The anti-drift guard. The mail log and the activity feed are append-only
   * ledgers that their platform services write; a body hands a message to
   * `ctx.email.send` and a timeline entry to `ctx.activity.append`, and never
   * inserts into a ledger itself.
   */
  it('no shipped body writes an append-only object, and the timeline writers use the door', () => {
    const appendOnly = verify.metadata.objects()
      .filter((o) => (o as AnyRec).managedBy === 'append-only')
      .map((o) => o.name);
    // Vacuity floor: the two ledgers this file is about are in the set.
    expect(appendOnly).toEqual(expect.arrayContaining(['sys_activity', 'sys_email']));

    const writesLedger = (source: string) =>
      appendOnly.some((name) => new RegExp(`object\\(\\s*['"\`]${name}['"\`]\\s*\\)`).test(source));
    const direct = SCRIPT_ACTIONS.filter((a) => writesLedger(String(a.body.source))).map(keyOf);
    expect(direct, 'these bodies address an append-only object directly').toEqual([]);

    const timelineWriters = SCRIPT_ACTIONS.filter((a) => String(a.body.source).includes('ctx.activity.append(')).map(keyOf);
    // `send_email` plus the fifteen generated activity bodies.
    expect(timelineWriters).toContain('crm_contact:send_email');
    expect(timelineWriters).toHaveLength(16);
    for (const a of SCRIPT_ACTIONS.filter((x) => timelineWriters.includes(keyOf(x)))) {
      expect(a.body.capabilities, keyOf(a)).toContain('activity.append');
      // The door stamps the actor; no body resolves or writes one.
      expect(String(a.body.source), keyOf(a)).not.toMatch(/actor_name|sys_user'\)/);
    }
  });
});

// ──────────────────── the constraint the shared price-fill factory rests on ──

describe('the shared line-item price fill stays shippable body-only', () => {
  const HOOKS = [
    { label: 'opportunity', object: 'crm_opportunity_line_item', parentKey: 'crm_opportunity', hook: hookNamed('opportunity_line_item_price_fill') },
    { label: 'quote', object: 'crm_quote_line_item', parentKey: 'crm_quote', hook: hookNamed('quote_line_item_price_fill') },
  ];

  /**
   * The factory's doc comment says the sharing is safe because it happens at
   * AUTHORING time — `objectName` / `hookName` end up as plain metadata and the
   * handler body closes over nothing but its own `ctx`. `extractHookBody` is
   * the build's own lowering pass, and it throws when the handler references an
   * identifier that will not exist at runtime, so calling it IS the check.
   */
  it.each(HOOKS)('$label lowers to a body with no free identifiers', ({ hook }) => {
    expect(() => extractHookBody(hook.handler, `hook '${hook.name}'`)).not.toThrow();
  });

  it('lowers to the same source and the same inferred capabilities on both objects', () => {
    const [opp, quote] = HOOKS.map(({ hook }) => extractHookBody(hook.handler, `hook '${hook.name}'`));
    expect(quote!.source).toBe(opp!.source);
    // Inferred from the `findOne` the body performs — and `api.write` is
    // correctly absent: the hook mutates `ctx.input`, it does not write.
    expect(opp!.capabilities).toEqual(['api.read']);
  });

  /** A parent of each kind, and a product at 250 — the rep's own. */
  const parent: Record<string, string> = {};
  let product: string;
  beforeAll(async () => {
    const contact = await create('crm_contact', {
      first_name: 'Pri', last_name: 'Ce', email: 'price@script-bodies.test', crm_account: record.crm_account!.id,
    });
    parent.crm_opportunity = record.crm_opportunity!.id;
    parent.crm_quote = (await create('crm_quote', {
      name: 'Price quote', crm_account: record.crm_account!.id, crm_contact: contact.id,
      crm_opportunity: record.crm_opportunity!.id, quote_date: today(), expiration_date: '2030-12-31',
    })).id;
    const [p] = await verify.seed('crm_product', [{ name: 'Price fill widget', list_price: 250, is_active: true }]);
    product = String(p!.id);
  }, 120_000);

  it.each(HOOKS)('$label stamps list_price and defaults unit_price on insert', async ({ object, parentKey }) => {
    const line = await create(object, { [parentKey]: parent[parentKey], crm_product: product, quantity: 1 });
    expect(line.list_price).toBe(250);
    expect(line.unit_price).toBe(250);
  });

  it.each(HOOKS)('$label re-syncs list_price but never clobbers a negotiated unit_price', async ({ object, parentKey }) => {
    const line = await create(object, { [parentKey]: parent[parentKey], crm_product: product, quantity: 1 });
    await verify.hooks.run(object, 'update', { id: line.id, crm_product: product, unit_price: 199 }, { as: rep.token });
    const row = await stored(object, line.id);
    expect(row.list_price).toBe(250);
    expect(row.unit_price).toBe(199);
  });

  it.each(HOOKS)('$label is a no-op when no product is part of the write', async ({ object, parentKey }) => {
    // A line always carries a product (`crm_product` is required), so "no
    // product in the write" is an edit that does not touch it — the hook must
    // read nothing and stamp nothing.
    const line = await create(object, { [parentKey]: parent[parentKey], crm_product: product, quantity: 1 });
    const ql = verify.kernel.getService<AnyRec>('objectql');
    const reads = vi.spyOn(ql, 'findOne');
    try {
      await verify.hooks.run(object, 'update', { id: line.id, quantity: 2 }, { as: rep.token });
      expect(reads.mock.calls.filter(([o]) => o === 'crm_product'), 'the price fill read a product for a write that names none').toHaveLength(0);
    } finally {
      reads.mockRestore();
    }
    expect((await stored(object, line.id)).list_price).toBe(250);
  });

  /**
   * The negative control. Without it the guard above is just "the current code
   * passes"; with it we know the check can still fail.
   */
  it('rejects a factory whose handler reads a factory parameter', () => {
    const leaky = createLeakyPriceFill('crm_quote_line_item', 'leaky_price_fill');
    expect(() => extractHookBody(leaky.handler as never, `hook '${leaky.name}'`)).toThrow(/objectName/);
    // And the real factory is the same shape apart from that one read, so the
    // guard is discriminating rather than allergic to factories in general.
    const real = createLineItemPriceFill('crm_quote_line_item', 'quote_line_item_price_fill');
    expect(() => extractHookBody(real.handler as never, `hook '${real.name}'`)).not.toThrow();
  });
});

/**
 * The territory derivation on a real write (#621 the projection, #639 the
 * classification). `crm_account.territory` is what the two territory sharing
 * rules filter on, `billing_country` is the value it is classified from, and
 * `account_protection` is the only writer of both.
 */
describe('account_protection derives billing_country and territory on a real write', () => {
  const account = (doc: AnyRec) => create('crm_account', { name: `Territory Co ${++k}`, ...doc });

  it('normalises the address country onto billing_country and classifies it', async () => {
    const row = await account({ billing_address: { street: '1 Main', country: ' de ' } });
    expect(row.billing_country).toBe('DE');
    expect(row.territory).toBe('emea');
  });

  it('classifies a full country name the old free-text match would have dropped', async () => {
    // The #639 defect in one case: `United States` used to belong to no
    // territory at all, silently.
    const row = await account({ billing_address: { country: 'United  States' } });
    expect(row.billing_country).toBe('UNITED STATES');
    expect(row.territory).toBe('na');
  });

  it('yields null for an address carrying no country, and a stated `other`', async () => {
    const row = await account({ billing_address: { city: 'Austin' } });
    expect(row.billing_country).toBeNull();
    expect(row.territory).toBe('other');
  });

  it('leaves both derived columns untouched when the write omits the address', async () => {
    const row = await account({ billing_address: { country: 'US' } });
    await verify.hooks.run('crm_account', 'update', { id: row.id, phone: '+1-512-555-0100' }, { as: rep.token });
    const after = await stored('crm_account', row.id);
    expect(after.billing_country).toBe('US');
    expect(after.territory).toBe('na');
  });
});

/**
 * A price fill written the way the factory's doc comment forbids: the handler
 * reads `objectName`, which is a closure here and nothing at all once the body
 * is lowered. Kept next to the test that rejects it so the forbidden shape is
 * legible rather than described.
 */
function createLeakyPriceFill(objectName: string, hookName: string): AnyRec {
  return {
    name: hookName,
    object: objectName,
    events: ['beforeInsert'],
    handler: async (ctx: AnyRec) => {
      ctx.input.stamped_object = objectName;
    },
  };
}
