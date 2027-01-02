// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, daysFromNow, type Person } from './helpers/verify-stack';
import { submitAndConfirm } from './helpers/enroll-members';

type Rec = Record<string, any>;

/**
 * A lead or a contact with no email address: the hand-picking doors add it, the segment
 * screen leaves it out. RULED on #3006 (letter C, the maintainer, 2026-12-16:
 * 「3006 选 C」), so the difference is the product, not a defect.
 *
 * Once a contact may be saved without an email (#2683), the doors onto a
 * campaign answer it differently, on purpose:
 *
 *   - **Add to Campaign** (row menu, selection toolbar) adds it, as a member
 *     at *Sent*: the marketer picked that row;
 *   - **New** on a campaign's Campaign Members list and the API accept it:
 *     both send `POST /api/v1/data/crm_campaign_member`, driven once below.
 *     An import writes through the same object gate
 *     (`campaign_member_enrollment_gate`), which reads no email; it is not
 *     driven here;
 *   - **Enroll Members** leaves it out and counts it as skipped: "has an
 *     email" is a criterion of that screen's segment query, like
 *     `is_converted`, not a rule of every door.
 *
 * ⛔ Do not "fix" this by adding an address gate to the enroll flows or to
 * `campaign_member_enrollment_gate`, nor by dropping the clause from
 * `campaign_enrollment`: either reverses the ruling, which only the maintainer
 * may do. The segment half is also pinned, with a null and a blank address, by
 * `test/flow-campaign-enrollment.test.ts` ("stores an email-less contact …
 * counts both as skipped (#2683)"); it is driven here on the same contact the
 * other two doors take, so the contrast reads in one place.
 *
 * Every door is driven as a marketing user, who may enroll, through
 * `@objectstack/verify` over the shipped app. A lead takes the same answers
 * since its Email became optional (#3275).
 */

let verify: VerifyStack;
let marketer: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  marketer = await signUpPerson(verify, 'marketer@campaign-member-no-email.test', {
    name: 'No Email Marketer', positions: ['crm_marketing_user'], permissionSets: ['marketing_user'],
  });
}, 180_000);

const campaignOf = async (): Promise<Rec> => (await verify.seed('crm_campaign', [{
  name: `No Email ${++k}`, status: 'in_progress', start_date: daysFromNow(-30), end_date: daysFromNow(30), owner_id: marketer.id,
}]))[0]!;

/** A contact in the engineering department with no email address, stored as NULL. */
const noEmailContact = async (): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `No Email Account ${++k}`, owner_id: marketer.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Nora', last_name: `No Email ${k}`, crm_account: account!.id, department: 'engineering',
    email: null, email_opt_out: false, owner_id: marketer.id,
  }]);
  const [stored] = await verify.rows('crm_contact', { id: contact!.id });
  expect(stored?.email, 'fixture: the contact is stored with no email address').toBeNull();
  return contact!;
};

/** A New lead with a mobile and no email address, stored as NULL. */
const noEmailLead = async (): Promise<Rec> => {
  const [lead] = await verify.seed('crm_lead', [{
    first_name: 'Nora', last_name: `No Email Lead ${++k}`, company: `No Email Lead Co ${k}`, mobile: '+86 138 0000 1234',
    status: 'new', email_opt_out: false, owner_id: marketer.id,
  }]);
  expect((await verify.rows('crm_lead', { id: lead!.id }))[0]?.email, 'fixture: the lead is stored with no email address').toBeNull();
  return lead!;
};

const membersOf = (campaignId: string) => verify.rows('crm_campaign_member', { crm_campaign: campaignId });

/** Run Enroll Members over the engineering contacts, or the New leads; answer the skipped count of the screen it stops on. */
const enroll = async (campaignId: string, memberSource: 'contacts' | 'leads'): Promise<number> => {
  const run = await verify.flows.run('campaign_enrollment', { recordId: campaignId }, { as: marketer.token });
  const result = await submitAndConfirm(
    verify, run, { memberSource, leadStatus: 'new', contactDepartment: 'engineering' }, marketer.token,
  );
  const screen = (result.screen ?? result.output?.screen) as Rec | undefined;
  const m = /, (\d+) skipped because they opted out of email or have no email address\./.exec(String(screen?.description));
  expect(m, `no skipped count on the screen: ${JSON.stringify(screen?.description)}`).toBeTruthy();
  return Number(m![1]);
};

describe('a contact with no email address on a campaign (ruled on #3006, letter C)', () => {
  it('Add to Campaign adds it: exactly one member, at Sent', async () => {
    const campaign = await campaignOf();
    const contact = await noEmailContact();

    const answer = await verify.actions.run('crm_contact', 'add_contact_to_campaign', {
      as: marketer.token, recordId: contact.id, params: { campaignId: campaign.id },
    }) as Rec;

    expect(answer).toMatchObject({ success: true, output: { enrolled: true, addedCount: 1, alreadyCount: 0 } });
    expect(answer.status, 'the contact was refused for having no email').not.toBe('refused');
    const rows = (await membersOf(campaign.id)).filter((m) => m.crm_contact === contact.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('sent');
  });

  it('a direct create (the POST that New on the members list and the API send) is accepted', async () => {
    const campaign = await campaignOf();
    const contact = await noEmailContact();

    const res = await verify.apiAs(marketer.token, 'POST', '/data/crm_campaign_member', {
      crm_campaign: campaign.id, crm_contact: contact.id, status: 'sent',
    });

    expect(res.status, JSON.stringify(await res.clone().json())).toBe(201);
    expect((await membersOf(campaign.id)).filter((m) => m.crm_contact === contact.id)).toHaveLength(1);
  });

  it('Enroll Members over its department leaves it out and counts it as skipped', async () => {
    const campaign = await campaignOf();
    // The baseline run: every engineering contact the marketer can see is
    // already in this count, so the contact below is read as a delta on it.
    const before = await enroll(campaign.id, 'contacts');
    const contact = await noEmailContact();

    const after = await enroll(campaign.id, 'contacts');

    expect((await membersOf(campaign.id)).map((m) => m.crm_contact), 'the segment screen enrolled it').not.toContain(contact.id);
    expect(after - before, 'it is counted as skipped').toBe(1);
  });
});

describe('a lead with no email address on a campaign (#3275)', () => {
  it('Add to Campaign adds it, and Enroll Members leaves it out and counts it as skipped', async () => {
    const campaign = await campaignOf();
    const before = await enroll(campaign.id, 'leads');
    const lead = await noEmailLead();

    const after = await enroll(campaign.id, 'leads');
    expect((await membersOf(campaign.id)).map((m) => m.crm_lead), 'the segment screen enrolled it').not.toContain(lead.id);
    expect(after - before, 'it is counted as skipped').toBe(1);

    const answer = await verify.actions.run('crm_lead', 'create_campaign', {
      as: marketer.token, recordId: lead.id, params: { campaignId: campaign.id },
    }) as Rec;
    expect(answer).toMatchObject({ success: true, output: { enrolled: true, addedCount: 1, alreadyCount: 0 } });
    expect((await membersOf(campaign.id)).filter((m) => m.crm_lead === lead.id).map((m) => m.status)).toEqual(['sent']);
  });
});
