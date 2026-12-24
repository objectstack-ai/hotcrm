// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Contact } from '../src/sales/objects/contact.object';
import { Lead } from '../src/sales/objects/lead.object';
import { WebToLeadForm } from '../src/sales/forms/lead.form';
import { zhCN } from '../src/sales/translations/zh-CN';
import { hotcrmStack, signUpPerson, notificationsTo, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * 姓氏 and 名字 are both optional, and at least one is required (#2684, the
 * maintainer: 「苹果手机通讯录也是 姓和名分开，我随便填哪个都可以，好像也没什么问题，
 * 是不是这是最简化的方案」). On a lead and on a contact, the whole name in
 * either field alone — 姓氏 「张伟」, or 名字 「张伟」 — saves, and every
 * surface that composes the name (`personNameSource`, `_person-name.ts`)
 * reads 「张伟」. A record with both empty is refused, in the reader's
 * language. A lead still needs its Company and a contact its Account.
 *
 * The name a write leaves out arrives ABSENT, not null (measured on 19.0.0:
 * before `has()` guarded both parts, a contact sent with only `last_name`
 * stored `full_name` NULL, `No such key: first_name`), so each case below
 * sends the other part not at all.
 */

let verify: VerifyStack;
let manager: Person;
let accountId: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@person-name-at-least-one.test', {
    name: 'Name Rule Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Name Rule Co', owner_id: manager.id }]);
  accountId = String(account!.id);
}, 180_000);

