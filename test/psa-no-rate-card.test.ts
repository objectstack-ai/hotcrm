// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Staffing without a rate card (hotcrm#3097). The card stays optional and the
 * hours booked without one stay at zero, also when a card is set later. The No
 * Rate Card list is how the project manager finds the rows, and it shows a
 * team member no cost.
 */
let verify: VerifyStack;
let pm: Person;
let consultant: Person;
let rate: Rec;
let bare: Rec;
let carded: Rec;
let project: Rec;

const insert = (object: string, doc: Rec, as: string): Promise<Rec> => verify.hooks.run(object, 'insert', doc, { as });
const entry = async (id: string): Promise<Rec> => (await verify.rows('crm_time_entry', { id }))[0]!;

/** The list's rows as `who` reads them: its own filter sent to the data API. */
const listed = async (who: Person): Promise<Rec[]> => {
  const view = verify.metadata.items<Rec>('view')
    .flatMap((v) => Object.values((v.listViews ?? {}) as Rec) as Rec[])
    .find((v) => v.name === 'no_rate_card');
  expect(view, 'the booted app serves no_rate_card').toBeTruthy();
  expect(view!.filter).toMatchObject([{ field: 'rate_card', operator: 'is_empty' }]);
  const where = Object.fromEntries((view!.filter as Rec[]).map((rule) => [rule.field, { $empty: true }]));
  const res = await verify.apiAs(who.token, 'GET',
    `/data/${view!.data.object}?filter=${encodeURIComponent(JSON.stringify(where))}&top=500`);
  expect(res.status).toBe(200);
  const body = (await res.json()) as Rec;
  return (body.records ?? body.data?.records ?? body.data) as Rec[];
};

beforeAll(async () => {
  verify = await hotcrmStack();
  const admin = await verify.signIn();
  pm = await signUpPerson(verify, 'pm@psa-no-rate-card.test', {
    name: 'No Card PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  consultant = await signUpPerson(verify, 'consultant@psa-no-rate-card.test', {
    name: 'No Card Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  const [account] = await verify.rows('crm_account', {});
  rate = await insert('crm_rate_card', { name: 'No Card Consultant', seniority: 'intermediate', unit: 'hour', cost_rate: 50, bill_rate: 120 }, admin);
  project = await insert('crm_project', { name: 'No Card Rollout', crm_account: account!.id, kind: 'delivery' }, pm.token);
  carded = await insert('crm_project_member', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, pm.token);
  bare = await insert('crm_project_member', { crm_project: project.id, person: consultant.id, responsibility: 'consultant' }, pm.token);
}, 120_000);

describe('staffing without a rate card (#3097)', () => {
  it('No Rate Card lists the row without a card for the project manager, and not the one with a card', async () => {
    const ids = (await listed(pm)).map((r) => r.id);
    expect(ids).toContain(bare.id);
    expect(ids).not.toContain(carded.id);
  });

  it('gives a team member no cost, on the list or on their own hours', async () => {
    const rows = await listed(consultant);
    expect(rows.map((r) => r.id)).toContain(bare.id);
    for (const row of rows) expect(Object.keys(row).filter((k) => /cost|bill_/.test(k))).toEqual([]);
  });

  it('hours booked before the card is set keep zero; a line entered after it takes the rates', async () => {
    const line = (day: string) => insert('crm_time_entry', { crm_project: project.id, entry_date: day, hours: 8 }, consultant.token);
    const before = await line('2026-06-01');
    expect(await entry(before.id)).toMatchObject({ cost_amount: 0, bill_amount: 0 });

    await verify.hooks.run('crm_project_member', 'update', { id: bare.id, rate_card: rate.id }, { as: pm.token });
    expect((await listed(pm)).map((r) => r.id), 'the row leaves the list').not.toContain(bare.id);

    await verify.hooks.run('crm_time_entry', 'update', { id: before.id, hours: 6 }, { as: consultant.token });
    expect(await entry(before.id)).toMatchObject({ hours: 6, cost_amount: 0, bill_amount: 0 });
    expect(await entry((await line('2026-06-02')).id)).toMatchObject({ cost_amount: 400, bill_amount: 960 });
  });
});
