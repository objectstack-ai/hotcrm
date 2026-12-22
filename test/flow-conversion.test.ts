// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { inflateRawSync } from 'node:zlib';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { deriveFieldGroupLayout } from '@objectstack/spec/data';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { SecurityPlugin } from '@objectstack/plugin-security';
import { LeadConversionFlow } from '../src/sales/flows/lead-conversion.flow';
import { Lead } from '../src/sales/objects/lead.object';
import { CrmTranslations } from '../src/sales/translations';
import { LeadViews } from '../src/sales/views/lead.view';
import {
  hotcrmStack, signUpPerson, notificationsTo, conditionHolds, bootOptions, buildArtifactAgain, today, type Person,
} from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The REAL lead_conversion flow, run through the shipped app booted by
 * `@objectstack/verify` — the platform's automation engine (node traversal,
 * decision evaluation, {var} interpolation, assignment convergence) over the
 * real data engine, as a real persona, so every write the flow makes is held
 * to the same permissions and validation the running app applies.
 *
 * This is the layer above the hook-runtime tests: it proves the FLOW GRAPH
 * behaves — specifically that the account + contact dedupe branches route and
 * converge correctly — not just that the nodes are wired.
 */

/**
 * Fold a name the way the producer hooks do (#626). The real writes below run
 * the shipped `account_protection` hook, which stamps this key; the assertion
 * that uses it checks the conversion matched on the stamped key, not on the
 * raw name.
 */
const fold = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ');

