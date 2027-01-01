// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootStackOnce, type VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { bootOptions, seedClaimSettled, signUpPerson, type Person } from './helpers/verify-stack';
import {
  answer, BEFORE, COLLEAGUE_OBJECTS, COLLEAGUE_POSITIONS, recordsOf, type ColleagueObject,
} from './helpers/colleague-records';

/**
 * A position held in one of two companies reaches the records of that company
 * (hotcrm#3069 part B):
 *
 *   Group (division, top)
 *   ├─ East (company)
 *   ├─ South (company)
 *   └─ Head Office (department, of no company)
 *
 * The same position, with the same sets, is held in East, at the top, and in
 * the head-office department, and asked over REST for a record of each
 * company. What still crosses the line is named in `CROSSES`: other grants,
 * not the scope, open it, and hotcrm#3069 part D takes them over.
 *
 * A second company needs the Enterprise licence; `companies: 'any-number'` is
 * the platform's own stand-in for it in a test stack. One company, on the
 * community edition: `own-company-scope.test.ts`.
 */

type Rec = Record<string, any>;
const EAST = 'co_east';
const SOUTH = 'co_south';

let verify: VerifyStack;
let organization_id: string;
let eastRep: Person;
let southRep: Person;
let east: Record<ColleagueObject, string>;
let south: Record<ColleagueObject, string>;
let waitingLead: string;

const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0] as Rec;
const people = new Map<string, Person>();
/** Somebody whose only standing is `position`, held in `unit`. */
const holds = async (position: string, unit: string): Promise<Person> => {
  const known = people.get(`${position} ${unit}`);
  if (known) return known;
  const who = await signUpPerson(verify, `${position}-${unit}@two-companies.test`, { name: `${position} ${unit}` });
  await verify.seed('sys_user_position', [{ user_id: who.id, position, organization_id, business_unit_id: unit }]);
  people.set(`${position} ${unit}`, who);
  return who;
};
/** What `who` may do with each record, (R)ead and (E)dit. */
const reach = async (who: Person, records: Record<ColleagueObject, string>): Promise<Record<string, string>> => {
  const got: Record<string, string> = {};
  for (const object of COLLEAGUE_OBJECTS) {
    let letters = '';
    for (const [verb, letter] of [['read', 'R'], ['edit', 'E']] as const) {
      letters += (await answer(verify, who, verb, object, records[object], who.id))[0] < 300 ? letter : '-';
    }
    got[object] = letters;
  }
  return got;
};
const ofOneCompany = (i: number): Record<string, string> =>
  Object.fromEntries(COLLEAGUE_OBJECTS.map((object) => [object, BEFORE[object][i]!.slice(0, 2)]));

beforeAll(async () => {
  verify = await bootStackOnce(artifact, bootOptions({ companies: 'any-number' }));
  await seedClaimSettled(verify);
  organization_id = String((await verify.contextFor(await verify.signIn())).tenantId);
  const unit = (id: string, name: string, kind: string, parent?: string) => verify.seed('sys_business_unit', [{
    id, name, kind, active: true, organization_id, ...(parent ? { parent_business_unit_id: parent } : {}),
  }]);
  await unit('co_group', 'Group', 'division');
  await unit(EAST, 'East', 'company', 'co_group');
  await unit(SOUTH, 'South', 'company', 'co_group');
  await unit('co_office', 'Head Office', 'department', 'co_group');
  eastRep = await signUpPerson(verify, 'rep-east@two-companies.test', { name: 'East Rep' });
  southRep = await signUpPerson(verify, 'rep-south@two-companies.test', { name: 'South Rep' });
  await verify.seed('sys_business_unit_member', [{ user_id: eastRep.id, business_unit_id: EAST, is_primary: true }]);
  await verify.seed('sys_business_unit_member', [{ user_id: southRep.id, business_unit_id: SOUTH, is_primary: true }]);
  east = await recordsOf(verify, eastRep, 'east');
  south = await recordsOf(verify, southRep, 'south');
  // Before anybody holds Sales Representative: the intake would hand it to one.
  waitingLead = String((await verify.seed('crm_lead', [{ first_name: 'Web', last_name: 'Form', company: 'Web Form Co', email: 'waiting@two-companies.test', status: 'new' }]))[0]!.id);
}, 240_000);

