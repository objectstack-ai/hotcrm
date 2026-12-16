// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Lead } from '../src/sales/objects/lead.object';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The lead's 姓名 (`crm_lead.full_name`) is stored, as the contact's is
 * (#2703, the stored half of #2685): the engine computes `personName` on
 * every insert and every update and writes the column, so a lead list sorts
 * by it. Until #2703 it was a formula with no column, and a sort on it was
 * refused.
 *
 * Measured through the REST door the console's list uses (`GET
 * /data/crm_lead?search=…&sort=…`, read off the console's own requests on
 * 19.0.0). Which cases tell this change from `main`:
 *
 * - they FAIL on `main`: the declaration case (`full_name` in
 *   `searchableFields`), the sort case, and the converted lead whose stored
 *   姓名 is NULL (there is no column to null on `main`; on `afe07ddd`, the
 *   column without the freeze's `ALLOWED` entry, it was refused 409);
 * - they PASS on `main` too, and pin values, not the storage: the insert and
 *   update cases read back through the engine (`verify.rows`), which computes
 *   a formula on read as well, and the whole-name search case, which the
 *   stored `display_title` (name + company) has answered since #2431.
 */

let verify: VerifyStack;
let manager: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@lead-stored-full-name.test', {
    name: 'Stored Name Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 180_000);

const rest = async (method: string, path: string, body?: unknown): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(manager.token, method, path, body);
  const text = await res.text();
  let parsed: Rec = {};
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
};
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_lead', { id }))[0]!;
const rowsOf = (body: Rec): Rec[] => (body.records ?? body.data ?? body.value ?? []) as Rec[];

/** A lead with these name parts, through REST; the parts a case leaves out are not sent at all. */
const lead = async (name: Rec, company = `Stored Name Co ${++k}`): Promise<string> => {
  const res = await rest('POST', '/data/crm_lead', {
    ...name, company, email: `lead${++k}@lead-stored-full-name.test`, status: 'new',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return String(res.body.record?.id ?? res.body.id);
};

describe('the declaration (#2703)', () => {
  it('full_name is one of the fields lead search reads', () => {
    expect(Lead.searchableFields).toContain('full_name');
  });
});

describe('the stored full name follows every write (#2703)', () => {
  it.each([
    ['both parts, Latin', { first_name: 'Mira', last_name: 'Costa' }, 'Mira Costa'],
    ['both parts, a CJK family name first with no space', { first_name: '伟', last_name: '张' }, '张伟'],
    ['姓氏 only', { last_name: '张伟' }, '张伟'],
    ['名字 only', { first_name: '张伟' }, '张伟'],
  ] as const)('insert, %s: stored %s', async (_case, name, shown) => {
    expect((await stored(await lead(name))).full_name).toBe(shown);
  });

  it('a value the client sends for full_name does not stand, on insert or on update', async () => {
    const id = await lead({ first_name: 'Ada', last_name: 'Lovelace', full_name: 'Forged' });
    expect((await stored(id)).full_name).toBe('Ada Lovelace');
    const res = await rest('PATCH', `/data/crm_lead/${id}`, { full_name: 'Forged' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await stored(id)).full_name).toBe('Ada Lovelace');
  });

  it('an update recomputes it: one part changed, one part cleared with "" and with null, another field edited', async () => {
    const id = await lead({ first_name: '伟', last_name: '张' });
    const steps: Array<[Rec, string]> = [
      [{ first_name: '娜' }, '张娜'],
      [{ first_name: '' }, '张'],
      [{ first_name: '伟' }, '张伟'],
      [{ last_name: null }, '伟'],
      [{ title: 'Buyer' }, '伟'],
      [{ last_name: 'Zhang' }, '伟 Zhang'],
    ];
    for (const [patch, shown] of steps) {
      const res = await rest('PATCH', `/data/crm_lead/${id}`, patch);
      expect(res.status, `${JSON.stringify(patch)}: ${JSON.stringify(res.body)}`).toBe(200);
      expect((await stored(id)).full_name, JSON.stringify(patch)).toBe(shown);
    }
  });
});

describe('a lead list searches and sorts by the full name (#2703)', () => {
  it('a search for the whole name as it reads finds the lead: 「张伟」 and "Mira Costa"', async () => {
    const tag = `${++k}`;
    const cjk = await lead({ first_name: `伟${tag}`, last_name: '张' });
    const latin = await lead({ first_name: 'Mira', last_name: `Costa${tag}` });
    for (const [term, id] of [[`张伟${tag}`, cjk], [`Mira Costa${tag}`, latin]] as const) {
      const res = await rest('GET', `/data/crm_lead?search=${encodeURIComponent(term)}`);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(rowsOf(res.body).map((r) => r.id), `search "${term}"`).toContain(id);
    }
  });

  it('a list sorts by full_name, ascending and descending', async () => {
    const company = `Sort By Name Co ${++k}`;
    for (const name of [{ first_name: 'Zoe', last_name: 'Adams' }, { first_name: '伟', last_name: '张' }, { first_name: 'Ada', last_name: 'Byron' }]) {
      await lead(name, company);
    }
    const asc = await rest('GET', `/data/crm_lead?search=${encodeURIComponent(company)}&sort=full_name`);
    expect(asc.status, JSON.stringify(asc.body)).toBe(200);
    expect(rowsOf(asc.body).map((r) => r.full_name)).toEqual(['Ada Byron', 'Zoe Adams', '张伟']);
    const desc = await rest('GET', `/data/crm_lead?search=${encodeURIComponent(company)}&sort=-full_name`);
    expect(desc.status, JSON.stringify(desc.body)).toBe(200);
    expect(rowsOf(desc.body).map((r) => r.full_name)).toEqual(['张伟', 'Zoe Adams', 'Ada Byron']);
  });
});

/**
 * A lead saved before #2703 holds no stored 姓名 until a write computes it
 * (a self-run upgrade, before `os migrate stored-expressions`). The engine
 * computes the field before the lead's hooks run, so the first write to such
 * a row carries `full_name` in its payload. On a CONVERTED lead the freeze
 * (`lead.hook.ts`, `ALLOWED`) must let that through, as it does the stored
 * `display_title`: refusing it refused every Description and Notes edit, and
 * the delete of the lead's contact (its `set_null` arrives as an update of the
 * lead), with "Cannot change Full Name on converted lead" (measured on
 * `afe07ddd`). The row is produced the way `stored-record-titles.test.ts`
 * produces an untitled one: converted through the real flow, then the column
 * nulled at the driver.
 */
describe('a converted lead whose stored 姓名 is NULL (#2703)', () => {
  const unname = async (id: string): Promise<void> => {
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_lead').update('crm_lead', id, { full_name: null });
    expect((await stored(id)).full_name ?? null, `crm_lead ${id} has no stored full name`).toBeNull();
  };

  it('takes a Description and a Notes edit, lets its contact be deleted, and still refuses a Company edit', async () => {
    const company = `Converted Name Co ${++k}`;
    const lead = await verify.hooks.run('crm_lead', 'insert', {
      company, email: `converted${k}@lead-stored-full-name.test`, first_name: '伟', last_name: '张',
      status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000,
    }, { as: manager.token });
    const started = await verify.flows.run('lead_conversion', { recordId: lead.id }, { as: manager.token });
    await verify.flows.resume(started, { createOpportunity: false }, { as: manager.token });
    const id = String(lead.id);
    const converted = await stored(id);
    expect(converted.is_converted).toBeTruthy();
    expect(converted.converted_contact, 'the conversion made a contact').toBeTruthy();

    await unname(id);
    const notes = await rest('PATCH', `/data/crm_lead/${id}`, { notes: 'Called back.' });
    expect(notes.status, JSON.stringify(notes.body)).toBe(200);

    await unname(id);
    const description = await rest('PATCH', `/data/crm_lead/${id}`, { description: 'Kept for the record.' });
    expect(description.status, JSON.stringify(description.body)).toBe(200);
    expect((await stored(id)).full_name, 'the edit filled the stored name').toBe('张伟');

    await unname(id);
    const contact = await rest('DELETE', `/data/crm_contact/${converted.converted_contact}`);
    expect(contact.status, JSON.stringify(contact.body)).toBe(200);
    expect((await stored(id)).converted_contact ?? null).toBeNull();

    await unname(id);
    const edit = await rest('PATCH', `/data/crm_lead/${id}`, { company: `Elsewhere ${k}` });
    expect(edit.status, JSON.stringify(edit.body)).toBe(409);
  });
});