// The shipped app booted through `@objectstack/verify`'s handle; a sales rep
// converts their own qualified lead through the screen flow (`flows.run`, then
// `flows.resume` with the screen), and what the conversion wrote is read back
// off the engine. Every case converts a company of its own, so the dedupe it
// pins is about the rows the case put there and nothing the boot seeded.
let verify: VerifyStack;
let rep: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  // The converter here is a sales MANAGER, kept from when a rep's conversion
  // into a NEW account was refused (#2016). The rep's own conversion into a
  // new account is pinned in its own block below.
  rep = await signUpPerson(verify, 'manager@flow-conversion.test', {
    name: 'Conversion Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);

const create = (object: string, doc: Rec) => verify.hooks.run(object, 'insert', doc, { as: rep.token });

/** A company and an email no other case uses — the lead's identity for one case. */
const identity = () => {
  const n = ++k;
  return { company: `Globex Industries ${n}`, email: `joe${n}@globex.example.com` };
};

/** The rep's qualified lead for `who`: a qualified lead carries its Need Type and Estimated Amount (#2541). */
const qualifiedLead = (who: { company: string; email: string }) => create('crm_lead', {
  company: who.company, email: who.email, first_name: 'Joe', last_name: 'Green', phone: '555',
  title: 'Buyer', lead_source: 'web', status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000,
});

/**
 * The rep's lead for `who` with no estimate and no need type. Since #2541 such
 * a lead cannot be Qualified, but Convert Lead is offered from New and
 * Contacted too, so the conversion still meets it.
 */
const unestimatedLead = (who: { company: string; email: string }) => create('crm_lead', {
  company: who.company, email: who.email, first_name: 'Joe', last_name: 'Green', phone: '555',
  title: 'Buyer', lead_source: 'web', status: 'contacted',
});

async function runConversion(
  leadId: string,
  screen: Rec = { createOpportunity: true, opportunityName: 'Deal', opportunityAmount: 100000 },
  by: Person = rep,
  on: VerifyStack = verify,
) {
  const started = await on.flows.run('lead_conversion', { recordId: leadId }, { as: by.token });
  // Screen flow pauses at screen_1; resume with the collected inputs — ON TOP
  // OF WHAT THE SCREEN PREFILLED. The runner seeds its value state from every
  // field carrying a `defaultValue`, visible or not, and submits that bag
  // whole, so a payload holding only the answers a user types is not the one
  // the console sends. `closeDate` (#1708) arrives that way: prefilled to the
  // conversion's default close date and `required`, so omitting it here would
  // be refused by the screen's own contract — correctly, since the flow no
  // longer has a date of its own to fall back on. Read off the descriptor
  // rather than restated, because the default is authored in exactly one place.
  const prefilled: Rec = {};
  const started_ = started as Rec;
  for (const f of ((started_.screen ?? started_.output?.screen)?.fields ?? []) as Rec[]) {
    if (f.defaultValue !== undefined) prefilled[f.name] = f.defaultValue;
  }
  return on.flows.resume(started, { ...prefilled, ...screen }, { as: by.token });
}

/** What the conversion left for `who`: the account(s), contact(s), deal(s) and the lead. */
const after = async (who: { company: string; email: string }, leadId: string, on: VerifyStack = verify) => {
  const accounts = await on.rows('crm_account', { name: who.company });
  const ids = accounts.map((a) => a.id);
  const contacts = ids.length ? await on.rows('crm_contact', { crm_account: { $in: ids } }) : [];
  const opportunities = ids.length ? await on.rows('crm_opportunity', { crm_account: { $in: ids } }) : [];
  const [lead] = await on.rows('crm_lead', { id: leadId });
  return { accounts, contacts, opportunities, lead: lead! };
};

describe('lead_conversion flow — runtime', () => {
  it('creates account + contact + opportunity for a brand-new lead', async () => {
    const who = identity();
    const lead = await qualifiedLead(who);
    await runConversion(lead.id);

    const out = await after(who, lead.id);
    expect(out.accounts.length, 'one account created').toBe(1);
    expect(out.contacts.length, 'one contact created').toBe(1);
    expect(out.opportunities.length, 'one opportunity created').toBe(1);
    const acct = out.accounts[0]!;
    expect(acct.name).toBe(who.company);
    // Contact + opportunity link to that account id.
    expect(out.contacts[0]!.crm_account).toBe(acct.id);
    expect(out.opportunities[0]!.crm_account).toBe(acct.id);
    // Lead stamped converted.
    expect(out.lead.is_converted).toBe(true);
    expect(out.lead.status).toBe('converted');
  });

  it('REUSES an existing account with the same company (no duplicate)', async () => {
    const who = identity();
    const existing = await create('crm_account', { name: who.company, is_active: true });
    expect(existing.name_normalized, 'the fold key the conversion matches on').toBe(fold(who.company));
    const lead = await qualifiedLead(who);
    await runConversion(lead.id);

    const out = await after(who, lead.id);
    expect(out.accounts.length, 'no duplicate account').toBe(1);
    expect(out.accounts[0]!.id).toBe(existing.id);
    // The new contact + opportunity hang off the reused account.
    expect(out.contacts[0]!.crm_account).toBe(existing.id);
    expect(out.opportunities[0]!.crm_account).toBe(existing.id);
  });

  it('REUSES an existing contact (same email in the account) — no duplicate', async () => {
    const who = identity();
    const account = await create('crm_account', { name: who.company, is_active: true });
    const existing = await create('crm_contact', {
      email: who.email, crm_account: account.id, first_name: 'Joe', last_name: 'Green',
    });
    const lead = await qualifiedLead(who);
    await runConversion(lead.id);

    const out = await after(who, lead.id);
    expect(out.accounts.length).toBe(1);
    expect(out.contacts.length, 'no duplicate contact').toBe(1);
    expect(out.contacts[0]!.id).toBe(existing.id);
    expect(out.opportunities[0]!.primary_contact).toBe(existing.id);
  });

  it('skips opportunity creation when the screen says no', async () => {
    const who = identity();
    const lead = await qualifiedLead(who);
    await runConversion(lead.id, { createOpportunity: false });

    const out = await after(who, lead.id);
    expect(out.accounts.length).toBe(1);
    expect(out.contacts.length).toBe(1);
    expect(out.opportunities.length, 'no opportunity').toBe(0);
    expect(out.lead.is_converted).toBe(true);
  });
});

/**
 * The person's own facts, and their CONSENT, travel with the conversion
 * (#2068). Before this, `create_contact` copied eight fields and a lead that
 * had opted out of email and calls became a contact who had done neither — an
 * emailable contact, with a welcome prompt to its owner.
 *
 * Converted by a sales REP onto an account the rep already owns. The flow runs
 * as its caller, so this is the persona whose field-level grants every write
 * below has to clear. The account is an EXISTING one: these cases are about
 * the contact, and the new-account branch is pinned in the #2016 block below.
 */
describe('lead_conversion — the contact keeps the lead’s consent and person fields (#2068)', () => {
  let salesRep: Person;
  beforeAll(async () => {
    salesRep = await signUpPerson(verify, 'rep@flow-conversion.test', {
      name: 'Conversion Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
  }, 120_000);

  const asRep = (object: string, doc: Rec) => verify.hooks.run(object, 'insert', doc, { as: salesRep.token });

  /** The rep's qualified lead for `who`, onto the rep's own account for the same company. */
  const leadOnOwnAccount = async (who: { company: string; email: string }, lead: Rec, contact?: Rec) => {
    const account = await asRep('crm_account', { name: who.company, is_active: true });
    const existing = contact
      ? await asRep('crm_contact', {
        email: who.email, crm_account: account.id, first_name: 'Dora', last_name: 'Diaz', ...contact,
      })
      : undefined;
    const created = await asRep('crm_lead', {
      company: who.company, email: who.email, first_name: 'Dora', last_name: 'Diaz', status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000, ...lead,
    });
    // The fixture is what the card measured: the lead really holds the flags.
    for (const key of ['do_not_call', 'email_opt_out'] as const) {
      if (key in lead) expect(created[key], `the lead lost ${key}`).toBe(lead[key]);
    }
    return { account, existing, lead: created };
  };

  /** Convert as the rep (no opportunity) and read back the contact the lead now points at. */
  const convert = async (leadId: string): Promise<Rec> => {
    const done = (await runConversion(leadId, { createOpportunity: false }, salesRep)) as Rec;
    expect(done.error ?? null, 'the conversion failed').toBeNull();
    const [lead] = await verify.rows('crm_lead', { id: leadId });
    expect(lead!.is_converted, 'the lead was not marked converted').toBe(true);
    const [contact] = await verify.rows('crm_contact', { id: lead!.converted_contact });
    expect(contact, 'the lead points at no contact').toBeDefined();
    return contact!;
  };

  /** The owner's welcome prompts for `contact` — what `email_opt_out` silences. */
  const prompts = async (contact: Rec) =>
    (await notificationsTo(verify, salesRep.id, 'contact_welcome'))
      .filter((n) => n.payload?.actionUrl === `/crm_contact/${contact.id}`);

  it('a NEW contact carries both opt-outs, mobile, lead source and salutation', async () => {
    const { lead } = await leadOnOwnAccount(identity(), {
      salutation: 'dr', mobile: '+1-555-0777', lead_source: 'referral', do_not_call: true, email_opt_out: true,
    });
    const contact = await convert(lead.id);
    expect(contact).toMatchObject({
      salutation: 'dr', mobile: '+1-555-0777', lead_source: 'referral', do_not_call: true, email_opt_out: true,
    });
    // The opt-out the product acts on: an opted-out contact raises no prompt.
    expect(await prompts(contact), 'an opted-out contact was announced for a welcome').toHaveLength(0);
  });

  it('a NEW contact copies the flags rather than stamping them: a lead that never opted out stays reachable', async () => {
    const { lead } = await leadOnOwnAccount(identity(), { do_not_call: false, email_opt_out: false });
    const contact = await convert(lead.id);
    expect(contact).toMatchObject({ do_not_call: false, email_opt_out: false });
    // Control for the zero above: the same read finds the prompt when there is one.
    expect(await prompts(contact)).toHaveLength(1);
  });

  // An EXISTING contact: the stricter value wins, flag by flag. Each row is
  // [the contact's flags, the lead's flags, the contact's flags after].
  const T = true;
  const F = false;
  it.each([
    ['both raised', [F, F], [T, T], [T, T]],
    ['never cleared', [T, T], [F, F], [T, T]],
    ['only email opt-out raised', [T, F], [F, T], [T, T]],
    ['only do-not-call raised', [F, T], [T, F], [T, T]],
    ['nothing to raise', [F, F], [F, F], [F, F]],
  ] as const)('an EXISTING contact keeps the stricter value — %s', async (_label, before, from, after) => {
    const { existing, lead } = await leadOnOwnAccount(
      identity(),
      { do_not_call: from[0], email_opt_out: from[1], mobile: '+1-555-0777', lead_source: 'web' },
      { do_not_call: before[0], email_opt_out: before[1], mobile: '+1-555-0100', lead_source: 'event' },
    );
    const contact = await convert(lead.id);
    expect(contact.id, 'the contact was not reused').toBe(existing!.id);
    expect({ do_not_call: contact.do_not_call, email_opt_out: contact.email_opt_out })
      .toEqual({ do_not_call: after[0], email_opt_out: after[1] });
    // Only consent is raised: the reused contact's own facts stand.
    expect(contact).toMatchObject({ mobile: '+1-555-0100', lead_source: 'event' });
  });

  /**
   * Each raise is one TOTAL, PARTITIONING pair of edges: on every shape
   * `get_lead` can bind, exactly one edge out of the decision is live, and the
   * raise is live only for a lead that carries the flag as `true`.
   */
  const edges = (LeadConversionFlow.edges ?? []) as Rec[];
  const SHAPES = (flag: string): Array<[string, Rec, boolean]> => [
    ['leadRecord unbound', {}, false],
    ['leadRecord null', { leadRecord: null }, false],
    ['column absent (driver-memory)', { leadRecord: { id: 'lead_1' } }, false],
    ['column null (driver-sql)', { leadRecord: { [flag]: null } }, false],
    ['flag off', { leadRecord: { [flag]: false } }, false],
    ['flag on', { leadRecord: { [flag]: true } }, true],
  ];
  it.each([
    ['decision_contact_do_not_call', 'do_not_call', 'raise_contact_do_not_call'],
    ['decision_contact_email_opt_out', 'email_opt_out', 'raise_contact_email_opt_out'],
  ])('%s answers with exactly one live edge on every shape', (decision, flag, raise) => {
    const out = edges.filter((e) => e.source === decision);
    expect(out, `${decision} must branch two ways`).toHaveLength(2);
    for (const [shape, vars, raised] of SHAPES(flag)) {
      const live = out.filter((e) => conditionHolds(verify, e.condition, vars));
      expect(live.map((e) => e.target), shape).toHaveLength(1);
      expect(live[0]!.target === raise, `${shape}: raise is ${raised ? 'not ' : ''}taken`).toBe(raised);
    }
  });

  it('a raise writes the literal `true`, never a copy of the lead (a copy would clear an opt-out)', () => {
    for (const [node, flag] of [
      ['raise_contact_do_not_call', 'do_not_call'], ['raise_contact_email_opt_out', 'email_opt_out'],
    ] as const) {
      const config = (LeadConversionFlow.nodes as Rec[]).find((n) => n.id === node)?.config;
      expect(config?.fields, node).toEqual({ [flag]: true });
    }
  });
});

/**
 * Create Opportunity ticked with no amount is refused BEFORE anything is
 * written (#2060 item 2, finding A-01).
 *
 * `crm_opportunity.amount` is required, and the conversion's writes are not
 * one transaction: on 17.7.0 a failed run is not undone. So a submission that
 * reached `create_opportunity` without an amount failed there after
 * `create_account` and `create_contact` had already run, and left an account,
 * a contact, no opportunity and an unconverted lead. The screen's own
 * contract refuses it now, ahead of every node, and the refused run stays
 * open, so the rep adds the amount and submits the same dialog again.
 *
 * Each case compares the refusal and the store in ONE object: "the dialog
 * said no" and "nothing was written" are two claims, and only together are
 * they the fix.
 */
describe('lead_conversion — a ticked Create Opportunity needs an amount before anything is written (#2060 item 2)', () => {
  /** Start the conversion and collect the bag the console submits: every prefilled field. */
  const start = async (leadId: string) => {
    const started = await verify.flows.run('lead_conversion', { recordId: leadId }, { as: rep.token });
    const fields = (((started as Rec).screen ?? (started as Rec).output?.screen)?.fields ?? []) as Rec[];
    const prefilled: Rec = {};
    for (const f of fields) if (f.defaultValue !== undefined) prefilled[f.name] = f.defaultValue;
    return { started, fields, prefilled };
  };

  /** What the conversion left for `who`, as counts. */
  const state = async (who: { company: string; email: string }, leadId: string) => {
    const out = await after(who, leadId);
    return {
      accounts: out.accounts.length, contacts: out.contacts.length, opportunities: out.opportunities.length,
      isConverted: Boolean(out.lead.is_converted), leadStatus: out.lead.status,
    };
  };

  // `null` is what the console posts untouched for a lead with no estimate
  // (the prefill), `''` a cleared box, and an absent key a caller that skips
  // the dialog.
  it.each([
    ['left empty (null)', { opportunityAmount: null }],
    ['cleared (blank)', { opportunityAmount: '' }],
    ['not posted', {}],
  ] as const)('amount %s: refused with nothing written, and the same run converts once it is given', async (_shape, amount) => {
    const who = identity();
    const lead = await unestimatedLead(who);
    const { started, fields, prefilled } = await start(lead.id);
    expect(prefilled.opportunityAmount ?? null, 'fixture: a lead with no estimate prefills no amount').toBeNull();

    const { opportunityAmount: _prefill, ...rest } = prefilled;
    const answers = { ...rest, createOpportunity: true, opportunityName: 'Deal' };
    const refused = await verify.flows.resume(started, { ...answers, ...amount }, { as: rep.token })
      .then(() => undefined, (e: unknown) => e as Rec);
    expect({ code: refused?.code, status: refused?.status, ...(await state(who, lead.id)) }).toEqual({
      code: 'INVALID_SCREEN_INPUT', status: 400,
      accounts: 0, contacts: 0, opportunities: 0, isConverted: false, leadStatus: 'contacted',
    });
    expect(String(refused?.message), 'the refusal names another field').toContain('"opportunityAmount"');
    // The console's half: the descriptor it renders marks the amount required.
    expect(fields.find((f) => f.name === 'opportunityAmount')?.required).toBe(true);

    const done = await verify.flows.resume(started, { ...answers, opportunityAmount: 25_000 }, { as: rep.token });
    expect(done.error ?? null).toBeNull();
    expect(await state(who, lead.id)).toEqual({
      accounts: 1, contacts: 1, opportunities: 1, isConverted: true, leadStatus: 'converted',
    });
    expect((await after(who, lead.id)).opportunities[0]!.amount).toBe(25_000);
  });

  it('control: a lead with an estimate converts with the box ticked and the prefilled amount untouched', async () => {
    const who = identity();
    const lead = await create('crm_lead', {
      company: who.company, email: who.email, first_name: 'Joe', last_name: 'Green',
      status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000,
    });
    const { started, prefilled } = await start(lead.id);
    expect(prefilled.opportunityAmount, 'the estimate no longer prefills the amount').toBe(40_000);

    const done = await verify.flows.resume(started, { ...prefilled, createOpportunity: true }, { as: rep.token });
    expect(done.error ?? null).toBeNull();
    expect(await state(who, lead.id)).toEqual({
      accounts: 1, contacts: 1, opportunities: 1, isConverted: true, leadStatus: 'converted',
    });
    expect((await after(who, lead.id)).opportunities[0]!.amount).toBe(40_000);
  });
});

/**
 * A ticked Create Opportunity with an amount of zero or less is refused
 * BEFORE anything is written (#2060 item 2b).
 *
 * `crm_opportunity`'s `amount_positive` rule refuses an amount of zero or
 * less, and a screen field's `min` is inclusive, so the dialog cannot state
 * "greater than zero". On 18.0.0-next.1 such a submission reached
 * `create_opportunity` after `create_account` and `create_contact` had run:
 * `FLOW_FAILED`, one account, one contact, no opportunity, an unconverted
 * lead. `decision_amount` now turns it away right after the dialog, at a
 * refusing `end`: the resume SUCCEEDS and the run ends `refused` (since
 * #2060 item 2c every refusal in this flow ends that way), and the claim is
 * that outcome and an empty store, compared in one object.
 */
describe('lead_conversion — a ticked Create Opportunity with an amount of zero or less is refused before anything is written (#2060 item 2b)', () => {
  const state = async (who: { company: string; email: string }, leadId: string) => {
    const out = await after(who, leadId);
    return {
      accounts: out.accounts.length, contacts: out.contacts.length, opportunities: out.opportunities.length,
      isConverted: Boolean(out.lead.is_converted), leadStatus: out.lead.status,
    };
  };
  const ticked = (amount: number) => ({ createOpportunity: true, opportunityName: 'Deal', opportunityAmount: amount });

  it.each([['zero', 0], ['negative', -5]] as const)('amount %s: refused with nothing written, and a new run with an amount converts', async (_label, amount) => {
    const who = identity();
    const lead = await qualifiedLead(who);
    const refused = (await runConversion(lead.id, ticked(amount)).catch((e: unknown) => e)) as Rec;
    expect({
      code: refused.code, success: refused.success, status: refused.status, runId: refused.runId,
      ...(await state(who, lead.id)),
    }).toEqual({
      code: undefined, success: true, status: 'refused', runId: undefined,
      accounts: 0, contacts: 0, opportunities: 0, isConverted: false, leadStatus: 'qualified',
    });
    expect(String(refused.refusalMessage ?? ''), 'the rep is not told why').not.toBe('');

    expect((await runConversion(lead.id, ticked(25_000))).error ?? null).toBeNull();
    expect(await state(who, lead.id)).toEqual({
      accounts: 1, contacts: 1, opportunities: 1, isConverted: true, leadStatus: 'converted',
    });
    expect((await after(who, lead.id)).opportunities[0]!.amount).toBe(25_000);
  });

  it('control: an unticked box converts without an opportunity whatever amount is posted', async () => {
    const who = identity();
    const lead = await qualifiedLead(who);
    expect((await runConversion(lead.id, { createOpportunity: false, opportunityAmount: 0 })).error ?? null).toBeNull();
    expect(await state(who, lead.id)).toEqual({
      accounts: 1, contacts: 1, opportunities: 0, isConverted: true, leadStatus: 'converted',
    });
  });

  it('decision_amount answers with exactly one live edge on every shape', () => {
    const out = (LeadConversionFlow.edges as Rec[]).filter((e) => e.source === 'decision_amount');
    expect(out, 'decision_amount must branch two ways').toHaveLength(2);
    for (const [shape, vars, refuse] of [
      ['unticked, no amount', { createOpportunity: false, opportunityAmount: null }, false],
      ['unticked, zero', { createOpportunity: false, opportunityAmount: 0 }, false],
      ['ticked, zero', { createOpportunity: true, opportunityAmount: 0 }, true],
      ['ticked, negative', { createOpportunity: true, opportunityAmount: -5 }, true],
      ['ticked, a cent', { createOpportunity: true, opportunityAmount: 0.01 }, false],
      ['ticked, positive', { createOpportunity: true, opportunityAmount: 25_000 }, false],
      // Unreachable at runtime (the screen's `required` refuses it first); the edges stay total on it.
      ['ticked, no amount', { createOpportunity: true, opportunityAmount: null }, false],
    ] as Array<[string, Rec, boolean]>) {
      const live = out.filter((e) => conditionHolds(verify, e.condition, vars));
      expect(live, shape).toHaveLength(1);
      expect(live[0]!.target === 'refuse_nonpositive_amount', shape).toBe(refuse);
    }
  });
});

/**
 * A sales REP converts a lead into a NEW account (#2016).
 *
 * `sales_rep` may read `crm_account.annual_revenue` but not edit it, and the
 * conversion runs as its caller, so while `create_account` copied the lead's
 * revenue every rep's conversion into a new account failed there with nothing
 * written. The account is still the rep's own write; the revenue alone is
 * written by `lead_conversion_account_revenue`, a `runAs: 'system'` flow that
 * only a parent's `subflow` node can start.
 */
describe('lead_conversion — a rep converts into a NEW account, and the revenue comes with it (#2016)', () => {
  let salesRep: Person;
  let marketer: Person;
  let admin: string;
  beforeAll(async () => {
    salesRep = await signUpPerson(verify, 'rep-new-account@flow-conversion.test', {
      name: 'New Account Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    marketer = await signUpPerson(verify, 'marketer@flow-conversion.test', {
      name: 'Conversion Marketer', permissionSets: ['marketing_user'],
    });
    admin = await verify.signIn();
  }, 120_000);

  /** A qualified lead owned by `owner`, for a company no account carries yet. */
  const leadOf = async (owner: Person, revenue: number | null, on: VerifyStack = verify) => {
    const who = identity();
    const [lead] = await on.seed('crm_lead', [{
      company: who.company, email: who.email, first_name: 'Rita', last_name: 'Ruiz', status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000,
      owner_id: owner.id, ...(revenue === null ? {} : { annual_revenue: revenue }),
    }]);
    return { who, lead: lead! };
  };

  /** The run's refusal as its ADR-0112 envelope, or `null` when the call succeeded. */
  const refusalOf = (call: Promise<unknown>): Promise<Rec | null> =>
    call.then(() => null, (e: Rec) => ({ code: e?.code, status: e?.status ?? e?.statusCode }));

  it.each([
    ['a sales rep', () => salesRep, 4_200_000],
    ['a sales rep, lead with no revenue', () => salesRep, null],
    ['a sales manager', () => rep, 4_200_000],
  ] as const)('%s: converted into a new account that carries the lead’s revenue', async (_label, by, revenue) => {
    const person = by();
    const { who, lead } = await leadOf(person, revenue);
    const done = await runConversion(lead.id, undefined, person);
    expect(done.error ?? null).toBeNull();

    const out = await after(who, lead.id);
    const organization = (await verify.contextFor(person.token)).tenantId;
    expect({
      accounts: out.accounts.length, contacts: out.contacts.length, opportunities: out.opportunities.length,
      isConverted: out.lead.is_converted, convertedAccount: out.lead.converted_account,
    }).toEqual({ accounts: 1, contacts: 1, opportunities: 1, isConverted: true, convertedAccount: out.accounts[0]!.id });
    // The account is the converter's own, in the converter's organization;
    // the elevated copy changes none of that.
    expect(out.accounts[0]).toMatchObject({
      annual_revenue: revenue, owner_id: person.id, created_by: person.id, organization_id: organization,
    });
  });

  it('the revenue lock stands: the rep still may not write annual_revenue on that account', async () => {
    const { who, lead } = await leadOf(salesRep, 4_200_000);
    await runConversion(lead.id, { createOpportunity: false }, salesRep);
    const [account] = (await after(who, lead.id)).accounts;
    expect(account?.owner_id, 'fixture: the rep owns the converted account').toBe(salesRep.id);

    const refused = await refusalOf(
      verify.hooks.run('crm_account', 'update', { id: account!.id, annual_revenue: 1 }, { as: salesRep.token }),
    );
    expect(refused).toEqual({ code: 'PERMISSION_DENIED', status: 403 });
    expect((await verify.rows('crm_account', { id: account!.id }))[0]?.annual_revenue).toBe(4_200_000);
  });

  it.each([
    ['a sales rep', () => salesRep.token],
    ['the admin', () => admin],
  ] as const)('%s cannot start lead_conversion_account_revenue directly — only a subflow node can', async (_label, token) => {
    const { who, lead } = await leadOf(rep, 4_200_000);
    await runConversion(lead.id, { createOpportunity: false });
    const [account] = (await after(who, lead.id)).accounts;

    const refused = await refusalOf(verify.flows.run(
      'lead_conversion_account_revenue', { accountId: account!.id, annualRevenue: 999 }, { as: token() },
    ));
    expect(refused).toEqual({ code: 'PERMISSION_DENIED', status: 403 });
    expect((await verify.rows('crm_account', { id: account!.id }))[0]?.annual_revenue).toBe(4_200_000);
  });

  it('a marketing user converts into a new company of their own — the default set is what lets them (#2231)', async () => {
    // `marketing_user` grants no account create. Every signed-in member of this
    // boot also holds the app's default set `crm_user` (own-record create and
    // edit on accounts and contacts) as the baseline `objectstack serve` hands
    // out, so the conversion lands and the account is the marketer's own. The
    // refusal this case used to pin — a caller WITHOUT account create — is
    // measured in the block below, on a boot where the default set has not
    // been granted.
    const { who, lead } = await leadOf(marketer, 4_200_000);
    const done = await runConversion(lead.id, { createOpportunity: false }, marketer);
    expect(done.error ?? null).toBeNull();
    const out = await after(who, lead.id);
    expect({ accounts: out.accounts.length, isConverted: out.lead.is_converted, owner: out.accounts[0]?.owner_id })
      .toEqual({ accounts: 1, isConverted: true, owner: marketer.id });
  });

  /**
   * A caller who may NOT create accounts converts nothing into a new company.
   *
   * The elevation covers the revenue column only, so the account is still
   * created under the converting user's object grant. Creating the whole
   * account in the system flow was measured to leave an account behind for
   * such a caller, written past `allowCreate: false`, before the run failed at
   * `create_contact`.
   *
   * Since #2231 no signed-in member of a self-hosted boot is such a caller: the
   * app's default set grants own-record account create to everyone. A managed
   * environment before an administrator grants that set is where the caller
   * still exists, so this boot models it — the platform's SecurityPlugin built
   * bare, without the app's default set as the baseline — on a configuration
   * built again, since the shared boot of this one is live.
   */
  describe('before the default set is granted (managed environment)', () => {
    let managed: VerifyStack;
    let bareMarketer: Person;
    beforeAll(async () => {
      managed = await bootStack(await buildArtifactAgain(), bootOptions({ security: new SecurityPlugin() }));
      bareMarketer = await signUpPerson(managed, 'marketer-managed@flow-conversion.test', {
        name: 'Managed Marketer', permissionSets: ['marketing_user'],
      });
    }, 120_000);
    afterAll(() => managed?.stop());

    it('a marketing user, who may not create accounts there, still converts nothing into a new company', async () => {
      const { who, lead } = await leadOf(bareMarketer, 4_200_000, managed);
      const refused = await refusalOf(runConversion(lead.id, { createOpportunity: false }, bareMarketer, managed));
      const out = await after(who, lead.id, managed);
      expect({ ...refused, accounts: out.accounts.length, isConverted: out.lead.is_converted }).toEqual({
        code: 'FLOW_FAILED', status: 400, accounts: 0, isConverted: false,
      });
    });
  });
});

/**
 * A CONTACTED lead converts to `status: 'converted'`, whoever converts it
 * (#2134).
 *
 * The lead the card measured sat at `contacted` with `is_converted: true` and
 * all three `converted_*` links, and the suspicion was that `mark_converted`
 * lost `status` for some converting identity. Measured on the real engine, it
 * does not: the rep, the manager and the admin each leave a `contacted` lead —
 * the stage the measured lead was in, which every block above skips by starting
 * from `qualified` — at `converted`, in the same write as `is_converted`. What
 * reset the measured lead was the seed replay on the next boot, pinned across a
 * real restart in `test/lead-seed-replay.test.ts`.
 */
describe('lead_conversion — a contacted lead ends at status converted for every converting identity (#2134)', () => {
  const people: Record<string, Person> = {};
  beforeAll(async () => {
    people.rep = await signUpPerson(verify, 'rep-contacted@flow-conversion.test', {
      name: 'Contacted Lead Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    people.manager = rep;
    const admin = await verify.signIn();
    people.admin = { token: admin, id: String((await verify.contextFor(admin)).userId) };
  }, 120_000);

  it.each([['a sales rep', 'rep'], ['a sales manager', 'manager'], ['the admin', 'admin']] as const)(
    '%s converts a contacted lead and it reads converted',
    async (_label, key) => {
      const person = people[key]!;
      const who = identity();
      const lead = await verify.hooks.run('crm_lead', 'insert', {
        company: who.company, email: who.email, first_name: 'Cora', last_name: 'Cole', status: 'contacted',
      }, { as: person.token });
      expect(lead.status, 'fixture: the lead starts at contacted').toBe('contacted');
      const done = await runConversion(lead.id, { createOpportunity: false }, person);
      const [stored] = await verify.rows('crm_lead', { id: lead.id });
      expect({ error: done.error ?? null, status: stored?.status, isConverted: stored?.is_converted }).toEqual({
        error: null, status: 'converted', isConverted: true,
      });
    },
  );
});

/**
 * The converted contact takes the account's primary flag only when the account
 * has none (#2060 item 9, A-15).
 *
 * `create_contact` used to write `is_primary: true` on every conversion, so a
 * lead converted into an account that already had a primary contact gave it a
 * second one (measured on 18.0.0-next.3: both flagged). With one primary per
 * account kept by `contact_primary_per_account`, the same `true` would instead
 * take the flag from the account's established contact. So the conversion asks
 * first: `find_account_primary`, then `is_primary` only when it found none.
 */
describe('lead_conversion — the converted contact is the account’s primary only when it has none (#2060 item 9)', () => {
  let salesRep: Person;
  beforeAll(async () => {
    salesRep = await signUpPerson(verify, 'rep-primary@flow-conversion.test', {
      name: 'Primary Contact Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
  }, 120_000);

  /** The rep's qualified lead for a company the rep's account `existing` may already carry. */
  const convertInto = async (existing: 'none' | 'with a primary' | 'without a primary') => {
    const who = identity();
    let incumbent: Rec | undefined;
    if (existing !== 'none') {
      const [account] = await verify.seed('crm_account', [{ name: who.company, is_active: true, owner_id: salesRep.id }]);
      [incumbent] = await verify.seed('crm_contact', [{
        first_name: 'Ida', last_name: 'Incumbent', email: `incumbent${++k}@globex.example.com`,
        crm_account: account!.id, owner_id: salesRep.id, is_primary: existing === 'with a primary',
      }]);
    }
    const [lead] = await verify.seed('crm_lead', [{
      company: who.company, email: who.email, first_name: 'Nia', last_name: 'Newcomer', status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000,
      owner_id: salesRep.id,
    }]);
    const done = await runConversion(lead!.id, { createOpportunity: false }, salesRep);
    expect(done.error ?? null).toBeNull();
    const out = await after(who, lead!.id);
    const converted = out.contacts.find((c) => c.email === who.email);
    return { out, converted, incumbent: incumbent && out.contacts.find((c) => c.id === incumbent!.id) };
  };

  it('into a new account, the converted contact is its primary contact', async () => {
    const { out, converted } = await convertInto('none');
    expect({ contacts: out.contacts.length, primary: converted?.is_primary }).toEqual({ contacts: 1, primary: true });
  });

  it('into an account that has a primary contact, that contact stays primary and the converted one is not', async () => {
    const { out, converted, incumbent } = await convertInto('with a primary');
    expect({
      contacts: out.contacts.length, converted: converted?.is_primary, incumbent: incumbent?.is_primary,
      primaries: out.contacts.filter((c) => c.is_primary === true).length,
    }).toEqual({ contacts: 2, converted: false, incumbent: true, primaries: 1 });
  });

  it('into an account with contacts but no primary, the converted contact becomes it', async () => {
    const { out, converted, incumbent } = await convertInto('without a primary');
    expect({ contacts: out.contacts.length, converted: converted?.is_primary, incumbent: incumbent?.is_primary })
      .toEqual({ contacts: 2, converted: true, incumbent: false });
  });
});

/**
 * The proposed Opportunity Name tells the new deal from the account's others
 * (#2243). It used to be the company alone, so an account with three deals got
 * a fourth that read exactly like them in its Related list and every picker.
 * Now: "<company> – <need type label>", or "<company> – <conversion date>"
 * when the lead names no need type. The LABEL, never the stored value — the
 * `support` case is the one whose label and value differ beyond case.
 */
/** Every entry of a .xlsx (a zip), inflated and joined: read through its central directory. */
const zipText = (zip: Buffer): string => {
  const out: string[] = [];
  let at = zip.readUInt32LE(zip.lastIndexOf('PK\x05\x06', undefined, 'latin1') + 16);
  while (zip.readUInt32LE(at) === 0x02014b50) {
    const [method, size, local] = [zip.readUInt16LE(at + 10), zip.readUInt32LE(at + 20), zip.readUInt32LE(at + 42)];
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const body = zip.subarray(start, start + size);
    out.push((method === 0 ? body : inflateRawSync(body)).toString('utf8'));
    at += 46 + zip.readUInt16LE(at + 28) + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
  }
  return out.join('\n');
};

describe('lead_conversion — the proposed Opportunity Name is "<company> – <need type>" or "<company> – <date>" (#2243)', () => {
  const proposedName = async (leadId: string) => {
    const started = await verify.flows.run('lead_conversion', { recordId: leadId }, { as: rep.token });
    const fields = (((started as Rec).screen ?? (started as Rec).output?.screen)?.fields ?? []) as Rec[];
    return fields.find((f) => f.name === 'opportunityName')?.defaultValue;
  };
  const leadWith = (who: { company: string; email: string }, extra: Rec = {}) => create('crm_lead', {
    company: who.company, email: who.email, first_name: 'Joe', last_name: 'Green', status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000, ...extra,
  });

  it('names the need type by its label', async () => {
    const who = identity();
    expect(await proposedName((await leadWith(who, { need_type: 'expansion' })).id)).toBe(`${who.company} – Expansion`);
    const other = identity();
    expect(await proposedName((await leadWith(other, { need_type: 'support' })).id)).toBe(`${other.company} – Support & Maintenance`);
  });

  // Every option the field offers, read off the field, so an option added
  // there is covered here.
  it.each(Lead.fields.need_type.options!.map(({ label, value }) => [value, label] as const))(
    'need type %s proposes its label %s', async (value, label) => {
      const who = identity();
      expect(await proposedName((await leadWith(who, { need_type: value })).id)).toBe(`${who.company} – ${label}`);
    },
  );

  // The label is the reader's (#3043): it used to be the English one in every
  // organization. The conversion is started through the console's own door,
  // which carries the user's language as `Accept-Language`.
  const proposedIn = async (leadId: string, locale?: string): Promise<string> => {
    const res = await verify.raw('/api/v1/automation/lead_conversion/trigger', {
      method: 'POST',
      headers: {
        'content-type': 'application/json', authorization: `Bearer ${rep.token}`,
        ...(locale ? { 'accept-language': locale } : {}),
      },
      body: JSON.stringify({ recordId: leadId, objectName: 'crm_lead' }),
    });
    const body = (await res.json()) as Rec;
    const screen = (body.data ?? body).screen;
    expect(screen?.nodeId, JSON.stringify(body)).toBe('screen_1');
    return (screen.fields as Rec[]).find((f) => f.name === 'opportunityName')!.defaultValue;
  };
  const packLabels = (locale: string): Record<string, string> =>
    (CrmTranslations as Rec)[locale].objects.crm_lead.fields.need_type.options;
  const OPTIONS = Lead.fields.need_type.options!;

  it.each(['en', 'zh-CN', 'ja-JP', 'es-ES'])('names every need type in the language of a %s reader', async (locale) => {
    const labels = packLabels(locale);
    for (const { value, label } of OPTIONS) {
      const who = identity();
      const lead = await leadWith(who, { need_type: value });
      const name = await proposedIn(lead.id, locale);
      expect(name, value).toBe(`${who.company} – ${labels[value]}`);
      if (locale === 'en') expect(name, value).toBe(`${who.company} – ${label}`);
      else expect(name, `${value} still reads in English`).not.toContain(label);
    }
  });

  it('a request that names no language takes the organization\'s', async () => {
    const setLanguage = async (value: string | null) => {
      const put = await verify.raw('/api/settings/localization', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${await verify.signIn()}` },
        body: JSON.stringify({ locale: value }),
      });
      expect(put.status, await put.text()).toBe(200);
    };
    const who = identity();
    const lead = await leadWith(who, { need_type: 'expansion' });
    await setLanguage('zh-CN');
    try {
      expect(await proposedIn(lead.id)).toBe(`${who.company} – ${packLabels('zh-CN').expansion}`);
    } finally {
      await setLanguage(null);
    }
    expect(await proposedIn(lead.id)).toBe(`${who.company} – Expansion`);
  });

  it('a stored value the field no longer offers falls back to the date, in any language', async () => {
    const who = identity();
    const lead = await leadWith(who);
    // The engine refuses an unknown option, so the row is made as an upgrade
    // leaves it: written beneath the engine.
    await verify.kernel.getService<Rec>('objectql').getDriver('crm_lead').update('crm_lead', lead.id, { need_type: 'retired_option' }, { bypassTenantAudit: true });
    expect((await verify.rows('crm_lead', { id: lead.id }))[0]!.need_type).toBe('retired_option');
    expect(await proposedIn(lead.id, 'zh-CN')).toBe(`${who.company} – ${today()}`);
    expect(await proposedIn(lead.id, 'en')).toBe(`${who.company} – ${today()}`);
  });

  it('the label field stays off every screen and out of the import template', async () => {
    const field = Lead.fields.need_type_label as Rec;
    expect({ type: field.type, hidden: field.hidden }).toEqual({ type: 'formula', hidden: true });
    // The grouping the form and the default record page are drawn from.
    const drawn = JSON.stringify(deriveFieldGroupLayout(Lead as never));
    expect(drawn, 'control: the need type itself is drawn').toContain('"need_type"');
    expect(drawn).not.toContain('need_type_label');
    // No authored list or form names it (the lead has no authored page).
    expect(JSON.stringify(LeadViews)).not.toContain('need_type_label');

    const res = await verify.raw('/api/v1/data/crm_lead/export?template=true', { headers: { authorization: `Bearer ${rep.token}`, 'accept-language': 'en' } });
    expect(res.status).toBe(200);
    const text = zipText(Buffer.from(await res.arrayBuffer()));
    expect(text, 'control: the template carries Need Type').toContain('Need Type');
    expect(text).not.toContain('Need Type (Text)');
    expect(text).not.toContain('need_type_label');
  });

  it('falls back to the conversion date when the lead has no need type', async () => {
    const who = identity();
    expect(await proposedName((await unestimatedLead(who)).id)).toBe(`${who.company} – ${today()}`);
    expect(await proposedIn((await unestimatedLead(identity())).id, 'zh-CN')).toMatch(new RegExp(` – ${today()}$`));
  });

  it('the proposal is what the deal is named when the rep leaves it, and the rep can overwrite it; account matching is unchanged', async () => {
    const kept = identity();
    const account = await create('crm_account', { name: kept.company, is_active: true });
    const lead = await leadWith(kept, { need_type: 'renewal', estimated_amount: 10_000 });
    await runConversion(lead.id, { createOpportunity: true });
    const out = await after(kept, lead.id);
    expect({ accounts: out.accounts.map((a) => a.id), deals: out.opportunities.map((o) => o.name) })
      .toEqual({ accounts: [account.id], deals: [`${kept.company} – Renewal`] });

    const typed = identity();
    const typedLead = await leadWith(typed, { need_type: 'renewal', estimated_amount: 10_000 });
    await runConversion(typedLead.id, { createOpportunity: true, opportunityName: 'Globex FY27 renewal' });
    expect((await after(typed, typedLead.id)).opportunities.map((o) => o.name)).toEqual(['Globex FY27 renewal']);
  });
});