it('the records belong to the company of their owner', async () => {
  for (const [records, company] of [[east, EAST], [south, SOUTH]] as const) {
    for (const object of ['crm_account', 'crm_lead', 'crm_opportunity', 'crm_task', 'crm_expense'] as const) {
      expect((await row(object, records[object])).owning_company_id, `${object} of ${company}`).toBe(company);
    }
  }
});

/**
 * What is not the scope's to close, so it reads as with one company from
 * anywhere: campaigns, and the ratings of articles, are open for everyone to
 * read; a sharing rule and marketing's row rule on campaigns name a
 * position and no company.
 */
const OPEN_TO_ALL: ColleagueObject[] = ['crm_campaign', 'crm_article_feedback'];
const CROSSES: Partial<Record<string, ColleagueObject[]>> = {
  crm_sales_manager: ['crm_forecast'], // forecast_manager_sharing
};

describe.each(COLLEAGUE_POSITIONS.map((position, i) => [position, i] as const))('%s', (position, i) => {
  const all = ofOneCompany(i);
  const onlyWhatCrosses = Object.fromEntries(COLLEAGUE_OBJECTS.map((object) =>
    [object, [...OPEN_TO_ALL, ...(CROSSES[position] ?? [])].includes(object) ? all[object] : '--']));

  it('held in East: East\'s records as with one company, and not South\'s', async () => {
    const who = await holds(position, EAST);
    expect(await reach(who, east), 'its own company').toEqual(all);
    expect(await reach(who, south), 'the other company').toEqual(onlyWhatCrosses);
  }, 60_000);

  it('held at the top unit: both', async () => {
    const who = await holds(position, 'co_group');
    expect(await reach(who, east)).toEqual(all);
    expect(await reach(who, south)).toEqual(all);
  }, 60_000);

  it('held in the head-office department: neither', async () => {
    const who = await holds(position, 'co_office');
    expect(await reach(who, east)).toEqual(onlyWhatCrosses);
    expect(await reach(who, south)).toEqual(onlyWhatCrosses);
  }, 60_000);
});

