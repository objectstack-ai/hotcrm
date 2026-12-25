// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A caller is found by the number they call from (#3106): a contact and a lead
 * by Phone or Mobile, an account by Phone. Read through the two doors people
 * search at: the search box at the top (`GET /search`) and the search of a
 * list (`GET /data/OBJECT?search=…`).
 *
 * The spellings are the ones the manual says work (`crm_getting_started`,
 * "Finding a record"). A number is matched as it is stored, so the manual also
 * says which spellings find nothing; those are the platform's matching rule and
 * are not pinned here.
 */

let verify: VerifyStack;
let rep: Person;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@search-by-phone.test', {
    name: 'Phone Search Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const rest = async (method: string, path: string, body?: unknown): Promise<Rec> => {
  const res = await verify.apiAs(rep.token, method, path, body);
  const text = await res.text();
  expect(res.ok, `${method} ${path}: ${res.status} ${text}`).toBe(true);
  return JSON.parse(text) as Rec;
};

const create = async (object: string, data: Rec): Promise<string> => {
  const body = await rest('POST', `/data/${object}`, data);
  return String(body.record?.id ?? body.id);
};

/** The ids of `object` the two search doors answer for `term`. */
const found = async (object: string, term: string): Promise<{ list: string[]; box: string[] }> => {
  const q = encodeURIComponent(term);
  const list = await rest('GET', `/data/${object}?search=${q}`);
  const box = await rest('GET', `/search?q=${q}`);
  return {
    list: (list.records as Rec[]).map((r) => String(r.id)),
    box: (box.hits as Rec[]).filter((h) => h.object === object).map((h) => String(h.id)),
  };
};

/** The number as the record shows it, with spaces for the dashes, without the country code, and its last part. */
const spellings = (number: string): string[] => {
  const parts = number.split('-');
  return [number, parts.join(' '), parts.slice(1).join('-'), parts.at(-1)!];
};

describe('search finds the caller by number (#3106)', () => {
  it.each([
    ['a contact by Phone', 'crm_contact', 'phone', '+1-415-555-7311'],
    ['a contact by Mobile', 'crm_contact', 'mobile', '+1-415-555-7312'],
    ['a lead by Phone', 'crm_lead', 'phone', '+1-415-555-7313'],
    ['a lead by Mobile', 'crm_lead', 'mobile', '+1-415-555-7314'],
    ['an account by Phone', 'crm_account', 'phone', '+1-415-555-7315'],
  ])('%s', async (label, object, field, number) => {
    const name = `Phone Search ${label}`;
    const id = object === 'crm_account'
      ? await create(object, { name, [field]: number })
      : object === 'crm_lead'
        ? await create(object, { last_name: 'Caller', company: name, email: `${field}@search-by-phone.test`, status: 'new', [field]: number })
        : await create(object, {
          last_name: 'Caller',
          crm_account: await create('crm_account', { name }),
          [field]: number,
        });
    for (const term of spellings(number)) {
      expect(await found(object, term), `search "${term}"`).toEqual({ list: [id], box: [id] });
    }
  });
});
