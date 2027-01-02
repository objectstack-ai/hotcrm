// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import stack, { type AnyRec } from './helpers/composed-stack';
import { hotcrmStack } from './helpers/verify-stack';

/**
 * The two public forms are `form` items, and every door a person opens them
 * through still answers (#2843, ADR-0159).
 *
 * ### What moved
 *
 * Web-to-Lead and Web-to-Case were `formViews.web_to_lead` (`lead.view.ts`)
 * and `formViews.web_to_case` (`case.view.ts`). ADR-0159 makes a form with a
 * consumer its own metadata type, and 19 final refuses the old shape
 * (objectstack#37112), so both are `form` items now
 * (`src/sales/forms/lead.form.ts`, `src/service/forms/case.form.ts`). Their
 * names are the ones they were always served under (`OBJECT.KEY`), and their
 * public addresses are unchanged, so a share link already handed out works.
 *
 * ### The doors, as the console reaches them
 *
 *  - **Setup's list** reads `GET /meta/form` and lists every form that
 *    declares a public link (`publicFormRowsOf` in the console's Setup page):
 *    that is where an administrator switches a form off.
 *  - **The form itself, signed in,** is `GET /meta/form/:name`, the read the
 *    console's form page makes for `/forms/:name`.
 *  - **The share link** is `GET /forms/:slug` to load and
 *    `POST /forms/:slug/submit` to submit, both anonymous; the heading is served
 *    in the visitor's language from `forms.<name>.title`.
 *
 * A browser is not driven here: these are the requests the console makes, and
 * what it draws from their answers is the platform's to pin.
 */

type Rec = Record<string, any>;

interface PublicForm {
  name: string;
  object: string;
  slug: string;
  /** The heading in English, and in zh-CN through the `forms` family. */
  title: { en: string; 'zh-CN': string };
  /** The fields the form asks for, in order. */
  fields: string[];
  /** A submission the form accepts, and the column that finds the stored row. */
  submission: (tag: string) => Rec;
  findBy: (tag: string) => Rec;
}

const PUBLIC_FORMS: PublicForm[] = [
  {
    name: 'crm_lead.web_to_lead',
    object: 'crm_lead',
    slug: 'contact-us',
    title: { en: 'Contact Us', 'zh-CN': '联系我们' },
    fields: [
      'first_name', 'last_name', 'email', 'phone', 'mobile', 'title',
      'company', 'website', 'industry', 'number_of_employees', 'annual_revenue',
      'description',
    ],
    submission: (tag) => ({
      first_name: 'Ada', last_name: `Visitor ${tag}`, email: `${tag}@public-forms.test`,
      company: `Visitor Co ${tag}`, description: 'Please call me back.',
    }),
    findBy: (tag) => ({ email: `${tag}@public-forms.test` }),
  },
  {
    name: 'crm_case.web_to_case',
    object: 'crm_case',
    slug: 'support',
    title: { en: 'Contact Support', 'zh-CN': '联系支持团队' },
    fields: ['supplied_name', 'supplied_email', 'subject', 'description', 'type'],
    submission: (tag) => ({
      supplied_name: 'Ada Visitor', supplied_email: `${tag}@public-forms.test`,
      subject: `Printer jam ${tag}`, description: 'It jams on every page.',
    }),
    findBy: (tag) => ({ subject: `Printer jam ${tag}` }),
  },
];

const fieldNames = (sections: Rec[] | undefined): string[] => (sections ?? [])
  .flatMap((s) => s.fields ?? [])
  .map((f: unknown) => (typeof f === 'string' ? f : (f as Rec).field));

const itemsOf = (answer: unknown): Rec[] => {
  const a = answer as Rec;
  if (Array.isArray(a)) return a;
  if (Array.isArray(a?.items)) return a.items;
  if (Array.isArray(a?.data?.items)) return a.data.items;
  if (Array.isArray(a?.data)) return a.data;
  return [];
};

const docOf = (answer: unknown): Rec => {
  const a = answer as Rec;
  return (a?.item ?? a?.data?.item ?? (a?.data && !Array.isArray(a.data) ? a.data : a)) as Rec;
};

describe('the public forms are authored as `form` items (#2843)', () => {
  it('no view carries a `formViews` entry: two forms on one public address are refused', () => {
    const views: AnyRec[] = (stack as AnyRec).views ?? [];
    expect(views.length, 'no views read — this pin would judge nothing').toBeGreaterThan(10);
    const carriers = views.filter((v) => v.formViews !== undefined).map((v) => v.list?.data?.object ?? v.object);
    expect(carriers, 'a view still authors a form: the old shape 19 final refuses').toEqual([]);
  });

  it('both forms are `form` items under their served names, with their public addresses unchanged', () => {
    const forms: AnyRec[] = (stack as AnyRec).forms ?? [];
    for (const want of PUBLIC_FORMS) {
      const form = forms.find((f) => f.name === want.name);
      expect(form, `${want.name} is not a \`form\` item`).toBeDefined();
      expect(form!.object).toBe(want.object);
      expect(form!.sharing).toEqual({ enabled: true, allowAnonymous: true, publicLink: `/forms/${want.slug}` });
      expect(form!.title).toBe(want.title.en);
      expect(fieldNames(form!.sections)).toEqual(want.fields);
    }
  });
});

