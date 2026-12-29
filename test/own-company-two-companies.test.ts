// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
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
}, 240_000);

it('the records belong to the company of their owner', async () => {
  for (const [records, company] of [[east, EAST], [south, SOUTH]] as const) {
    for (const object of ['crm_account', 'crm_lead', 'crm_opportunity', 'crm_task', 'crm_project', 'crm_expense'] as const) {
      expect((await row(object, records[object])).owning_company_id, `${object} of ${company}`).toBe(company);
    }
  }
});

/**
 * What is not the scope's to close, so it reads as with one company from
 * anywhere: campaigns, and the ratings of articles, are open for everyone to
 * read; three sharing rules and marketing's row rule on campaigns name a
 * position and no company.
 */
const OPEN_TO_ALL: ColleagueObject[] = ['crm_campaign', 'crm_article_feedback'];
const CROSSES: Partial<Record<string, ColleagueObject[]>> = {
  crm_sales_manager: ['crm_forecast'], // forecast_manager_sharing
  crm_finance_controller: [ // project_finance_edit_finance_controller, with the project's details
    'crm_project', 'crm_project_member', 'crm_project_task', 'crm_project_budget', 'crm_project_budget_line',
  ],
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
