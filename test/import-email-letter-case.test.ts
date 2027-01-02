// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack } from './helpers/verify-stack';

/**
 * A contact or lead row finds its record whatever the letter case of its Email
 * cell (#3005).
 *
 * Both objects store the address lower-cased and both saved mappings match on
 * it. The cell was compared as typed: a contact row with a capital letter in
 * its address failed as a duplicate, and a lead row created a second lead.
 *
 * Through the door a user's file goes through: `POST /data/<object>/import`
 * with the mapping's name and CSV text, against the shipped app.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let admin: string;
let accountId: string;
let n = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  accountId = (await create('crm_account', { name: 'Letter Case Co' })).id;
}, 180_000);

const create = async (object: string, doc: Rec): Promise<Rec> =>
  verify.hooks.run(object, 'insert', doc, { as: admin });

const importRow = async (object: string, mappingName: string, row: Record<string, string>): Promise<Rec> => {
  const csv = `${Object.keys(row).join(',')}\n${Object.values(row).join(',')}\n`;
  const res = await verify.apiAs(admin, 'POST', `/data/${object}/import`, { mappingName, format: 'csv', csv });
  expect(res.status, await res.clone().text()).toBeLessThan(300);
  return ((await res.json()) as Rec).results[0];
};

const OBJECTS = {
  contact: {
    object: 'crm_contact',
    mapping: 'crm_contact_import',
    existing: (email: string) => ({ first_name: 'Old', last_name: 'Name', crm_account: accountId, email }),
    parent: { 'Account Name': 'Letter Case Co' },
  },
  lead: {
    object: 'crm_lead',
    mapping: 'crm_lead_import',
    existing: (email: string) => ({ first_name: 'Old', last_name: 'Name', company: 'Letter Case Co', email }),
    parent: { Company: 'Letter Case Co' },
  },
} as const;

const CELLS: Array<[string, (email: string) => string]> = [
  ['the stored address', (e) => e],
  ['the address with spaces around it', (e) => `  ${e} `],
  ['the address in upper case', (e) => e.toUpperCase()],
  ['the address with capitals and spaces', (e) => ` ${e.replace('ada', 'Ada').replace('example', 'Example')} `],
];

describe.each(Object.entries(OBJECTS))('a %s row updates the record that holds its address (#3005)', (_name, o) => {
  it.each(CELLS)('%s', async (_case, typed) => {
    const email = `ada${++n}@example.com`;
    const record = await create(o.object, o.existing(email));

    const result = await importRow(o.object, o.mapping, {
      'First Name': 'New', 'Last Name': 'Name', ...o.parent, Email: typed(email), Phone: '+1 555 0100',
    });

    expect([result.action, result.id], JSON.stringify(result)).toEqual(['updated', record.id]);
    const held = await verify.rows(o.object, { email });
    expect(held.map((r: Rec) => [r.id, r.first_name, r.phone])).toEqual([[record.id, 'New', '+1 555 0100']]);
  });
});
