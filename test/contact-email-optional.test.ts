// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Contact } from '../src/sales/objects/contact.object';
import contactHooks from '../src/sales/objects/contact.hook';
import { SendEmailAction } from '../src/sales/actions/contact.actions';
import { zhCN } from '../src/sales/translations/zh-CN';
import { hotcrmStack, runShippedHook, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A contact's Email is optional (#2683, the maintainer: 「我刚才录入联系人信息的
 * 时候，邮件是必填的，没必要。」).
 *
 * A contact known only by name and phone — from a business card or a call —
 * saves with a name and an account. `unique: true` stays: one address per
 * organization, through the composite `(organization_id, email)`, which treats
 * NULL as distinct, so any number of contacts without an address coexist; a
 * blank address is stored as NULL, never `''`. An action that needs the
 * address says so (Send Email), rather than failing in the mail door's words.
 *
 * Real writes on the shipped app booted by `@objectstack/verify`, as a sales
 * rep over REST.
 */

let verify: VerifyStack;
let rep: Person;
let accountId: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@contact-email-optional.test', {
    name: 'Optional Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Business Card Co', owner_id: rep.id }]);
  accountId = String(account!.id);
}, 180_000);

const send = async (method: string, path: string, doc: Rec, locale = 'en') => {
  const res = await verify.raw(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}`, 'accept-language': locale },
    body: JSON.stringify(doc),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};
const post = (path: string, doc: Rec, locale = 'en') => send('POST', path, doc, locale);
const patch = (id: string, doc: Rec) => send('PATCH', `/api/v1/data/crm_contact/${id}`, doc);
const integrity = ([contactHooks].flat() as Rec[]).find((h) => h.name === 'contact_integrity')!;
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_contact', { id }))[0]!;

describe('the declaration (#2683)', () => {
  it('is optional, nullable in words, and still unique', () => {
    const email = (Contact as any).fields.email;
    expect(email.required ?? false).toBe(false);
    // Declared `false`, not left out: the managed upgrade relaxes the NOT NULL
    // column earlier versions created only on exactly this value.
    expect(email.storage?.notNull).toBe(false);
    expect(email.unique).toBe(true);
  });
});

describe('a contact saves with a name and an account only (#2683)', () => {
  it('two contacts without an email coexist in one organization, both stored as NULL', async () => {
    const a = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `NoEmail ${++k}`, crm_account: accountId });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    const b = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `NoEmail ${++k}`, crm_account: accountId });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect((await stored(idOf(a.body))).email ?? null).toBeNull();
    expect((await stored(idOf(b.body))).email ?? null).toBeNull();
  });

  it('a blank address is stored as NULL, never as an empty string', async () => {
    const res = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `Blank ${++k}`, crm_account: accountId, email: '' });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect((await stored(idOf(res.body))).email ?? null).toBeNull();
  });

  it('a whitespace-only address is no address: stored as NULL, and two of them coexist', async () => {
    const a = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `Spaces ${++k}`, crm_account: accountId, email: '   ' });
    expect(a.status, JSON.stringify(a.body)).toBe(201);
    const b = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `Spaces ${++k}`, crm_account: accountId, email: '   ' });
    expect(b.status, JSON.stringify(b.body)).toBe(201);
    expect((await stored(idOf(a.body))).email ?? null).toBeNull();
    expect((await stored(idOf(b.body))).email ?? null).toBeNull();
  });

  it('a padded address is stored trimmed and lower-cased, and is the same address for uniqueness', async () => {
    const n = ++k;
    const padded = await post('/api/v1/data/crm_contact', { first_name: 'Ada', last_name: `Padded ${n}`, crm_account: accountId, email: ` Ada${n}@Example.com ` });
    expect(padded.status, JSON.stringify(padded.body)).toBe(201);
    expect((await stored(idOf(padded.body))).email).toBe(`ada${n}@example.com`);
    const plain = await post('/api/v1/data/crm_contact', { first_name: 'Ada', last_name: `Plain ${n}`, crm_account: accountId, email: `ada${n}@example.com` });
    expect([plain.status, plain.body.code], JSON.stringify(plain.body)).toEqual([409, 'DUPLICATE_VALUE']);
  });

  it('an edit that blanks the address (empty or spaces) stores NULL on each contact: 200', async () => {
    const ids: string[] = [];
    for (const blank of ['', '', '   ']) {
      const made = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `Cleared ${++k}`, crm_account: accountId, email: `cleared${k}@contact-email-optional.test` });
      expect(made.status, JSON.stringify(made.body)).toBe(201);
      const id = idOf(made.body);
      const res = await patch(id, { email: blank });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      ids.push(id);
    }
    for (const id of ids) expect((await stored(id)).email ?? null).toBeNull();
  });

  it('an edit to a padded address stores it trimmed and lower-cased', async () => {
    const made = await post('/api/v1/data/crm_contact', { first_name: 'Bo', last_name: `Edited ${++k}`, crm_account: accountId });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = idOf(made.body);
    const res = await patch(id, { email: `  Bo${k}@Example.com ` });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await stored(id)).email).toBe(`bo${k}@example.com`);
  });

  it.each([
    [' Ada@Example.com ', 'ada@example.com'],
    ['', null],
    ['   ', null],
  ])('the hook as shipped stores %j as %j, on insert and on update (#3005)', async (typed, canonical) => {
    for (const event of ['beforeInsert', 'beforeUpdate']) {
      const written = await runShippedHook(verify, integrity, {
        event, as: rep.token, input: { email: typed }, previous: event === 'beforeUpdate' ? { id: 'none', email: null } : undefined,
      });
      expect(written.email, event).toBe(canonical);
    }
  });

  it('a duplicate address in the organization is still refused: 409 DUPLICATE_VALUE', async () => {
    const email = `taken${++k}@contact-email-optional.test`;
    const first = await post('/api/v1/data/crm_contact', { first_name: 'Ada', last_name: `Taken ${k}`, crm_account: accountId, email });
    expect(first.status, JSON.stringify(first.body)).toBe(201);
    const again = await post('/api/v1/data/crm_contact', { first_name: 'Ada', last_name: `Again ${k}`, crm_account: accountId, email });
    expect([again.status, again.body.code], JSON.stringify(again.body)).toEqual([409, 'DUPLICATE_VALUE']);
    expect(await verify.rows('crm_contact', { email })).toHaveLength(1);
  });
});

describe('Send Email on a contact with no address says so (#2683)', () => {
  it.each([
    ['en', undefined],
    ['zh-CN', undefined],
    ['en', '   '],
  ])('a %s caller reads why nothing was sent, and nothing is queued (email sent: %j)', async (locale, email) => {
    const made = await post('/api/v1/data/crm_contact', { first_name: 'Pat', last_name: `Mailless ${++k}`, crm_account: accountId, ...(email === undefined ? {} : { email }) });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const id = idOf(made.body);
    const res = await post('/api/v1/actions/crm_contact/send_email', { recordId: id, params: { subject: 'Hello', body: 'Hi' } }, locale);
    const error = (res.body.error ?? {}) as Rec;
    expect([res.status, error.code], JSON.stringify(res.body)).toEqual([400, 'VALIDATION_FAILED']);
    const declared = locale === 'en'
      ? (SendEmailAction as Rec).refusals.VALIDATION_FAILED.message
      : (zhCN as Rec).objects.crm_contact._actions.send_email.refusals.VALIDATION_FAILED.message;
    expect(error.message).toBe(declared);
    expect((await stored(id)).last_contacted_date ?? null, 'no recency stamp for a send that did not happen').toBeNull();
  });
});