describe('what two sales reps enter themselves', () => {
  const doc = (tag: string): Record<'crm_lead' | 'crm_account' | 'crm_opportunity', Rec> => ({
    crm_lead: { first_name: 'Typed', last_name: tag, company: `Typed Lead ${tag}`, email: `typed-${tag.replaceAll(' ', '-')}@two-companies.test`, status: 'new' },
    crm_account: { name: `Typed Account ${tag}`, type: 'prospect' },
    crm_opportunity: { name: `Typed Deal ${tag}`, stage: 'prospecting', amount: 1_000, close_date: '2030-06-30' },
  });
  const enter = async (rep: Person, tag: string): Promise<Record<string, string>> => {
    const ids: Record<string, string> = {};
    for (const [object, body] of Object.entries(doc(tag))) {
      const res = await verify.apiAs(rep.token, 'POST', `/data/${object}`, object === 'crm_opportunity' ? { ...body, crm_account: ids.crm_account } : body);
      const text = await res.text();
      expect(res.status, `${object}: ${text}`).toBeLessThan(300);
      const made = JSON.parse(text) as Rec;
      ids[object] = String(made.id ?? made.record?.id ?? made.data?.id);
    }
    return ids;
  };

  it('a list shows the company of the position, and the head office both', async () => {
    // Everyone is in place first: a new account asks the sales managers of its
    // company to approve it, and whoever is asked reads it (the next case).
    for (const unit of [EAST, SOUTH, 'co_group', 'co_office']) await holds('crm_sales_manager', unit);
    const typed: Record<string, Record<string, string>> = { [EAST]: await enter(eastRep, 'East'), [SOUTH]: await enter(southRep, 'South') };
    const listed = async (who: Person, object: string): Promise<string[]> => {
      const res = await verify.apiAs(who.token, 'GET', `/data/${object}?top=500`);
      const body = (await res.json()) as Rec;
      expect(res.status, JSON.stringify(body)).toBe(200);
      const ids = new Set(((body.records ?? body.data ?? []) as Rec[]).map((r) => String(r.id)));
      return [EAST, SOUTH].filter((company) => ids.has(typed[company]![object]!));
    };
    for (const [position, objects] of [
      ['crm_sales_manager', ['crm_lead', 'crm_account', 'crm_opportunity']],
      ['crm_sales_director', ['crm_lead', 'crm_account', 'crm_opportunity']],
      ['crm_finance_controller', ['crm_account', 'crm_opportunity']],
      ['crm_ar_accountant', ['crm_account']],
    ] as const) {
      for (const object of objects) {
        const seen = [];
        for (const unit of [EAST, SOUTH, 'co_group', 'co_office']) seen.push(await listed(await holds(position, unit), object));
        expect(seen, `${position} ${object}`).toEqual([[EAST], [SOUTH], [EAST, SOUTH], []]);
      }
    }
    for (const object of ['crm_lead', 'crm_account', 'crm_opportunity']) {
      expect([await listed(eastRep, object), await listed(southRep, object)], `the reps, ${object}`).toEqual([[EAST], [SOUTH]]);
    }
  }, 60_000);

  it('a company with no sales manager asks the head office, which reads the account until it has decided', async () => {
    // The platform's rule for a position approver: the record's company, then
    // the companies above it, then the top and the departments of no company.
    await verify.seed('sys_business_unit', [{ id: 'co_north', name: 'North', kind: 'company', active: true, organization_id, parent_business_unit_id: 'co_group' }]);
    const northRep = await signUpPerson(verify, 'rep-north@two-companies.test', { name: 'North Rep' });
    await verify.seed('sys_business_unit_member', [{ user_id: northRep.id, business_unit_id: 'co_north', is_primary: true }]);
    const office = await holds('crm_sales_manager', 'co_office');
    const eastManager = await holds('crm_sales_manager', EAST);
    const { crm_account: id } = await enter(northRep, 'North');
    expect((await row('crm_account', id!)).owning_company_id).toBe('co_north');
    const reads = async (who: Person): Promise<number> => (await verify.apiAs(who.token, 'GET', `/data/crm_account/${id}`)).status;
    const request = async (): Promise<Rec> => (await verify.rows('sys_approval_request', { record_id: id }))[0] as Rec;
    await vi.waitFor(async () => expect((await request())?.status).toBe('pending'), { timeout: 10_000, interval: 100 });
    expect(String((await request()).pending_approvers).split(','), 'who is asked').toContain(office.id);
    expect([await reads(office), await reads(eastManager)], 'while it waits').toEqual([200, 404]);
    const edit = await verify.apiAs(office.token, 'PATCH', `/data/crm_account/${id}`, { description: 'x' });
    expect([403, 404], 'reading is all it gives').toContain(edit.status);
    const decided = await verify.apiAs(office.token, 'POST', `/approvals/requests/${(await request()).id}/approve`, { comment: 'ok' });
    expect(decided.status, await decided.text()).toBe(200);
    await vi.waitFor(async () => expect(await reads(office), 'decided').toBe(404), { timeout: 10_000, interval: 100 });
  }, 60_000);

  it('a manager changes and deletes nothing of the other company', async () => {
    const theirs = await enter(southRep, 'South again');
    const manager = await holds('crm_sales_manager', EAST);
    for (const [object, id] of Object.entries(theirs)) {
      const at = `/data/${object}/${id}`;
      const got = [
        (await verify.apiAs(manager.token, 'PATCH', at, { owner_id: manager.id })).status,
        (await verify.apiAs(manager.token, 'DELETE', at)).status,
      ];
      expect(got.every((status) => status === 403 || status === 404), `${object} ${got}`).toBe(true);
      expect((await row(object, id)).owner_id, object).toBe(southRep.id);
    }
  }, 60_000);
});

