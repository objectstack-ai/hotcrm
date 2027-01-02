// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { PHONE_FILL_LIMIT } from '../src/sales/flows/phone-match-fill.flow';
import { packFor } from './helpers/composed-stack';
import { conditionHolds, hotcrmStack, recordEngineWrites, runScheduledFlow, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * A new lead whose phone number is already on a contact or an open lead is
 * Suspected (#3276, REQ-0015), through the record API as a sales rep, and the
 * rows an earlier version stored are compared after the hourly fill. How one
 * number is folded is `phone-key.test.ts`'s.
 */

type Rec = Record<string, any>;
const FLOW = 'phone_match_fill';

let verify: VerifyStack;
let rep: Person;
let colleague: Person;
let account: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  const person = (name: string) => signUpPerson(verify, `${name}@lead-phone.test`, { name, positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  rep = await person('rep');
  colleague = await person('colleague');
  account = String((await verify.seed('crm_account', [{ name: 'Lead Phone Customer', owner_id: colleague.id }]))[0]!.id);
}, 240_000);

/** A mobile no other case uses, as its 11 digits; a Beijing landline's 8. */
const mobile = (): string => `188${String(10_000_000 + ++k)}`;
const local = (): string => String(61_000_000 + ++k);
const spaced = (n: string): string => `+86 ${n.slice(0, 3)} ${n.slice(3, 7)} ${n.slice(7)}`;

const call = async (who: Person, method: string, path: string, doc?: Rec) => {
  const res = await verify.raw(`/api/v1${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const newLead = async (doc: Rec, who = rep): Promise<Rec> => {
  const made = await call(who, 'POST', '/data/crm_lead', { last_name: `Caller ${++k}`, company: `Lead Phone Co ${k}`, status: 'new', ...doc });
  expect(made.status, JSON.stringify(made.body)).toBe(201);
  return row('crm_lead', String(made.body.record?.id ?? made.body.id));
};
const contact = async (doc: Rec): Promise<string> =>
  String((await verify.seed('crm_contact', [{ last_name: `Known ${++k}`, crm_account: account, owner_id: colleague.id, ...doc }]))[0]!.id);
const claim = (lead: Rec): unknown[] =>
  [lead.duplicate_status ?? null, lead.duplicate_matched_by ?? null, lead.duplicate_of_type ?? null, lead.duplicate_of_contact ?? lead.duplicate_of_lead ?? null];
const NONE = [null, null, null, null];
const byPhone = (type: 'crm_contact' | 'crm_lead', id: string): unknown[] => ['suspected', 'phone', type, id];
/** The row as an earlier version stored it: no key. */
const unkeyed = async (object: string, id: string): Promise<string> => {
  await systemUpdate(verify, object, { id, phone_normalized: null, mobile_normalized: null });
  return id;
};
/** What the conversion leaves on the lead. */
const convert = async (id: string): Promise<Rec> =>
  systemUpdate(verify, 'crm_lead', { id, is_converted: true, status: 'converted', converted_account: account, converted_contact: await contact({}) });
const fill = (): Promise<Rec> => runScheduledFlow(verify, FLOW);

describe('a mobile number matches by itself', () => {
  it.each([['phone', 'phone'], ['phone', 'mobile'], ['mobile', 'phone'], ['mobile', 'mobile']])('%s on the contact, %s on the lead, written either way', async (held, given) => {
    for (const [there, here] of [[spaced, String], [String, spaced]] as const) {
      const n = mobile();
      const known = await contact({ [held]: there(n) });
      expect(claim(await newLead({ [given]: here(n) }))).toEqual(byPhone('crm_contact', known));
    }
  });

  it('a contact before an open lead, the oldest before a newer one, and never a converted lead', async () => {
    const n = mobile();
    const converted = await newLead({ mobile: n });
    await convert(converted.id);
    const first = await newLead({ mobile: n });
    expect(claim(first), 'the converted one is not named').toEqual(NONE);
    const second = await newLead({ phone: n });
    expect(claim(second)).toEqual(byPhone('crm_lead', first.id));
    expect(claim(await newLead({ mobile: n })), 'both later ones name the first').toEqual(byPhone('crm_lead', first.id));
    const known = await contact({ mobile: n });
    expect(claim(await newLead({ mobile: n }))).toEqual(byPhone('crm_contact', known));
  });
});

describe('a landline matches with the same name only', () => {
  it('010-… and +86 10 … are one number: flagged with the same name, not with another', async () => {
    const n = local();
    const known = await contact({ first_name: '伟', last_name: '张', phone: `010-${n}` });
    const number = `+86 10 ${n.slice(0, 4)} ${n.slice(4)}`;
    expect(claim(await newLead({ last_name: '张伟', phone: number }))).toEqual(byPhone('crm_contact', known));
    expect(claim(await newLead({ last_name: '张', first_name: '伟', mobile: `${number} 转801` }))).toEqual(byPhone('crm_contact', known));
    expect(claim(await newLead({ last_name: '李伟', phone: number }))).toEqual(NONE);
  });

  it('a Latin name in any letter case', async () => {
    const n = local();
    const known = await contact({ first_name: 'Ada', last_name: 'Lovelace', phone: `010-${n}` });
    expect(claim(await newLead({ first_name: 'ada', last_name: 'LOVELACE', phone: `010${n}` }))).toEqual(byPhone('crm_contact', known));
  });

  it('a US number is not the mainland number with the same digits', async () => {
    await contact({ last_name: 'Same Name', mobile: '13105550123' });
    const us = await newLead({ last_name: 'Same Name', phone: '+1 310 555 0123' });
    expect(claim(us)).toEqual(NONE);
    expect(claim(await newLead({ last_name: 'Same Name', mobile: '001 310 555 0123' })), 'the same US number does match').toEqual(byPhone('crm_lead', us.id));
  });

  it('two numbers too short to compare are not one number', async () => {
    await contact({ last_name: 'Short', phone: '8001' });
    expect(claim(await newLead({ last_name: 'Short', phone: '8001', email: `short${local()}@lead-phone.test` }))).toEqual(NONE);
  });
});

describe('what the check leaves alone', () => {
  it('the email wins when it names one record and the phone another', async () => {
    const n = mobile();
    await contact({ mobile: n });
    const other = await newLead({ email: `wins${n}@lead-phone.test` });
    expect(claim(await newLead({ email: `WINS${n}@lead-phone.test`, mobile: n }))).toEqual(['suspected', 'email', 'crm_lead', other.id]);
    const found = claim(await newLead({ email: `new${n}@lead-phone.test`, mobile: n }));
    expect(found.slice(0, 3), 'an email that matches nothing leaves it to the phone').toEqual(['suspected', 'phone', 'crm_contact']);
  });

  it('a person\'s verdict, and a later edit', async () => {
    const n = mobile();
    const known = await contact({ mobile: n });
    const own = String((await verify.seed('crm_account', [{ name: `Lead Phone Own ${++k}`, owner_id: rep.id }]))[0]!.id);
    const elsewhere = await contact({ crm_account: own, owner_id: rep.id });
    const judged = await newLead({ mobile: n, duplicate_status: 'confirmed', duplicate_of_type: 'crm_contact', duplicate_of_contact: elsewhere });
    expect(claim(judged)).toEqual(['confirmed', null, 'crm_contact', elsewhere]);
    const flagged = await newLead({ mobile: n });
    expect(claim(flagged)).toEqual(byPhone('crm_contact', known));
    const patch = (doc: Rec) => call(rep, 'PATCH', `/data/crm_lead/${flagged.id}`, doc);
    expect((await patch({ duplicate_status: null, duplicate_of_type: null, duplicate_of_contact: null })).status).toBe(200);
    expect(claim(await row('crm_lead', flagged.id))).toEqual(NONE);
    expect((await patch({ phone: n })).status).toBe(200);
    expect(claim(await row('crm_lead', flagged.id)), 'an edit asks nothing again').toEqual(NONE);
  });

  it('another organization\'s contact and lead', async () => {
    const n = mobile();
    const theirs = await contact({ mobile: n });
    const theirLead = await newLead({ phone: n });
    await systemUpdate(verify, 'crm_contact', { id: theirs, organization_id: 'org_elsewhere' });
    await systemUpdate(verify, 'crm_lead', { id: theirLead.id, organization_id: 'org_elsewhere' });
    const mine = await newLead({ mobile: n });
    expect(claim(mine)).toEqual(NONE);
    // And the other way round: a lead of theirs is compared with theirs.
    const made = await verify.seed('crm_lead', [{ last_name: 'Theirs', company: 'Elsewhere', status: 'new', mobile: n, organization_id: 'org_elsewhere' }]);
    expect(claim(await row('crm_lead', String(made[0]!.id)))).toEqual(byPhone('crm_contact', theirs));
  });
});

describe('who learns what', () => {
  it('a rep who cannot open the contact learns by phone what they learn by email, and nothing of the contact', async () => {
    const n = mobile();
    const known = await contact({ first_name: 'Secretive', last_name: `Person${k}`, mobile: n, email: `secret${n}@lead-phone.test` });
    expect((await call(rep, 'GET', `/data/crm_contact/${known}`)).status, 'the premise').toBeGreaterThanOrEqual(403);
    const read = async (doc: Rec) => {
      const { id } = await newLead(doc);
      const got = (await call(rep, 'GET', `/data/crm_lead/${id}`)).body;
      expect(JSON.stringify(got)).not.toMatch(/Secretive|Person\d/);
      const record = (got.record ?? got) as Rec;
      return Object.keys(record).filter((key) => key.startsWith('duplicate_') && record[key] != null && record[key] !== '').sort();
    };
    const learnt = await read({ mobile: spaced(n) });
    expect(learnt).toEqual(['duplicate_matched_by', 'duplicate_of_contact', 'duplicate_of_type', 'duplicate_status']);
    expect(await read({ email: `secret${n}@lead-phone.test` })).toEqual(learnt);
  });

  it('a web visitor is told nothing, and the lead is flagged', async () => {
    const n = mobile();
    const known = await contact({ mobile: n });
    const submit = async (number: string) => {
      const company = `Lead Phone Web ${++k}`;
      const res = await verify.api('/forms/contact-us/submit', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ last_name: 'Visitor', company, description: 'Call me.', mobile: number, duplicate_matched_by: 'email' }),
      });
      expect(res.status, await res.clone().text()).toBe(201);
      return { answer: (await res.json()) as Rec, lead: (await verify.rows('crm_lead', { company }))[0]! };
    };
    const hit = await submit(n);
    const miss = await submit(mobile());
    expect(claim(hit.lead)).toEqual(byPhone('crm_contact', known));
    expect(claim(miss.lead)).toEqual(NONE);
    expect(JSON.stringify(hit.answer).replaceAll(hit.lead.id, 'ID')).toBe(JSON.stringify(miss.answer).replaceAll(miss.lead.id, 'ID'));
  });

  it('the keys are the hooks\' to write: a value a person sends never stands', async () => {
    const n = mobile();
    const forged = { phone_normalized: n, mobile_normalized: n };
    const made = await newLead({ email: `forged${n}@lead-phone.test`, ...forged, duplicate_matched_by: 'phone' });
    expect([made.phone_normalized, made.mobile_normalized, made.duplicate_matched_by]).toEqual([null, null, null]);
    await call(rep, 'PATCH', `/data/crm_lead/${made.id}`, { ...forged, title: 'Buyer' });
    const after = await row('crm_lead', made.id);
    expect([after.title, after.phone_normalized, after.mobile_normalized]).toEqual(['Buyer', null, null]);
    const sent = await call(colleague, 'POST', '/data/crm_contact', { last_name: 'Forged', crm_account: account, ...forged });
    expect(sent.status, JSON.stringify(sent.body)).toBe(201);
    const stored = await row('crm_contact', String(sent.body.record?.id ?? sent.body.id));
    expect([stored.phone_normalized, stored.mobile_normalized]).toEqual([null, null]);
  });

  it('the keys are hidden and read-only wherever company_normalized is', async () => {
    const shape = (object: string, field: string): unknown[] => {
      const f = verify.metadata.items<Rec>('object').find((o) => o.name === object)!.fields[field];
      return [f.hidden, f.readonly, f.searchable ?? false];
    };
    const reference = shape('crm_lead', 'company_normalized');
    expect(reference).toEqual([true, true, false]);
    for (const object of ['crm_lead', 'crm_contact']) for (const field of ['phone_normalized', 'mobile_normalized']) expect(shape(object, field), `${object}.${field}`).toEqual(reference);
  });

  it('a number that is changed or emptied takes its key along', async () => {
    const [a, b] = [mobile(), mobile()];
    const lead = await newLead({ phone: a, mobile: a });
    await call(rep, 'PATCH', `/data/crm_lead/${lead.id}`, { phone: spaced(b) });
    expect(await row('crm_lead', lead.id)).toMatchObject({ phone_normalized: b, mobile_normalized: a });
    await call(rep, 'PATCH', `/data/crm_lead/${lead.id}`, { mobile: null });
    expect((await row('crm_lead', lead.id)).mobile_normalized ?? null).toBeNull();
  });
});

describe('the conversion screen', () => {
  it.each(['en', 'zh-CN', 'es-ES', 'ja-JP'])('says in %s that the phone number matched, and only that', (locale) => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === 'lead_conversion')!;
    const text = String(locale === 'en' ? flow.nodes.find((n: Rec) => n.id === 'screen_1').config.description : (packFor(locale) as Rec).flows.lead_conversion.screens.screen_1.description);
    const sentence = (hole: string): string => new RegExp(`\\{\\{ ${hole} \\| default:"([^"]*)" \\}\\}`).exec(text)![1]!;
    const words = { en: ['email address', 'phone number'], 'zh-CN': ['邮箱', '电话号码'], 'es-ES': ['dirección de correo', 'número de teléfono'], 'ja-JP': ['メールアドレス', '電話番号'] }[locale]!;
    expect(sentence('duplicateWarning')).toContain(words[0]);
    expect(sentence('phoneDuplicateWarning')).toContain(words[1]);
    expect(sentence('phoneDuplicateWarning')).not.toContain(words[0]);
  });

  it('on a lead flagged by its phone, and on one flagged by its email', async () => {
    const n = mobile();
    await contact({ mobile: n, email: `screen${n}@lead-phone.test` });
    const screenOf = async (doc: Rec): Promise<string> => {
      const lead = await newLead({ ...doc, need_type: 'new_implementation', estimated_amount: 1_000 });
      await systemUpdate(verify, 'crm_lead', { id: lead.id, status: 'qualified' });
      const run = await verify.flows.run('lead_conversion', { recordId: lead.id }, { as: rep.token }) as Rec;
      return String((run.screen ?? run.output?.screen)?.description);
    };
    const phone = await screenOf({ mobile: n });
    expect(phone).toContain('an existing record with the same phone number.');
    expect(phone).not.toContain('with the same email address');
    const email = await screenOf({ email: `screen${n}@lead-phone.test` });
    expect(email).toContain('an existing record with the same email address.');
    expect(email).not.toContain('phone number');
  });
});

