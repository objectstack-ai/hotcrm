// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import stack, { hookNamed, packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, daysFromNow, runShippedHook, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A member made without the enroll flows meets the same two gates (#2344).
 *
 * #2336 put both enrollment gates (a campaign that is not Planning or In
 * Progress, a person with Email Opt Out ticked) into the two enroll flows,
 * which Enroll Members and Add to Campaign reach the insert through. The
 * Campaign Members panel's **New**, an import run as the user and REST create
 * the member directly, and answered 201 on a Completed campaign with an
 * opted-out lead (measured on 18.2.0 at `0f17c6c`).
 * `campaign_member_enrollment_gate` now refuses those on the object.
 *
 * The gate is written twice, as CEL in the flows and as JS in the hook, because
 * a lowered hook body cannot import and a flow edge cannot call a hook. The
 * first block below is what holds the two copies together: it drives the flow
 * door and the REST door over EVERY campaign status `crm_campaign` declares and
 * both opt-out states, and asks for the same verdict in the same words. A
 * status added to the object later is driven through both without an edit
 * here.
 *
 * Every door is driven as a marketing user, who may enroll, through
 * `@objectstack/verify` over the shipped app; the panel's New is the same
 * `POST /api/v1/data/crm_campaign_member` the REST cases send.
 */

let verify: VerifyStack;
let marketer: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  marketer = await signUpPerson(verify, 'marketer@campaign-member-direct-create-gates.test', {
    name: 'Direct Marketer', positions: ['crm_marketing_user'], permissionSets: ['marketing_user'],
  });
}, 180_000);

const campaignOf = async (status: string): Promise<Rec> => (await verify.seed('crm_campaign', [{
  name: `Direct ${status} ${++k}`, status, start_date: daysFromNow(-30), end_date: daysFromNow(30), owner_id: marketer.id,
}]))[0]!;

const leadOf = async (over: Rec = {}): Promise<Rec> => (await verify.seed('crm_lead', [{
  first_name: 'Dee', last_name: `Direct ${++k}`, company: `Direct Co ${k}`, email: `lead${k}@campaign-member-direct-create-gates.test`,
  status: 'new', is_converted: false, email_opt_out: false, owner_id: marketer.id, ...over,
}]))[0]!;