/**
 * What the scope changes for nobody, five sharing rules give the sales
 * managers, each within the company of the record. Without
 * `withinRecordCompany` on one of them, South's manager and the office's read
 * and change East's record here, and the record of no company.
 */
describe('a record nobody owns', () => {
  const UNOWNED = {
    crm_lead: { first_name: 'No', last_name: 'Owner', company: 'No Owner Co', status: 'new' },
    crm_account: { name: 'No Owner', type: 'prospect' },
    crm_opportunity: { name: 'No Owner', stage: 'prospecting', amount: 1, close_date: '2030-06-30' },
    crm_task: { subject: 'No Owner', status: 'not_started', priority: 'normal', type: 'other' },
    crm_event: { subject: 'No Owner', type: 'meeting', status: 'planned', start_datetime: '2030-01-01T10:00:00Z' },
  } as const;
  const UNITS = [EAST, SOUTH, 'co_group', 'co_office'];
  const NOT_FOUND = [404, 404];
  const WORKS = [200, 200];
  const objects = Object.keys(UNOWNED) as (keyof typeof UNOWNED)[];
  const make = async (object: keyof typeof UNOWNED, tag: string, owner?: Person): Promise<string> => {
    const doc: Rec = { ...UNOWNED[object], ...(owner ? { owner_id: owner.id } : {}) };
    if (object === 'crm_lead') doc.email = `${tag}@two-companies.test`;
    if (object === 'crm_account') doc.name = `No Owner ${tag}`;
    if (object === 'crm_opportunity') doc.crm_account = east.crm_account;
    return String((await verify.seed(object, [doc]))[0]!.id);
  };
  /** The status `who` gets for reading the record, and for changing it. */
  const works = async (who: Person, object: string, id: string): Promise<number[]> => {
    const at = `/data/${object}/${id}`;
    return [
      (await verify.apiAs(who.token, 'GET', at)).status,
      (await verify.apiAs(who.token, 'PATCH', at, { description: `from ${who.id}` })).status,
    ];
  };
  const managers = async (object: string, id: string): Promise<number[][]> => {
    const got = [];
    for (const unit of UNITS) got.push(await works(await holds('crm_sales_manager', unit), object, id));
    return got;
  };

  it.each(objects)('%s, its owner emptied: the managers of its company and of the top unit work it, nobody else', async (object) => {
    const id = await make(object, 'emptied', eastRep);
    const manager = await holds('crm_sales_manager', EAST);
    const emptied = await verify.apiAs(manager.token, 'PATCH', `/data/${object}/${id}`, { owner_id: null });
    expect(emptied.status, await emptied.text()).toBe(200);
    const now = await row(object, id);
    expect([now.owner_id ?? null, now.owning_company_id], 'it keeps its company').toEqual([null, EAST]);
    await vi.waitFor(async () => expect(await managers(object, id)).toEqual([WORKS, NOT_FOUND, WORKS, NOT_FOUND]), { timeout: 20_000, interval: 200 });
    const given = await verify.apiAs(manager.token, 'PATCH', `/data/${object}/${id}`, { owner_id: eastRep.id });
    expect(given.status, await given.text()).toBe(200);
  }, 60_000);

  it.each(objects.filter((object) => object !== 'crm_lead'))('%s of no company: the managers at the top unit alone', async (object) => {
    const id = await make(object, 'nowhere');
    const now = await row(object, id);
    expect([now.owner_id ?? null, now.owning_company_id ?? null], 'the premise').toEqual([null, null]);
    await vi.waitFor(async () => expect(await managers(object, id)).toEqual([NOT_FOUND, NOT_FOUND, WORKS, NOT_FOUND]), { timeout: 20_000, interval: 200 });
  }, 60_000);

  it('a new lead without an owner has no company: every sales rep works it in the queue, and the managers at the top unit', async () => {
    const lead = waitingLead;
    const now = await row('crm_lead', lead);
    expect([now.owner_id ?? null, now.owning_company_id ?? null, now.queue], 'the premise').toEqual([null, null, 'lead_intake']);
    const reps = [await holds('crm_sales_rep', EAST), await holds('crm_sales_rep', SOUTH)] as const;
    for (const rep of reps) expect(await works(rep, 'crm_lead', lead)).toEqual(WORKS);
    await vi.waitFor(async () => expect(await managers('crm_lead', lead)).toEqual([NOT_FOUND, NOT_FOUND, WORKS, NOT_FOUND]), { timeout: 20_000, interval: 200 });
    // Taking it gives it an owner and no company, so the manager of that rep does not reach it.
    const taken = await verify.apiAs(reps[1].token, 'PATCH', `/data/crm_lead/${lead}`, { owner_id: reps[1].id });
    expect(taken.status, await taken.text()).toBe(200);
    expect((await row('crm_lead', lead)).owning_company_id ?? null).toBeNull();
    expect(await managers('crm_lead', lead)).toEqual([NOT_FOUND, NOT_FOUND, WORKS, NOT_FOUND]);
    expect(await works(reps[0], 'crm_lead', lead)).toEqual(NOT_FOUND);
  }, 60_000);
});

