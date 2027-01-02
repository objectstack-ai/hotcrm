// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Lead } from '../src/sales/objects/lead.object';
import { packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * A lead saves with an email, a phone or a mobile; one with none of the three
 * is refused (#3275, REQ-0015). Without an email the number needs 7 digits, the
 * same floor the duplicate check by phone has (#3276).
 *
 * Driven through the doors people use on the shipped app: the record API as a
 * sales rep, the public web form as a visitor, the saved import mapping, and
 * the Convert Lead flow. The readers of a lead's email on campaigns are in
 * `campaign-member-no-email.test.ts`.
 */

type Rec = Record<string, any>;

const MOBILE = '+86 138 0000 1234';

let verify: VerifyStack;
let rep: Person;
let admin: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@lead-without-email.test', {
    name: 'No Email Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const call = async (method: string, path: string, doc: Rec, locale = 'en') => {
  const res = await verify.raw(path, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}`, 'accept-language': locale },
    body: JSON.stringify(doc),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};
const leadDoc = (reach: Rec): Rec => ({ first_name: 'Nora', last_name: `Reach ${++k}`, company: `No Email Lead Co ${k}`, status: 'new', ...reach });
const createLead = (reach: Rec, locale?: string) => call('POST', '/api/v1/data/crm_lead', leadDoc(reach), locale);
const editLead = (id: string, doc: Rec) => call('PATCH', `/api/v1/data/crm_lead/${id}`, doc);
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
// English has no row of its own: the rule's authored message is the English text.
const refusalIn = (locale: string): string => String(locale === 'en'
  ? ((Lead as Rec).validations as Rec[]).find((v) => v.name === 'email_or_phone_required')!.message
  : (packFor(locale) as Rec).objects.crm_lead._validations.email_or_phone_required.message);

describe('one of Email, Phone and Mobile is enough', () => {
  it('the column is nullable in words, so an upgrade relaxes it', () => {
    const email = (Lead as Rec).fields.email;
    expect(email.required ?? false).toBe(false);
    expect(email.storage?.notNull).toBe(false);
  });

  it.each([
    ['only a mobile', { mobile: MOBILE }],
    ['only a phone', { phone: '010-12345678' }],
    ['only an email', { email: 'only@lead-without-email.test' }],
    ['a phone of 7 digits', { phone: '123-4567' }],
    ['a mobile typed in full-width digits', { mobile: '１３８００００１２３４' }],
    ['an email beside a phone that is no number', { phone: 'n/a', email: 'junk@lead-without-email.test' }],
    ['a mobile and a blank email', { mobile: MOBILE, email: '' }],
  ])('%s: saves, and a missing email is stored as empty', async (_case, reach: Rec) => {
    const made = await createLead(reach);
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    expect((await row('crm_lead', idOf(made.body))).email ?? null).toBe(reach.email || null);
  });

  it.each([
    ['all three left out', {}],
    ['all three blank', { email: '', phone: ' ', mobile: '' }],
    ['no number: abc', { phone: 'abc' }],
    ['no number: -', { mobile: '-' }],
    ['no number: n/a', { phone: 'n/a', mobile: 'n/a' }],
    ['too short: 6 digits', { phone: '12-34-56' }],
    ['too short: 6 digits split over the two', { phone: '123', mobile: '4567' }],
  ])('%s: refused, nothing stored', async (_case, reach) => {
    const made = await createLead(reach);
    expect([made.status, made.body.code], JSON.stringify(made.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(await verify.rows('crm_lead', { company: `No Email Lead Co ${k}` })).toHaveLength(0);
  });

  it.each(['en', 'zh-CN', 'es-ES', 'ja-JP'])('the %s refusal is one sentence that names the three fields', async (locale) => {
    const made = await createLead({}, locale);
    expect(made.status, JSON.stringify(made.body)).toBe(400);
    expect(String(made.body.error)).toContain(refusalIn(locale));
    const fields = (packFor(locale) as Rec).objects.crm_lead.fields;
    for (const field of ['email', 'phone', 'mobile']) {
      expect(refusalIn(locale).toLowerCase(), field).toContain(String(fields[field].label).toLowerCase());
    }
  });

  it('an edit cannot empty the last one, and can empty the email of a lead with a phone', async () => {
    const onlyEmail = idOf((await createLead({ email: `last${++k}@lead-without-email.test` })).body);
    for (const blank of ['', null]) {
      const refused = await editLead(onlyEmail, { email: blank });
      expect([refused.status, refused.body.code], JSON.stringify(refused.body)).toEqual([400, 'VALIDATION_FAILED']);
    }
    expect((await row('crm_lead', onlyEmail)).email).toMatch(/^last/);

    const both = idOf((await createLead({ email: `both${++k}@lead-without-email.test`, phone: '010-12345678' })).body);
    const emptied = await editLead(both, { email: '' });
    expect(emptied.status, JSON.stringify(emptied.body)).toBe(200);
    expect((await row('crm_lead', both)).email ?? null).toBeNull();
    const last = await editLead(both, { phone: '' });
    expect(last.status, JSON.stringify(last.body)).toBe(400);
  });
});

describe('the public web form', () => {
  const submit = async (reach: Rec) => {
    const company = `No Email Web Co ${++k}`;
    const res = await verify.api('/forms/contact-us/submit', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ last_name: 'Visitor', company, description: 'Please call.', ...reach }),
    });
    return { status: res.status, body: (await res.json()) as Rec, stored: await verify.rows('crm_lead', { company }) };
  };

  it('takes a visitor who leaves only a mobile', async () => {
    const sent = await submit({ mobile: MOBILE });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    expect(sent.stored.map((l) => [l.mobile, l.email ?? null, l.lead_source])).toEqual([[MOBILE, null, 'web']]);
  });

  it('refuses a visitor who leaves none of the three, naming them', async () => {
    const sent = await submit({});
    expect([sent.status, sent.body.code ?? sent.body.error?.code], JSON.stringify(sent.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(JSON.stringify(sent.body)).toContain(refusalIn('en'));
    expect(sent.stored).toHaveLength(0);
  });
});

describe('an import', () => {
  const importCsv = async (csv: string): Promise<Rec[]> => {
    const res = await verify.apiAs(admin, 'POST', '/data/crm_lead/import', { mappingName: 'crm_lead_import', format: 'csv', csv });
    expect(res.status, await res.clone().text()).toBeLessThan(300);
    return ((await res.json()) as Rec).results;
  };

  it('of the same file twice: the row with an email updates, the row without one is created again, the row with none of the three fails', async () => {
    const n = ++k;
    const csv = [
      'Last Name,Company,Email,Phone,Mobile',
      `Mail,Import Co ${n},mail${n}@lead-without-email.test,,`,
      `Mobile,Import Co ${n},,,${MOBILE}`,
      `Nothing,Import Co ${n},,,`,
    ].join('\n');

    const first = await importCsv(csv);
    expect(first.map((r) => r.action), JSON.stringify(first)).toEqual(['created', 'created', 'failed']);
    expect(JSON.stringify(first[2])).toContain(refusalIn('en'));

    const second = await importCsv(csv);
    expect(second.map((r) => r.action), JSON.stringify(second)).toEqual(['updated', 'created', 'failed']);
    const held = await verify.rows('crm_lead', { company: `Import Co ${n}` });
    expect(held.map((l) => l.last_name).sort()).toEqual(['Mail', 'Mobile', 'Mobile']);
  });

  // The platform refuses a file with no column for the key the mapping matches
  // on, before any row. The manuals say to keep the Email column, even empty.
  it('of a file with no Email column is refused as a whole, naming the column', async () => {
    const csv = `Last Name,Company,Mobile\nColumnless,Import Co ${++k},${MOBILE}\n`;
    const res = await verify.apiAs(admin, 'POST', '/data/crm_lead/import', { mappingName: 'crm_lead_import', format: 'csv', csv });
    const body = (await res.json()) as Rec;
    expect([res.status, body.code], JSON.stringify(body)).toEqual([400, 'INVALID_REQUEST']);
    expect(await verify.rows('crm_lead', { company: `Import Co ${k}` })).toHaveLength(0);
  });
});

describe('what reads the email', () => {
  it('the score gives no company-email point without an email', async () => {
    const made = await createLead({ mobile: MOBILE, email: '  ', title: 'CEO' });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    // Senior title 1.5 + a number 0.5 = 2; a company email would make it 3.
    expect((await row('crm_lead', idOf(made.body))).rating).toBe(2);
  });

  it('the duplicate check matches no record that has no email either', async () => {
    const [account] = await verify.seed('crm_account', [{ name: `No Email Dup ${++k}`, owner_id: rep.id }]);
    await verify.seed('crm_contact', [{ last_name: 'Blank', crm_account: account!.id, owner_id: rep.id }]);
    // Two numbers: the same one would match by phone (#3276).
    await createLead({ mobile: '13900000001' });
    const made = await createLead({ mobile: '13900000002', email: '' });
    expect(await row('crm_lead', idOf(made.body))).toMatchObject({
      duplicate_status: null, duplicate_of_type: null, duplicate_of_contact: null, duplicate_of_lead: null,
    });
  });

  it('converting makes an account, a NEW contact without an email, and a deal; an existing contact without an email is left alone', async () => {
    const n = ++k;
    const [other] = await verify.seed('crm_account', [{ name: `No Email Other ${n}`, owner_id: rep.id }]);
    // Same name, same number, no email: everything that could make it look like a match.
    const [bystander] = await verify.seed('crm_contact', [{
      first_name: 'Nora', last_name: `Convert ${n}`, mobile: MOBILE, crm_account: other!.id, owner_id: rep.id,
    }]);
    const before = await row('crm_contact', bystander!.id as string);
    const lead = await verify.hooks.run('crm_lead', 'insert', {
      first_name: 'Nora', last_name: `Convert ${n}`, company: `No Email Convert ${n}`, mobile: MOBILE, title: 'CTO',
      status: 'qualified', need_type: 'new_implementation', estimated_amount: 40_000,
    }, { as: rep.token });

    const started = await verify.flows.run('lead_conversion', { recordId: lead.id }, { as: rep.token }) as Rec;
    const screen = (started.screen ?? started.output?.screen) as Rec;
    expect(screen?.nodeId, JSON.stringify(started)).toBe('screen_1');
    expect(screen.description).toContain(`This lead has no email address, so converting creates a new contact named Nora Convert ${n}.`);
    expect(screen.description, 'it speaks of an email address the lead does not have').not.toContain("this lead's email address");
    const answers: Rec = {};
    for (const f of screen.fields as Rec[]) if (f.defaultValue !== undefined) answers[f.name] = f.defaultValue;
    await verify.flows.resume(started as never, { ...answers, createOpportunity: true }, { as: rep.token });

    const converted = await row('crm_lead', lead.id as string);
    expect(converted).toMatchObject({ is_converted: true, status: 'converted' });
    expect((await row('crm_account', converted.converted_account)).name).toBe(`No Email Convert ${n}`);
    expect(converted.converted_contact).not.toBe(bystander!.id);
    expect(await row('crm_contact', converted.converted_contact)).toMatchObject({
      crm_account: converted.converted_account, last_name: `Convert ${n}`, mobile: MOBILE, email: null,
    });
    expect(await row('crm_opportunity', converted.converted_opportunity)).toMatchObject({ primary_contact: converted.converted_contact });
    expect(await row('crm_contact', bystander!.id as string)).toEqual(before);
  });
});
