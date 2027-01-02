// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The field rows ruled for a person who holds two roles (hotcrm#2820, ruling
 * 1 A part 2, comment 7239879200), on the shipped app booted by
 * `@objectstack/verify` and read over REST, the door the console reads through.
 *
 * Since protocol 19 View All and Modify All cast no field vote: a field one
 * held set hides (`sales_rep` the case's internal notes and the account's
 * revenue edit) is read or edited only where a held set's own row votes for
 * it. On 18.6 these people read and edited the fields through View All or
 * Modify All; each case below is one signed row:
 *
 *   - `system_admin` + `sales_rep` reads and edits the case's internal notes;
 *   - `sales_manager` + `sales_rep` edits the account's annual revenue.
 *
 * The cases with Project Delivery's `project_member` (the project's cost, its
 * billing block, Billed On) left with that module (hotcrm#3214); they are kept
 * whole in `parked/project-delivery/test/two-role-field-rows.test.ts`. The
 * pairs `system_admin` with the service, marketing, leadership and AR sets
 * were deferred by the same ruling (hotcrm#2844) and are not pinned here.
 */

let verify: VerifyStack;
let admin: string;
let k = 0;

const holder = (sets: string[], positions: string[] = []): Promise<Person> =>
  signUpPerson(verify, `${sets.join('-')}-${++k}@two-role-field-rows.test`, { name: `Holder ${sets.join(' + ')}`, positions, permissionSets: sets });

/** What the person reads of one record over REST. */
const served = async (person: Person, object: string, id: string): Promise<Rec> => {
  const res = await verify.apiAs(person.token, 'GET', `/data/${object}/${id}`);
  expect(res.status, `the holder reads ${object} ${id}`).toBe(200);
  return ((await res.json()) as { record: Rec }).record;
};

/** The person writes one field over REST; the stored value is the verdict, not the status. */
const edits = async (person: Person, object: string, id: string, field: string, value: unknown): Promise<unknown> => {
  await verify.apiAs(person.token, 'PATCH', `/data/${object}/${id}`, { [field]: value });
  return (await verify.rows(object, { id }))[0]![field];
};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
}, 120_000);

describe('system_admin + sales_rep and the case\'s internal notes', () => {
  it('reads them and edits them', async () => {
    const person = await holder(['system_admin', 'sales_rep']);
    const made = await systemInsert(verify, 'crm_case', { subject: `Notes ${++k}`, description: 'The device reboots.', status: 'new', priority: 'medium', internal_notes: 'Known issue on the old firmware.' });
    expect(await served(person, 'crm_case', String(made.id))).toHaveProperty('internal_notes', 'Known issue on the old firmware.');
    expect(await edits(person, 'crm_case', String(made.id), 'internal_notes', 'Fixed in 2.4.')).toBe('Fixed in 2.4.');
  });
});

describe('sales_manager + sales_rep and the account\'s annual revenue', () => {
  it('edits it, as the manager did through Modify All on 18.6', async () => {
    const person = await holder(['sales_manager', 'sales_rep']);
    const account = await verify.hooks.run('crm_account', 'insert', { name: `Revenue ${++k}`, annual_revenue: 1_000_000 }, { as: admin });
    expect(Number(await edits(person, 'crm_account', String(account.id), 'annual_revenue', 2_500_000))).toBe(2_500_000);
  });
});