describe('beside the scope', () => {
  it('a figure on a dashboard counts the company the position is held in, and the group\'s head office both', async () => {
    const analytics = verify.kernel.getService<Rec>('analytics');
    const deals = verify.metadata.items<Rec>('dataset').find((d) => d.name === 'opportunity_metrics')!;
    const total = async (unit: string) => {
      const who = await holds('crm_sales_manager', unit);
      // The deals of this file: the boot seeds others, of no company.
      const selection = { measures: ['opp_count'], runtimeFilter: { id: { $in: [east.crm_opportunity, south.crm_opportunity] } } };
      return Number((await analytics.queryDataset(deals, selection, await verify.contextFor(who.token))).rows?.[0]?.opp_count ?? 0);
    };
    expect([await total(EAST), await total('co_group'), await total('co_office')]).toEqual([1, 2, 0]);
  }, 60_000);

  it('the recycle bin asks for no company: East\'s manager finds and restores a lead of South', async () => {
    // The platform keeps one bin per object. When this turns red the admin
    // guide's sentence about it (*Several companies*) goes too.
    const who = await holds('crm_sales_manager', EAST);
    const [lead] = await verify.seed('crm_lead', [{
      first_name: 'Bin', last_name: 'South', company: 'South Bin Co', email: 'bin@two-companies.test', status: 'new', owner_id: southRep.id,
    }]);
    const deleted = await verify.apiAs(await verify.signIn(), 'DELETE', `/data/crm_lead/${lead!.id}`);
    const { recycleBinEntryId } = (await deleted.json()) as Rec;
    const bin = (await (await verify.apiAs(who.token, 'GET', '/data/crm_lead/recycle-bin')).json()) as Rec;
    expect((bin.data.entries as Rec[]).map((e) => e.recordId)).toContain(lead!.id);
    expect((await verify.apiAs(who.token, 'POST', `/data/crm_lead/recycle-bin/${recycleBinEntryId}/restore`)).status).toBe(200);
    expect((await row('crm_lead', String(lead!.id)))?.owning_company_id).toBe(SOUTH);
    expect((await verify.apiAs(who.token, 'GET', `/data/crm_lead/${lead!.id}`)).status, 'back, and out of reach').toBe(404);
  }, 60_000);

  it('an active customer still reaches every sales manager, by the rule that shares it (account_team_sharing)', async () => {
    const [customer] = await verify.seed('crm_account', [{ name: 'South Customer', type: 'customer', is_active: true, owner_id: southRep.id }]);
    const who = await holds('crm_sales_manager', EAST);
    expect((await verify.apiAs(who.token, 'GET', `/data/crm_account/${customer!.id}`)).status).toBe(200);
  }, 60_000);
});