const contactOf = async (over: Rec = {}): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Direct Account ${++k}`, owner_id: marketer.id }]);
  return (await verify.seed('crm_contact', [{
    first_name: 'Cy', last_name: `Direct ${k}`, crm_account: account!.id, department: 'engineering',
    email: `contact${k}@campaign-member-direct-create-gates.test`, email_opt_out: false, owner_id: marketer.id, ...over,
  }]))[0]!;
};

/** The flow door: Add to Campaign, which starts the side's enroll flow. */
const addLead = (leadId: string, campaignId: string) =>
  verify.actions.run('crm_lead', 'create_campaign', { as: marketer.token, recordId: leadId, params: { campaignId } }) as Promise<Rec>;
const addContact = (contactId: string, campaignId: string) =>
  verify.actions.run('crm_contact', 'add_contact_to_campaign', { as: marketer.token, recordId: contactId, params: { campaignId } }) as Promise<Rec>;

/** The direct doors: the panel's New and REST are this one request. */
const create = async (doc: Rec) => {
  const res = await verify.apiAs(marketer.token, 'POST', '/data/crm_campaign_member', doc);
  return { status: res.status, body: (await res.json()) as Rec };
};
const edit = async (id: string, doc: Rec) => {
  const res = await verify.apiAs(marketer.token, 'PATCH', `/data/crm_campaign_member/${id}`, doc);
  return { status: res.status, body: (await res.json()) as Rec };
};

const membersOf = (campaignId: string) => verify.rows('crm_campaign_member', { crm_campaign: campaignId });

const SIDES = [
  { side: 'lead', add: addLead, person: leadOf, column: 'crm_lead' },
  { side: 'contact', add: addContact, person: contactOf, column: 'crm_contact' },
] as const;

/** Every status the campaign object declares, read off the shipped metadata. */
const CAMPAIGN_STATUSES: string[] = ((((stack as Rec).objects as Rec[]).find((o) => o.name === 'crm_campaign')!
  .fields.status.options) as Rec[]).map((o) => String(o.value));

describe('the direct door answers as the flow door does (#2344)', () => {
  it('drives every declared campaign status, so a new one is checked on both doors', () => {
    expect(CAMPAIGN_STATUSES, 'the statuses the gate was written against').toEqual(
      expect.arrayContaining(['planning', 'in_progress', 'completed', 'aborted']),
    );
  });

  it.each(SIDES.flatMap((s) => CAMPAIGN_STATUSES.map((status) => [s.side, status, s] as const)))(
    '%s side, %s campaign: the same verdict, in the same words',
    async (_side, status, s) => {
      const campaign = await campaignOf(status);
      const viaFlow = await s.add((await s.person()).id, campaign.id);
      const person = await s.person();
      const direct = await create({ crm_campaign: campaign.id, [s.column]: person.id, status: 'sent' });

      if (viaFlow.status === 'refused') {
        expect([direct.status, direct.body?.code], JSON.stringify(direct.body)).toEqual([400, 'VALIDATION_FAILED']);
        expect(direct.body?.userMessage, 'the direct refusal reads as the flow refusal').toBe(viaFlow.refusalMessage);
        expect((await membersOf(campaign.id)).filter((m) => m[s.column] === person.id)).toHaveLength(0);
      } else {
        expect(viaFlow, 'fixture: the flow door enrolled').toMatchObject({ success: true, output: { enrolled: true } });
        expect(direct.status, JSON.stringify(direct.body)).toBe(201);
      }
    },
  );

  it.each(SIDES)('$side side, opted out: refused 403 in the flow\'s words, and no member is written', async (s) => {
    const campaign = await campaignOf('in_progress');
    const person = await s.person({ email_opt_out: true });
    const viaFlow = await s.add(person.id, campaign.id);
    expect(viaFlow, 'fixture: the flow door refused').toMatchObject({ status: 'refused' });

    const direct = await create({ crm_campaign: campaign.id, [s.column]: person.id, status: 'sent' });
    expect([direct.status, direct.body?.code], JSON.stringify(direct.body)).toEqual([403, 'FORBIDDEN']);
    expect(direct.body?.userMessage, 'the direct refusal reads as the flow refusal').toBe(viaFlow.refusalMessage);
    expect(await membersOf(campaign.id)).toHaveLength(0);
  });

  it('a closed campaign is named before an opted-out person, as the flows order them', async () => {
    const campaign = await campaignOf('completed');
    const direct = await create({ crm_campaign: campaign.id, crm_lead: (await leadOf({ email_opt_out: true })).id, status: 'sent' });
    expect([direct.status, direct.body?.code], JSON.stringify(direct.body)).toEqual([400, 'VALIDATION_FAILED']);
  });
});

/**
 * The same refusal, in the same words, in every language the app ships (#2774).
 *
 * The block above compares the doors in English, the language both sources are
 * written in. A locale pack translates the hook's refusal and the flow's as
 * separate rows, and nothing held those rows together: on 6.6.0 zh-CN told a
 * user the lead 「已拒收邮件」 at the panel's New and 「已退订邮件」 at Add to
 * Campaign, with ja-JP and es-ES split the same way. These read each pack and
 * ask the flow's row, with the name it interpolates swapped for the hook's
 * param, to BE the hook's row.
 */
describe('an opted-out person is refused in one sentence per locale, whichever door refused (#2774)', () => {
  const LOCALES = ['zh-CN', 'ja-JP', 'es-ES'] as const;
  /** `{{ leadRecord.full_name }}`, or the contact's with its `default:` filter. */
  const NAME = /\{\{\s*(?:lead|contact)Record\.full_name(?:\s*\|\s*default:\s*"([^"]*)")?\s*\}\}/;
  const rowsOf = (locale: string) => {
    const pack = packFor(locale) as Rec;
    const hook = pack.hooks.campaign_member_enrollment_gate.refusals.FORBIDDEN as Rec;
    return {
      pack,
      hook,
      leadFlow: String(pack.flows.campaign_lead_member_enroll.refusals.refuse_lead_opted_out.message),
      contactFlow: String(pack.flows.campaign_contact_member_enroll.refusals.refuse_contact_opted_out.message),
    };
  };

  it.each(LOCALES)('%s: the flow refusal is the hook refusal, for a lead, a named contact and an unnamed one', (locale) => {
    const { hook, leadFlow, contactFlow } = rowsOf(locale);
    expect(leadFlow.replace(NAME, '{{lead}}'), 'lead').toBe(hook.message);
    expect(contactFlow.replace(NAME, '{{contact}}'), 'named contact').toBe(hook.reasons.contact_named.message);
    // The flow names a contact with no name by the filter's default; the hook
    // answers its `contact` reason for the same record.
    const fallback = NAME.exec(contactFlow)?.[1];
    expect(fallback, 'the contact row carries a default name').toBeTruthy();
    expect(contactFlow.replace(NAME, fallback!), 'unnamed contact').toBe(hook.reasons.contact.message);
  });

  it.each(LOCALES)('%s: Email Opt Out carries one label on the lead and on the contact', (locale) => {
    const { pack } = rowsOf(locale);
    const label = pack.objects.crm_lead.fields.email_opt_out.label;
    expect(label).toBeTruthy();
    expect(pack.objects.crm_contact.fields.email_opt_out.label).toBe(label);
  });

  it('zh-CN: every sentence about the rule uses the field\'s own label, and keeps 「退订」 for the member status', () => {
    const { pack, hook, leadFlow, contactFlow } = rowsOf('zh-CN');
    const label = String(pack.objects.crm_lead.fields.email_opt_out.label);
    const batch = pack.flows.campaign_enrollment as Rec;
    const sentences = [
      hook.message, hook.reasons.contact.message, hook.reasons.contact_named.message, leadFlow, contactFlow,
      batch.refusals.end_refused.message, batch.screens.result.description,
    ].map(String);
    for (const sentence of sentences) {
      expect(sentence, sentence).toContain(label);
      expect(sentence, sentence).not.toContain('退订');
    }
    expect(pack.objects.crm_campaign_member.fields.status.options.unsubscribed).toBe('已退订');
  });
});

describe('what still passes (#2344)', () => {
  it('a system write: the seed stores a member of a Completed campaign naming an opted-out lead', async () => {
    const campaign = await campaignOf('completed');
    const lead = await leadOf({ email_opt_out: true });
    await verify.seed('crm_campaign_member', [{ crm_campaign: campaign.id, crm_lead: lead.id, status: 'sent' }]);
    expect((await membersOf(campaign.id)).map((m) => m.crm_lead)).toEqual([lead.id]);
  });

  it('an edit that moves nothing: Responded on a Completed campaign\'s member, the form re-sending its campaign and lead', async () => {
    const campaign = await campaignOf('completed');
    const lead = await leadOf();
    const [member] = await verify.seed('crm_campaign_member', [{ crm_campaign: campaign.id, crm_lead: lead.id, status: 'sent' }]);
    const edited = await edit(member!.id, { crm_campaign: campaign.id, crm_lead: lead.id, status: 'responded' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await verify.rows('crm_campaign_member', { id: member!.id }))[0]?.status).toBe('responded');
  });

  it('an edit that moves nothing: Unsubscribed on a member whose lead already opted out', async () => {
    const campaign = await campaignOf('in_progress');
    const lead = await leadOf({ email_opt_out: true });
    const [member] = await verify.seed('crm_campaign_member', [{ crm_campaign: campaign.id, crm_lead: lead.id, status: 'sent' }]);
    const edited = await edit(member!.id, { status: 'unsubscribed' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
  });
});

describe('campaign_member_enrollment_gate_update: an edit that moves a member is checked like a create (#2344)', () => {
  it('moving a member to a Completed campaign is refused, and the member stays where it was', async () => {
    const open = await campaignOf('in_progress');
    const closed = await campaignOf('completed');
    const [member] = await verify.seed('crm_campaign_member', [{ crm_campaign: open.id, crm_lead: (await leadOf()).id, status: 'sent' }]);
    const edited = await edit(member!.id, { crm_campaign: closed.id });
    expect([edited.status, edited.body?.code], JSON.stringify(edited.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect((await verify.rows('crm_campaign_member', { id: member!.id }))[0]?.crm_campaign).toBe(open.id);
  });

  it('moving a member to an opted-out lead is refused, and the member keeps its lead', async () => {
    const campaign = await campaignOf('in_progress');
    const lead = await leadOf();
    const [member] = await verify.seed('crm_campaign_member', [{ crm_campaign: campaign.id, crm_lead: lead.id, status: 'sent' }]);
    const edited = await edit(member!.id, { crm_lead: (await leadOf({ email_opt_out: true })).id });
    expect([edited.status, edited.body?.code], JSON.stringify(edited.body)).toEqual([403, 'FORBIDDEN']);
    expect((await verify.rows('crm_campaign_member', { id: member!.id }))[0]?.crm_lead).toBe(lead.id);
  });
});

describe('the gate holds in the body that ships (#2344)', () => {
  // The boot above runs the hook in-process; the artifact ships its lowered
  // body and runs it in the runtime's QuickJS sandbox. These run that body.
  const gate = hookNamed('campaign_member_enrollment_gate');
  const insert = (input: Rec, as?: string): Promise<Rec | null> =>
    runShippedHook(verify, gate, { event: 'beforeInsert', as, input }).then(() => null, (e: Rec) => e);

  it('refuses a closed campaign and an opted-out person, with the envelope the REST door answers', async () => {
    const closed = await insert({ crm_campaign: (await campaignOf('aborted')).id, crm_lead: (await leadOf()).id }, marketer.token);
    expect([closed?.name, closed?.code, closed?.status]).toEqual(['SandboxError', 'VALIDATION_FAILED', 400]);
    const optedOut = await insert({ crm_campaign: (await campaignOf('planning')).id, crm_contact: (await contactOf({ email_opt_out: true })).id }, marketer.token);
    expect([optedOut?.name, optedOut?.code, optedOut?.status]).toEqual(['SandboxError', 'FORBIDDEN', 403]);
  });

  it('lets an open campaign and an opted-in person through, and lets a write with no user through', async () => {
    expect(await insert({ crm_campaign: (await campaignOf('in_progress')).id, crm_lead: (await leadOf()).id }, marketer.token)).toBeNull();
    expect(await insert({ crm_campaign: (await campaignOf('completed')).id, crm_lead: (await leadOf({ email_opt_out: true })).id })).toBeNull();
  });
});

/**
 * A campaign that is not open, refused in the same words in every language the
 * app ships (#2778).
 *
 * The first block of this file compares the doors in English, the language
 * both sources are written in. A locale pack translates the hook's refusal and
 * each flow's as separate rows, and nothing held those rows together: on 6.6.0
 * zh-CN told a user the campaign 「未开放报名」 at the panel's New and
 * 「不在可加入成员的状态」 at Add to Campaign, with other quotes around the
 * two statuses and another closing sentence, and ja-JP said 「参加受付中では
 * ない」 and 追加 at one door, 「メンバー登録を受け付けていない」 and 登録 at
 * the other.
 * These read each pack and ask every flow row to BE the hook's row once the
 * name it carries is put in the hook's terms.
 */
describe('a campaign that is not open is refused in one sentence per locale, whichever door refused (#2778)', () => {
  const LOCALES = ['zh-CN', 'ja-JP', 'es-ES'] as const;
  /** `{{ campaignRecord.name | default: "…" }}`: the campaign's name, or the words for one with no name to show. */
  const NAME = /\{\{\s*campaignRecord\.name\s*\|\s*default:\s*"([^"]*)"\s*\}\}/;
  const rowsOf = (locale: string) => {
    const pack = packFor(locale) as Rec;
    return {
      hook: pack.hooks.campaign_member_enrollment_gate.refusals.VALIDATION_FAILED as Rec,
      addToCampaign: (['campaign_lead_member_enroll', 'campaign_contact_member_enroll'] as const).map(
        (flow) => [flow, String(pack.flows[flow].refusals.refuse_campaign_not_open.message)] as const,
      ),
      enrollMembers: String(pack.flows.campaign_enrollment.refusals.refuse_not_open.message),
    };
  };

  it.each(LOCALES)('%s: Add to Campaign refuses in the hook\'s words, for a named campaign and for one with no name', (locale) => {
    const { hook, addToCampaign } = rowsOf(locale);
    for (const [flow, row] of addToCampaign) {
      expect(row.replace(NAME, '{{campaign}}'), `${flow}, named`).toBe(hook.reasons.named.message);
      // The flow names a campaign it could not read by the filter's default;
      // the hook answers its bare message for the same record.
      const fallback = NAME.exec(row)?.[1];
      expect(fallback, `${flow}: the row carries a default name`).toBeTruthy();
      expect(row.replace(NAME, () => fallback!), `${flow}, no name`).toBe(hook.message);
    }
  });

  it.each(LOCALES)('%s: Enroll Members says the same of the campaign it was run on', (locale) => {
    const { hook, enrollMembers } = rowsOf(locale);
    // Enroll Members runs on one campaign and calls it "this campaign", so only
    // the subject differs: everything the hook says after the name is the rest.
    const named = String(hook.reasons.named.message);
    expect(named.startsWith('{{campaign}}'), 'fixture: the hook row opens with the campaign').toBe(true);
    const said = named.slice('{{campaign}}'.length);
    expect(enrollMembers.endsWith(said), `${enrollMembers}\n  does not end with\n${said}`).toBe(true);
    const subject = enrollMembers.slice(0, enrollMembers.length - said.length);
    expect(subject.trim(), 'the row names the campaign in words').not.toBe('');
    expect(subject, 'the row interpolates nothing').not.toContain('{{');
  });
});