const call = async (method: string, path: string, doc?: Rec, locale = 'en') => {
  const res = await verify.raw(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${manager.token}`, 'accept-language': locale },
    body: doc === undefined ? undefined : JSON.stringify(doc),
  });
  const text = await res.text();
  let body: Rec = {};
  try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { status: res.status, body };
};
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const leadDoc = (name: Rec): Rec => ({ ...name, company: `Name Rule Lead Co ${++k}`, email: `lead${k}@person-name-at-least-one.test`, status: 'new' });
const contactDoc = (name: Rec): Rec => ({ ...name, crm_account: accountId, email: `contact${++k}@person-name-at-least-one.test` });

const SINGLE = [['姓氏 only', { last_name: '张伟' }], ['名字 only', { first_name: '张伟' }]] as const;
const declared = (object: Rec): string =>
  String((object.validations as Rec[]).find((v) => v.name === 'person_name_required')!.message);

describe('the declaration (#2684)', () => {
  it.each([['crm_contact', Contact], ['crm_lead', Lead]] as const)('%s: both name parts optional and nullable in words, one rule for at least one', (_name, object) => {
    for (const part of ['first_name', 'last_name']) {
      const field = (object as Rec).fields[part];
      expect(field.required ?? false, part).toBe(false);
      expect(field.storage?.notNull, part).toBe(false);
    }
    expect(declared(object as Rec)).toBeTruthy();
  });

  it('a lead still requires Company, a contact still requires Account', () => {
    expect((Lead as Rec).fields.company.required).toBe(true);
    expect((Contact as Rec).fields.crm_account.required).toBe(true);
  });

  it('the public web-to-lead form requires neither part on its own', () => {
    const entries = WebToLeadForm.sections!.flatMap((s) => s.fields ?? []) as Array<string | Rec>;
    for (const part of ['first_name', 'last_name']) {
      const entry = entries.find((f) => (typeof f === 'string' ? f : f.field) === part);
      expect(entry, `${part} stays on the form`).toBeDefined();
      expect(typeof entry === 'string' ? false : entry!.required ?? false, part).toBe(false);
    }
  });
});

describe('the whole name in either field saves and reads 「张伟」 (#2684)', () => {
  it.each(SINGLE)('contact, %s: 201, stored full_name 「张伟」', async (_case, name) => {
    const res = await call('POST', '/api/v1/data/crm_contact', contactDoc(name));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    expect((await stored('crm_contact', idOf(res.body))).full_name).toBe('张伟');
  });

  it.each(SINGLE)('lead, %s: 201, full_name 「张伟」 and the stored title 「张伟 - Company」', async (_case, name) => {
    const doc = leadDoc(name);
    const res = await call('POST', '/api/v1/data/crm_lead', doc);
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const id = idOf(res.body);
    expect((await stored('crm_lead', id)).display_title).toBe(`张伟 - ${doc.company}`);
    expect((await stored('crm_lead', id)).full_name, 'the stored full name (#2703)').toBe('张伟');
    const read = await call('GET', `/api/v1/data/crm_lead/${id}`);
    expect((read.body.record ?? read.body).full_name).toBe('张伟');
  });

  it('an update that names neither part keeps the name; one that empties the only part is refused', async () => {
    const res = await call('POST', '/api/v1/data/crm_contact', contactDoc({ last_name: '张伟' }));
    const id = idOf(res.body);
    const edit = await call('PATCH', `/api/v1/data/crm_contact/${id}`, { title: 'Buyer' });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect((await stored('crm_contact', id)).full_name).toBe('张伟');
    const emptied = await call('PATCH', `/api/v1/data/crm_contact/${id}`, { last_name: '' });
    expect([emptied.status, emptied.body.code], JSON.stringify(emptied.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect((await stored('crm_contact', id)).last_name).toBe('张伟');
  });

  it('a 名字-only contact keeps its name through an edit of another field, and its 姓氏 stays empty', async () => {
    const res = await call('POST', '/api/v1/data/crm_contact', contactDoc({ first_name: '张伟' }));
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const id = idOf(res.body);
    const edit = await call('PATCH', `/api/v1/data/crm_contact/${id}`, { title: 'Buyer' });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    const row = await stored('crm_contact', id);
    expect(row.last_name ?? null).toBeNull();
    expect(row.full_name).toBe('张伟');
  });

  it('a web-to-lead visitor who fills neither part is refused, and no lead is stored', async () => {
    const tag = `${++k}`;
    const company = `Web Nameless Co ${tag}`;
    const res = await verify.api('/forms/contact-us/submit', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: `nameless${tag}@person-name-at-least-one.test`, company, description: 'Please call.' }),
    });
    const body = (await res.json()) as Rec;
    expect([res.status, body.code ?? body.error?.code], JSON.stringify(body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(await verify.rows('crm_lead', { company })).toHaveLength(0);
  });

  it('a web-to-lead visitor who fills 姓氏 alone is taken', async () => {
    const tag = `${++k}`;
    const res = await verify.api('/forms/contact-us/submit', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ last_name: '张伟', email: `web${tag}@person-name-at-least-one.test`, company: `Web Co ${tag}`, description: 'Please call.' }),
    });
    expect(res.status).toBe(201);
    const row = await stored('crm_lead', String(((await res.json()) as Rec).id));
    expect(row.display_title).toBe(`张伟 - Web Co ${tag}`);
  });

  it('a lead with only 姓氏 converts into a contact titled 「张伟」, and the confirmation names 「张伟」', async () => {
    const doc: Rec = { ...leadDoc({ last_name: '张伟' }), status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000 };
    const lead = await verify.hooks.run('crm_lead', 'insert', doc, { as: manager.token });
    const started = await verify.flows.run('lead_conversion', { recordId: lead.id }, { as: manager.token });
    const paused = started as Rec;
    const prefilled: Rec = {};
    for (const f of ((paused.screen ?? paused.output?.screen)?.fields ?? []) as Rec[]) {
      if (f.defaultValue !== undefined) prefilled[f.name] = f.defaultValue;
    }
    await verify.flows.resume(started, { ...prefilled, createOpportunity: false }, { as: manager.token });
    const [acct] = await verify.rows('crm_account', { name: doc.company });
    expect(acct, 'the conversion made the account').toBeDefined();
    const contacts = await verify.rows('crm_contact', { crm_account: acct!.id });
    expect(contacts.map((c) => [c.full_name, c.first_name ?? null, c.last_name])).toEqual([['张伟', null, '张伟']]);
    const notices = (await notificationsTo(verify, manager.id, 'lead_converted'))
      .filter((n) => n.payload?.actionUrl === `/crm_account/${acct!.id}`);
    expect(notices.map((n) => n.payload.templateData.person_name)).toEqual(['张伟']);
  });

  it('a new contact with only 名字 prompts its owner with person_name 「张伟」', async () => {
    const contact = await verify.hooks.run('crm_contact', 'insert', { ...contactDoc({ first_name: '张伟' }), email_opt_out: false }, { as: manager.token });
    const prompts = (await notificationsTo(verify, manager.id, 'contact_welcome'))
      .filter((n) => n.payload?.actionUrl === `/crm_contact/${contact.id}`);
    expect(prompts.map((n) => n.payload.templateData.person_name)).toEqual(['张伟']);
  });
});

describe('both parts empty is refused, in the reader\'s language (#2684)', () => {
  const BOTH_EMPTY = [['left out', {}], ['blank', { first_name: '', last_name: '  ' }]] as const;

  it.each(BOTH_EMPTY)('contact, both %s: 400 VALIDATION_FAILED, nothing stored', async (_case, name) => {
    const doc = contactDoc(name);
    const res = await call('POST', '/api/v1/data/crm_contact', doc);
    expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(String(res.body.error)).toContain(declared(Contact as Rec));
    expect(await verify.rows('crm_contact', { email: doc.email })).toEqual([]);
  });

  it.each(BOTH_EMPTY)('lead, both %s: 400 VALIDATION_FAILED, nothing stored', async (_case, name) => {
    const doc = leadDoc(name);
    const res = await call('POST', '/api/v1/data/crm_lead', doc);
    expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(String(res.body.error)).toContain(declared(Lead as Rec));
    expect(await verify.rows('crm_lead', { email: doc.email })).toEqual([]);
  });

  it.each([['crm_contact', contactDoc], ['crm_lead', leadDoc]] as const)('%s: a zh-CN caller reads the pack sentence', async (object, make) => {
    const res = await call('POST', `/api/v1/data/${object}`, make({}), 'zh-CN');
    expect([res.status, res.body.code], JSON.stringify(res.body)).toEqual([400, 'VALIDATION_FAILED']);
    const pack = (zhCN as Rec).objects[object]._validations.person_name_required.message;
    expect(String(res.body.error)).toContain(pack);
  });
});
