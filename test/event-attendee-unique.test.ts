// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import stack, { hookNamed, packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, daysFromNow, type Person } from './helpers/verify-stack';

/**
 * One attendee row per person per event, whichever door writes it (#2802).
 *
 * Reported on `main` `99a42796`: `POST /api/v1/data/crm_event_attendee` with
 * the same event and the same contact, lead or user answered 201 twice, the
 * event's Event Attendees panel listed the person twice and its count read one
 * more. Log a Call / Log a Meeting already skipped a person on the list they
 * build; the object did not.
 *
 * Now `event_attendee_unique` refuses the second row on every door, naming the
 * person and the event in the caller's language, and the object's three
 * `unique: 'organization'` indexes back it against a race, the same two layers
 * as `campaign_member_unique` (#2498). An External attendee is a free-text
 * name and is not judged for duplicates, as the maintainer ruled (#2802,
 * option 1); the last case below pins that.
 * On the shipped app booted by `@objectstack/verify`.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let rep: Person;
let colleague: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@event-attendee-unique.test', {
    name: 'Unique Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  colleague = await signUpPerson(verify, 'colleague@event-attendee-unique.test', {
    name: 'Cora Colleague', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const eventOf = async (): Promise<Rec> => (await verify.seed('crm_event', [{
  subject: `Unique Review ${++k}`, type: 'meeting', status: 'planned', start_datetime: daysFromNow(3), owner_id: rep.id,
}]))[0]!;
const leadOf = async (): Promise<Rec> => (await verify.seed('crm_lead', [{
  first_name: 'Una', last_name: `Lead ${++k}`, company: `Unique Co ${k}`, email: `lead${k}@event-attendee-unique.test`,
  status: 'new', is_converted: false, owner_id: rep.id,
}]))[0]!;
const contactOf = async (): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Unique Account ${++k}`, owner_id: rep.id }]);
  return (await verify.seed('crm_contact', [{
    first_name: 'Cy', last_name: `Contact ${k}`, crm_account: account!.id,
    email: `contact${k}@event-attendee-unique.test`, owner_id: rep.id,
  }]))[0]!;
};
/** The event's Event Attendees panel's New, an import run as the user, and REST: this one request. */
const create = async (doc: Rec, locale?: string) => {
  const res = locale
    ? await verify.raw('/api/v1/data/crm_event_attendee', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}`, 'accept-language': locale },
      body: JSON.stringify(doc),
    })
    : await verify.apiAs(rep.token, 'POST', '/data/crm_event_attendee', doc);
  return { status: res.status, body: (await res.json()) as Rec };
};
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
const attendeesOf = (where: Rec): Promise<Rec[]> => verify.rows('crm_event_attendee', where);

describe('the demo seed', () => {
  // Read before any case below adds an attendee.
  it('holds no person twice on one event', async () => {
    const seeded = await verify.rows('crm_event_attendee', {});
    expect(seeded.length).toBeGreaterThan(0);
    const keys = seeded
      .filter((a) => a.attendee_type !== 'external')
      .map((a) => `${a.crm_event}|${a.crm_contact ?? ''}|${a.crm_lead ?? ''}|${a.sys_user ?? ''}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('a second attendee row for the same person is refused (#2802)', () => {
  it.each([
    ['contact', 'crm_contact'],
    ['lead', 'crm_lead'],
    ['user', 'sys_user'],
  ] as const)('the same %s twice: 201, then 409 DUPLICATE_VALUE naming the person and the event, and one row', async (type, column) => {
    const event = await eventOf();
    const [partyId, person] = type === 'contact'
      ? await contactOf().then((c) => [c.id, `Cy ${c.last_name}`])
      : type === 'lead'
        ? await leadOf().then((l) => [l.id, `Una ${l.last_name}`])
        : [colleague.id, 'Cora Colleague'];
    const doc = { crm_event: event.id, attendee_type: type, [column]: partyId };
    const first = await create(doc);
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const again = await create(doc);
    expect(again.status, JSON.stringify(again.body)).toBe(409);
    expect(again.body.code).toBe('DUPLICATE_VALUE');
    expect(again.body.error).toContain(person);
    expect(again.body.error).toContain(event.subject);
    expect(await attendeesOf({ crm_event: event.id, [column]: partyId })).toHaveLength(1);
  });

  it('answers a zh-CN caller in Chinese, still naming both', async () => {
    const event = await eventOf();
    const lead = await leadOf();
    const doc = { crm_event: event.id, attendee_type: 'lead', crm_lead: lead.id };
    expect((await create(doc)).status).toBe(201);
    const again = await create(doc, 'zh-CN');
    expect(again.status).toBe(409);
    expect(again.body.code).toBe('DUPLICATE_VALUE');
    expect(again.body.error).toMatch(/[一-鿿]/);
    expect(again.body.error).toContain(`Una ${lead.last_name}`);
    expect(again.body.error).toContain(event.subject);
  });

  it('the same person on another event, and two people on one event, all join', async () => {
    const [first, second] = [await eventOf(), await eventOf()];
    const [one, two] = [await contactOf(), await contactOf()];
    expect((await create({ crm_event: first.id, attendee_type: 'contact', crm_contact: one.id })).status).toBe(201);
    expect((await create({ crm_event: second.id, attendee_type: 'contact', crm_contact: one.id })).status).toBe(201);
    expect((await create({ crm_event: first.id, attendee_type: 'contact', crm_contact: two.id })).status).toBe(201);
    expect(await attendeesOf({ crm_event: first.id })).toHaveLength(2);
  });

  it('an edit that keeps the person is not refused; an edit that moves an attendee onto a person already there is', async () => {
    const event = await eventOf();
    const [one, two] = [await contactOf(), await contactOf()];
    await create({ crm_event: event.id, attendee_type: 'contact', crm_contact: one.id });
    const second = idOf((await create({ crm_event: event.id, attendee_type: 'contact', crm_contact: two.id })).body);
    // An edit form re-sends every field: the person unchanged, only the response moves.
    const edited = await verify.apiAs(rep.token, 'PATCH', `/data/crm_event_attendee/${second}`, {
      crm_event: event.id, attendee_type: 'contact', crm_contact: two.id, response: 'accepted',
    });
    expect(edited.status, await edited.clone().text()).toBe(200);
    expect((await verify.apiAs(rep.token, 'PATCH', `/data/crm_event_attendee/${second}`, { response: 'declined' })).status).toBe(200);
    const moved = await verify.apiAs(rep.token, 'PATCH', `/data/crm_event_attendee/${second}`, { crm_contact: one.id });
    const body = (await moved.json()) as Rec;
    expect(moved.status, JSON.stringify(body)).toBe(409);
    expect(body.code).toBe('DUPLICATE_VALUE');
    expect((await attendeesOf({ id: second }))[0]!.crm_contact).toBe(two.id);
  });

  it('a system write is held to it too', async () => {
    const event = await eventOf();
    const lead = await leadOf();
    const doc = { crm_event: event.id, attendee_type: 'lead', crm_lead: lead.id };
    await verify.seed('crm_event_attendee', [doc]);
    const refused = await verify.seed('crm_event_attendee', [doc]).then(() => null, (e: Rec) => e);
    expect(refused, 'a second system insert went through').toBeTruthy();
    expect(await attendeesOf({ crm_event: event.id, crm_lead: lead.id })).toHaveLength(1);
  });

  it('an External attendee is not judged: two rows with the same name both save (ruled on #2802, option 1)', async () => {
    const event = await eventOf();
    const doc = { crm_event: event.id, attendee_type: 'external', external_name: 'Pat Counsel' };
    expect((await create(doc)).status).toBe(201);
    expect((await create(doc)).status).toBe(201);
    expect(await attendeesOf({ crm_event: event.id, external_name: 'Pat Counsel' })).toHaveLength(2);
  });
});

describe('the backstop and the catalogue', () => {
  it('declares one unique index per person column, scoped to the organization, and none on the external name', () => {
    const object = ((stack as Rec).objects as Rec[]).find((o) => o.name === 'crm_event_attendee')!;
    const indexes = (object.indexes ?? []) as Rec[];
    expect(indexes.filter((i) => i.unique === 'organization').map((i) => i.fields)).toEqual([
      ['crm_event', 'crm_contact'], ['crm_event', 'crm_lead'], ['crm_event', 'sys_user'],
    ]);
  });

  it('declares its refusal, with a translation in every locale the app ships', () => {
    const refusal = (hookNamed('event_attendee_unique').refusals as Rec).DUPLICATE_VALUE as Rec;
    expect([refusal.status, refusal.params]).toEqual([409, ['person', 'event']]);
    for (const locale of ['zh-CN', 'ja-JP', 'es-ES']) {
      const pack = packFor(locale) as Rec;
      expect(pack?.hooks?.event_attendee_unique?.refusals?.DUPLICATE_VALUE?.message, locale).toMatch(/\{\{ person \}\}.*\{\{ event \}\}|\{\{ event \}\}.*\{\{ person \}\}/);
    }
  });
});