/**
 * What a visitor writes is plain text, typed and shown (#3108, ruled A
 * 2026-12-28): the column is a plain multi-line one, so the form gives a text
 * box without the staff editor's toolbar, and the record shows the text as
 * typed. A box over a markdown column is not enough: the record page then
 * joins the lines and drops pasted HTML.
 */
describe('a visitor writes plain text, and staff read it as typed (#3108)', () => {
  const objects: AnyRec[] = (stack as AnyRec).objects ?? [];

  it.each(PUBLIC_FORMS)('$name: `description` is a plain multi-line field', ({ name, object }) => {
    expect(objects.find((o) => o.name === object)?.fields?.description?.type).toBe('textarea');
    const forms: AnyRec[] = (stack as AnyRec).forms ?? [];
    const entry = (forms.find((f) => f.name === name)?.sections as Rec[])
      .flatMap((s) => s.fields ?? [])
      .find((f: unknown) => (f as Rec)?.field === 'description') as Rec | undefined;
    expect(entry, `${name} does not ask for the message`).toBeDefined();
    expect(entry!.widget, `${name} swaps the plain box for another editor`).toBeUndefined();
  });

  it.each(PUBLIC_FORMS)('$object: the message sits in a section that is open from the start', ({ object }) => {
    const o = objects.find((x) => x.name === object)!;
    const group = (o.fieldGroups as Rec[]).find((g) => g.key === o.fields.description.group);
    expect(group, `${object}.description is in no field group`).toBeDefined();
    expect(group!.collapse, `staff open "${group!.label}" to find the message`).not.toBe('collapsed');
  });

  it('a lead shows the message before the other Qualification fields', () => {
    const fields = objects.find((x) => x.name === 'crm_lead')!.fields as Rec;
    const drawn = Object.keys(fields).filter((f) => fields[f].group === 'qualification');
    expect(drawn[0]).toBe('description');
  });
});

describe('every door the console opens them through still answers (#2843)', () => {
  let verify: VerifyStack;
  let admin: string;
  let k = 0;

  beforeAll(async () => {
    verify = await hotcrmStack();
    admin = await verify.signIn();
  }, 120_000);

  it("Setup's list (`GET /meta/form`) lists both, each with its public address", async () => {
    const res = await verify.apiAs(admin, 'GET', '/meta/form');
    expect(res.status).toBe(200);
    const items = itemsOf(await res.json());
    for (const want of PUBLIC_FORMS) {
      const row = items.find((i) => i?.name === want.name);
      expect(row, `${want.name} is missing from the form list Setup reads`).toBeDefined();
      expect(row!.sharing?.publicLink, `${want.name} lost its public address in the list`).toBe(`/forms/${want.slug}`);
      expect(row!.sharing?.enabled, `${want.name} is listed switched off`).toBe(true);
    }
  }, 60_000);

  it('the signed-in read (`GET /meta/form/:name`) serves each form', async () => {
    for (const want of PUBLIC_FORMS) {
      const res = await verify.apiAs(admin, 'GET', `/meta/form/${want.name}`);
      expect(res.status, `${want.name} does not answer at /meta/form`).toBe(200);
      const doc = docOf(await res.json());
      expect(doc.name).toBe(want.name);
      expect(doc.object).toBe(want.object);
      expect(fieldNames(doc.sections)).toEqual(want.fields);
    }
  }, 60_000);

  it('the share link loads anonymously, the heading in the visitor’s language', async () => {
    for (const want of PUBLIC_FORMS) {
      for (const locale of ['en', 'zh-CN'] as const) {
        const res = await verify.api(`/forms/${want.slug}`, { headers: { 'accept-language': locale } });
        expect(res.status, `/forms/${want.slug} does not load (${locale})`).toBe(200);
        const body = (await res.json()) as Rec;
        expect(body.object).toBe(want.object);
        expect(body.form?.title, `/forms/${want.slug} heading in ${locale}`).toBe(want.title[locale]);
        expect(fieldNames(body.form?.sections)).toEqual(want.fields);
      }
    }
  }, 60_000);

  it('the share link submits anonymously, and the row lands', async () => {
    for (const want of PUBLIC_FORMS) {
      const tag = `pf${++k}-${want.slug}`;
      const res = await verify.api(`/forms/${want.slug}/submit`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(want.submission(tag)),
      });
      expect(res.status, `/forms/${want.slug}/submit refused a valid submission`).toBe(201);
      const id = String(((await res.json()) as Rec).id);
      const rows = await verify.rows(want.object, want.findBy(tag));
      expect(rows.map((r) => String(r.id)), `${want.name}: the submission stored no row`).toEqual([id]);
    }
  }, 60_000);
});
