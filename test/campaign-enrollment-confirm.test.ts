// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, daysFromNow, type Person } from './helpers/verify-stack';
import { screenOf } from './helpers/enroll-members';

type Rec = Record<string, any>;

/**
 * Enroll Members asks before it writes (#3100): after the criteria a screen
 * says how many people will be added, how many are already members and how many
 * are skipped, and nobody is on the campaign until it is confirmed.
 *
 * The number shown must be the number added, so the cases compare the two on a
 * run of their own segment: status `contacted` / department `hr`, over people
 * this file writes.
 */

let verify: VerifyStack;
let marketer: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  marketer = await signUpPerson(verify, 'marketer@campaign-enrollment-confirm.test', {
    name: 'Confirm Marketer', positions: ['crm_marketing_user'], permissionSets: ['marketing_user'],
  });
}, 120_000);

const BUDGET_MS = 30_000;

const campaignOf = async (over: Rec = {}): Promise<Rec> => (await verify.seed('crm_campaign', [{
  name: `Confirm Push ${++k}`, status: 'in_progress', start_date: daysFromNow(-7), end_date: daysFromNow(30),
  owner_id: marketer.id, ...over,
}]))[0]!;
const leadOf = async (over: Rec = {}): Promise<Rec> => (await verify.seed('crm_lead', [{
  first_name: 'Lena', last_name: `Confirm ${++k}`, company: `Confirm Co ${k}`, email: `lead.${k}@campaign-enrollment-confirm.test`,
  status: 'contacted', is_converted: false, email_opt_out: false, owner_id: marketer.id, ...over,
}]))[0]!;
const contactOf = async (over: Rec = {}): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Confirm Account ${++k}`, owner_id: marketer.id }]);
  return (await verify.seed('crm_contact', [{
    first_name: 'Cora', last_name: `Confirm ${k}`, crm_account: account!.id, department: 'hr',
    email: `contact.${k}@campaign-enrollment-confirm.test`, email_opt_out: false, owner_id: marketer.id, ...over,
  }]))[0]!;
};
const membersOf = (campaignId: string) => verify.rows('crm_campaign_member', { crm_campaign: campaignId });
const memberOf = (campaign: Rec, who: Rec) => verify.seed('crm_campaign_member', [{ crm_campaign: campaign.id, status: 'sent', ...who }]);

const LEADS = { memberSource: 'leads', leadStatus: 'contacted' };
const CONTACTS = { memberSource: 'contacts', contactDepartment: 'hr' };

const resume = async (run: Rec, values: Rec): Promise<Rec> =>
  (await verify.flows.resume(run as never, values, { as: marketer.token })) as Rec;
const start = async (campaign: Rec): Promise<Rec> =>
  (await verify.flows.run('campaign_enrollment', { recordId: campaign.id }, { as: marketer.token })) as Rec;

/** The three counts a screen states, in the order it states them. */
const counts = (answer: Rec): { screen: string; added: number; already: number; skipped: number } => {
  const screen = screenOf(answer);
  const text = String(screen?.description);
  const already = /(\d+) already members/.exec(text);
  const skipped = /(\d+) skipped because they opted out of email or have no email address/.exec(text);
  expect(already && skipped, `no counts on the screen: ${text}`).toBeTruthy();
  return { screen: String(screen?.nodeId), added: Number(/^(\d+) (?:to be )?added to/.exec(text)?.[1] ?? 0), already: Number(already![1]), skipped: Number(skipped![1]) };
};

describe('Enroll Members says how many it will add, and adds that many (#3100)', () => {
  it.each([
    ['leads', LEADS, leadOf, 'crm_lead'],
    ['contacts', CONTACTS, contactOf, 'crm_contact'],
  ] as const)('%s: nobody is written before the confirmation, and the number shown is the number added', async (_side, criteria, person, column) => {
    const campaign = await campaignOf();
    const [first, second, member, optedOut] = [await person(), await person(), await person(), await person({ email_opt_out: true })];
    await memberOf(campaign, { [column]: member.id });

    const asked = await resume(await start(campaign), criteria);
    const shown = counts(asked);
    expect(shown.screen).toBe('confirm');
    expect(shown.already).toBe(1);
    expect(shown.skipped).toBeGreaterThanOrEqual(1);
    expect(await membersOf(campaign.id), 'a member was written before the confirmation').toHaveLength(1);

    const done = counts(await resume(asked, { confirmChoice: 'enroll' }));
    expect(done).toEqual({ ...shown, screen: 'result' });
    const members = (await membersOf(campaign.id)).map((m) => m[column]);
    expect(members).toHaveLength(1 + shown.added);
    expect(members).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(members).not.toContain(optedOut.id);
  }, BUDGET_MS);

  it('Back returns to the criteria as they were answered, with nothing written, and the run can go on from there', async () => {
    const campaign = await campaignOf();
    await leadOf();
    const contact = await contactOf();

    const back = await resume(await resume(await start(campaign), LEADS), { confirmChoice: 'back' });
    const criteria = screenOf(back)!;
    expect(criteria.nodeId).toBe('screen_1');
    const prefill = Object.fromEntries((criteria.fields as Rec[]).map((f) => [f.name, f.defaultValue]));
    expect(prefill).toMatchObject({ memberSource: 'leads', leadStatus: 'contacted' });
    expect(await membersOf(campaign.id)).toHaveLength(0);

    const asked = await resume(back, CONTACTS);
    const shown = counts(asked);
    expect(shown.screen).toBe('confirm');
    await resume(asked, { confirmChoice: 'enroll' });
    const members = await membersOf(campaign.id);
    expect(members).toHaveLength(shown.added);
    expect(members.map((m) => m.crm_contact)).toContain(contact.id);
    expect(members.filter((m) => m.crm_lead), 'the criteria gone back on were enrolled').toHaveLength(0);
  }, BUDGET_MS);

  it('a run started with the answer already given still stops on the confirmation, with nothing written', async () => {
    const campaign = await campaignOf();
    await leadOf();
    const preset = (await verify.flows.run('campaign_enrollment', { recordId: campaign.id, ...LEADS, confirmChoice: 'enroll' }, { as: marketer.token })) as Rec;
    // The criteria may be given at the start; the confirmation may not.
    const asked = screenOf(preset)?.nodeId === 'screen_1' ? await resume(preset, LEADS) : preset;
    const shown = counts(asked);
    expect(shown.screen).toBe('confirm');
    expect(await membersOf(campaign.id), 'a member was written before the confirmation').toHaveLength(0);

    const again = await resume(asked, { confirmChoice: 'back' });
    expect(await membersOf(campaign.id)).toHaveLength(0);
    const askedAgain = screenOf(again)?.nodeId === 'screen_1' ? await resume(again, LEADS) : again;
    expect(counts(askedAgain)).toEqual(shown);
    expect(counts(await resume(askedAgain, { confirmChoice: 'enroll' }))).toEqual({ ...shown, screen: 'result' });
    expect(await membersOf(campaign.id)).toHaveLength(shown.added);
  }, BUDGET_MS);

  it('with nobody to add it says so, asks for no confirmation, and goes back to the criteria', async () => {
    const campaign = await campaignOf();
    const lead = await leadOf();
    const all = await resume(await start(campaign), LEADS);
    await resume(all, { confirmChoice: 'enroll' });
    const before = await membersOf(campaign.id);
    expect(before.map((m) => m.crm_lead)).toContain(lead.id);

    const nobody = await resume(await start(campaign), LEADS);
    expect(counts(nobody)).toMatchObject({ screen: 'nobody', already: before.length });
    expect(screenOf(nobody)!.fields, 'a run with nobody to add offers a confirmation').toEqual([]);
    expect(screenOf(await resume(nobody, {}))!.nodeId).toBe('screen_1');
    expect(await membersOf(campaign.id)).toHaveLength(before.length);
  }, BUDGET_MS);

  it('a person somebody else adds while it waits is not added twice, and the result counts them as already a member', async () => {
    const campaign = await campaignOf();
    const [raced] = [await leadOf(), await leadOf()];
    const asked = await resume(await start(campaign), LEADS);
    const shown = counts(asked);
    await memberOf(campaign, { crm_lead: raced!.id });
    // Entered the segment after the count: not counted, so not added.
    const late = await leadOf();

    const done = counts(await resume(asked, { confirmChoice: 'enroll' }));
    expect(done).toEqual({ screen: 'result', added: shown.added - 1, already: shown.already + 1, skipped: shown.skipped });
    const members = (await membersOf(campaign.id)).map((m) => m.crm_lead);
    expect(members.filter((id) => id === raced!.id)).toHaveLength(1);
    expect(members).toHaveLength(shown.added);
    expect(members).not.toContain(late.id);
  }, BUDGET_MS);

  it('a person who opts out while it waits is refused, and the run says so', async () => {
    const campaign = await campaignOf();
    const lead = await leadOf();
    const asked = await resume(await start(campaign), LEADS);
    const shown = counts(asked);
    await verify.hooks.run('crm_lead', 'update', { id: lead.id, email_opt_out: true }, { as: marketer.token });

    const done = await resume(asked, { confirmChoice: 'enroll' });
    expect(done.status).toBe('refused');
    expect(String(done.refusalMessage)).toContain(`${shown.added - 1} added, ${shown.already} already members, ${shown.skipped} skipped`);
    const members = (await membersOf(campaign.id)).map((m) => m.crm_lead);
    expect(members).toHaveLength(shown.added - 1);
    expect(members).not.toContain(lead.id);
  }, BUDGET_MS);
});