describe('records saved before the keys existed', () => {
  it('are compared after the fill, and nothing but the key is written', async () => {
    const [a, b] = [mobile(), mobile()];
    const old = { contact: await unkeyed('crm_contact', await contact({ phone: spaced(a) })), lead: await unkeyed('crm_lead', (await newLead({ mobile: spaced(b) })).id) };
    expect(claim(await newLead({ mobile: a })), 'the premise: not found before').toEqual(NONE);
    const before = [await row('crm_contact', old.contact), await row('crm_lead', old.lead)];
    await fill();
    const after = [await row('crm_contact', old.contact), await row('crm_lead', old.lead)];
    const changed = after.map((now, i) => Object.keys(now).filter((key) => !['updated_at', 'updated_by'].includes(key) && JSON.stringify(now[key]) !== JSON.stringify(before[i]![key])));
    expect(changed).toEqual([['phone_normalized'], ['mobile_normalized']]);
    expect(claim(await newLead({ mobile: a }))).toEqual(byPhone('crm_contact', old.contact));
    expect(claim(await newLead({ phone: b }))).toEqual(byPhone('crm_lead', old.lead));
  });

  it('a number too short to compare is read once; a converted lead not at all; a second run writes nothing', async () => {
    const short = await unkeyed('crm_contact', await contact({ phone: '8001' }));
    const converted = (await newLead({ mobile: mobile() })).id;
    await convert(converted);
    await unkeyed('crm_lead', converted);
    await fill();
    expect((await row('crm_contact', short)).phone_normalized).toBe('-');
    expect((await row('crm_lead', converted)).mobile_normalized ?? null).toBeNull();
    const recorder = recordEngineWrites(verify);
    try {
      await fill();
      expect(['crm_contact', 'crm_lead'].flatMap((object) => recorder.of(object, 'update'))).toEqual([]);
    } finally {
      recorder.restore();
    }
  });

  it('a number somebody changes between the read and the write is not put back', async () => {
    const [a, b] = [mobile(), mobile()];
    const id = await unkeyed('crm_contact', await contact({ phone: a }));
    const ql = verify.kernel.getService<Rec>('objectql');
    const real = ql.update.bind(ql);
    let met = false;
    const spy = vi.spyOn(ql, 'update').mockImplementation((async (object: string, doc: Rec, options: Rec) => {
      if (!met && object === 'crm_contact' && doc.phone === a) {
        met = true;
        await real('crm_contact', { id, phone: b }, { where: { id }, context: { isSystem: true } });
      }
      return real(object, doc, options);
    }) as never);
    try {
      await fill();
    } finally {
      spy.mockRestore();
    }
    expect(met, 'the premise').toBe(true);
    expect(await row('crm_contact', id)).toMatchObject({ phone: b, phone_normalized: b });
  });

  it('a row of another organization gets its key too, and a row that is refused holds back no other', async () => {
    const [a, b, c] = [mobile(), mobile(), mobile()];
    const broken = await unkeyed('crm_contact', await contact({ phone: a }));
    const theirs = await unkeyed('crm_contact', await contact({ phone: b }));
    await systemUpdate(verify, 'crm_contact', { id: theirs, organization_id: 'org_elsewhere' });
    const last = await unkeyed('crm_contact', await contact({ phone: c }));
    const ql = verify.kernel.getService<Rec>('objectql');
    const real = ql.update.bind(ql);
    const spy = vi.spyOn(ql, 'update').mockImplementation((async (object: string, doc: Rec, options: Rec) => {
      if (object === 'crm_contact' && doc.phone === a) throw new Error('refused');
      return real(object, doc, options);
    }) as never);
    try {
      await fill();
    } finally {
      spy.mockRestore();
    }
    const keys = [];
    for (const id of [broken, theirs, last]) keys.push((await row('crm_contact', id)).phone_normalized ?? null);
    expect(keys).toEqual([null, b, c]);
    await fill();
    expect((await row('crm_contact', broken)).phone_normalized, 'the next run tries it again').toBe(a);
  });

  it('runs every hour as the system, on everywhere, and ends refused when it read the most one run reads', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === FLOW)!;
    expect([flow.type, flow.status, flow.defaultActive ?? true, flow.runAs]).toEqual(['schedule', 'active', true, 'system']);
    const finds = flow.nodes.filter((n: Rec) => n.type === 'get_record');
    expect(finds.map((n: Rec) => n.config.limit)).toEqual(finds.map(() => PHONE_FILL_LIMIT));
    expect(finds).toHaveLength(4);
    const edge = flow.edges.find((e: Rec) => e.target === 'end_truncated');
    const list = (n: number) => new Array(n).fill({});
    for (const full of finds.map((n: Rec) => n.config.outputVariable)) {
      const read = (n: number) => Object.fromEntries(finds.map((f: Rec) => [f.config.outputVariable, list(f.config.outputVariable === full ? n : 0)]));
      expect([conditionHolds(verify, edge.condition, read(PHONE_FILL_LIMIT)), conditionHolds(verify, edge.condition, read(PHONE_FILL_LIMIT - 1))], full).toEqual([true, false]);
    }
  });
});
