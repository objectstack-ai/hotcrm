// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ExpressionEngine } from '@objectstack/formula';
import contractHooks from '../src/sales/objects/contract.hook';
import { Contract } from '../src/sales/objects/contract.object';
import { packFor } from './helpers/composed-stack';
import { hotcrmStack, signUpPerson, committedFile, systemUpdate, today, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The terms lock on activation (hotcrm#3220, the maintainer's rule of
 * 2026-12-31): a contract takes effect when it is activated, and what binds
 * either party changes only through a change order. Internal fields stay
 * editable.
 *
 *  1. The Edit form: each locked field is read-only on an Activated contract,
 *     the editable ones are not, and a Draft or In Approval contract is
 *     unaffected.
 *  2. The server: a person's direct change of a locked field is refused by
 *     name (`contract_form_and_change`), in each locale, and the field keeps
 *     its value; a Description edit on an Activated contract with its signed
 *     copy saves.
 *  3. The system paths are untouched: the upload that activates the contract
 *     keeps a Signed Date and Signed By typed on the same save, and an
 *     applied change order still re-counts the term's months.
 *  4. An Expired contract keeps the same locks, on the form and on the
 *     server, and the expiry sweep's write still lands; a Terminated one is
 *     not locked, because a Draft can be terminated too (an interim choice
 *     of the coordinator's, pending the maintainer's approval).
 */

const fields = Contract.fields as Record<string, Rec>;

/** Read-only by the console for `record`: a field's `readonlyWhen` or its `uiReadonlyWhen`. */
const formLocks = (name: string, record: Rec): boolean =>
  (['readonlyWhen', 'uiReadonlyWhen'] as const).some((key) => {
    const rule = fields[name]![key];
    if (rule === undefined) return false;
    const res = ExpressionEngine.evaluate<boolean>(rule as never, { record } as never) as Rec;
    expect(res.ok, `${name}.${key} on ${JSON.stringify(record)}: ${JSON.stringify(res)}`).toBe(true);
    return res.value === true;
  });

// The card's table, field by field.
const LOCKED_BEFORE = ['contract_value', 'end_date', 'payment_terms'];
const LOCKED_NOW = [
  'crm_account', 'contract_term_months', 'start_date', 'signed_copy',
  'contract_type', 'billing_frequency', 'special_terms', 'signed_date', 'signed_by',
];
const EDITABLE = [
  'name', 'description', 'document_url', 'crm_contact', 'crm_opportunity', 'billing_address',
  'auto_renewal', 'renewal_notice_days',
];

describe('the Edit form of an Activated contract (hotcrm#3220)', () => {
  it.each([...LOCKED_BEFORE, ...LOCKED_NOW])('%s is read-only on an Activated contract', (name) => {
    expect(formLocks(name, { status: 'activated' })).toBe(true);
  });

  it.each(EDITABLE)('%s stays editable on an Activated contract', (name) => {
    expect(fields[name], name).toBeTruthy();
    expect(formLocks(name, { status: 'activated', contract_form: 'framework' })).toBe(false);
  });

  it.each([...LOCKED_BEFORE, ...LOCKED_NOW])('%s is read-only on an Expired contract', (name) => {
    expect(formLocks(name, { status: 'expired' })).toBe(true);
  });

  it.each(EDITABLE)('%s stays editable on an Expired contract', (name) => {
    expect(formLocks(name, { status: 'expired', contract_form: 'framework' })).toBe(false);
  });

  it.each(['draft', 'in_approval', 'terminated'])('a %s contract is unaffected: none of these is locked by its status', (status) => {
    for (const name of [...LOCKED_BEFORE, ...LOCKED_NOW]) {
      expect(formLocks(name, { status, contract_form: 'framework' }), name).toBe(false);
    }
  });

  // The upload of the signed copy is the save that activates the contract, so
  // the signing fields are open while it waits for signature: their lock is
  // the console's, judged on the stored status (see `signed_copy`).
  it('keeps the signed copy, the signing facts and the account open on a Pending Signature form', () => {
    for (const name of ['signed_copy', 'signed_date', 'signed_by']) {
      expect(fields[name]!.readonlyWhen, name).toBeUndefined();
    }
    for (const name of ['signed_copy', 'signed_date', 'signed_by', 'crm_account']) {
      expect(formLocks(name, { status: 'pending_signature' }), name).toBe(false);
    }
  });

  // Nothing writes the account on the activating save, so it takes the
  // server's tier like the terms (hotcrm#3220).
  it('locks the account by `readonlyWhen`, the server tier', () => {
    expect(fields.crm_account!.uiReadonlyWhen).toBeUndefined();
    expect(fields.crm_account!.readonlyWhen).toBeDefined();
  });
});

// ───────────────────────────────────────────────────────── runtime ──

let verify: VerifyStack;
let manager: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@contract-activated-locks.test', {
    name: 'Lock Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);

const as = (who: Person) => ({ as: who.token });
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
const refusal = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);

const parties = async (): Promise<{ account: string; contact: string }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Lock Co ${++k}`, type: 'prospect', owner_id: manager.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Lia', last_name: `Lock ${k}`, email: `lia${k}@contract-activated-locks.test`, crm_account: account!.id, owner_id: manager.id,
  }]);
  return { account: String(account!.id), contact: String(contact!.id) };
};

/** A framework contract in `status`, written as the system. */
const contractIn = async (status: string, doc: Rec = {}): Promise<Rec> => {
  const { account, contact } = await parties();
  return (await verify.seed('crm_contract', [{
    name: `Lock Contract ${k}`, crm_account: account, crm_contact: contact, contract_form: 'framework',
    contract_type: 'subscription', contract_value: 12_000, billing_frequency: 'monthly', payment_terms: 'net_30',
    start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, owner_id: manager.id,
    signed_date: '2026-01-01', signed_by: 'Ada Customer', special_terms: 'None.', status, ...doc,
  }]))[0]!;
};
const activated = async (): Promise<Rec> => contractIn('activated', { signed_copy: await committedFile(verify, manager.id) });

/** A new value for each locked field, other than the fixture's. */
const changed = async (): Promise<Record<string, unknown>> => ({
  crm_account: (await parties()).account,
  contract_term_months: 24,
  start_date: '2025-01-01', // with 24 months, the same End Date
  billing_frequency: 'quarterly',
  contract_type: 'license',
  special_terms: 'Discount on renewal.',
  signed_date: '2026-01-15',
  signed_by: 'Someone Else',
  signed_copy: await committedFile(verify, manager.id),
});

// A change that keeps the stored value's first ten characters (and more): the
// stored Signed By is 'Ada Customer', the stored Special Terms `LONG_TERMS`.
const LONG_TERMS = 'Ten per cent off on renewal.';
const SAME_PREFIX: Array<[string, string]> = [
  ['signed_by', 'Ada Customer Jr.'],
  ['special_terms', 'Ten per cent off on renewal, twice.'],
];

const lockSentence = (field: string, locale?: string): string => {
  const hook = (contractHooks as Rec[]).find((h) => h.name === 'contract_form_and_change')!;
  const reasons = locale
    ? (packFor(locale) as Rec).hooks.contract_form_and_change.refusals.RECORD_LOCKED.reasons
    : hook.refusals.RECORD_LOCKED.reasons;
  return String(reasons[field]?.message);
};

describe('saving an Activated contract (hotcrm#3220)', () => {
  it('saves a Description edit on a contract with its signed copy, through the engine and over REST', async () => {
    const c = await activated();
    await verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Kick-off held.' }, as(manager));
    expect((await stored(c.id)).description).toBe('Kick-off held.');

    const res = await verify.apiAs(manager.token, 'PATCH', `/data/crm_contract/${c.id}`, { description: 'Second review.' });
    expect(res.status, await res.clone().text()).toBe(200);
    const row = await stored(c.id);
    expect(row.description).toBe('Second review.');
    expect(row.status).toBe('activated');
    expect(row.signed_copy, 'the signed copy is still on the contract').toBeTruthy();
  });

  it('saves the fields that stay editable, sent beside the locked ones unchanged', async () => {
    const c = await activated();
    const row = await stored(c.id);
    // What a whole-record form sends back: every locked field as stored, the
    // signed copy by its id.
    const fileId = typeof row.signed_copy === 'object' ? row.signed_copy.id : row.signed_copy;
    await verify.hooks.run('crm_contract', 'update', {
      id: c.id, name: 'Renamed', description: 'Internal note.', auto_renewal: true, renewal_notice_days: 45,
      crm_account: row.crm_account, contract_term_months: row.contract_term_months, start_date: row.start_date,
      billing_frequency: row.billing_frequency, contract_type: row.contract_type, special_terms: row.special_terms,
      signed_date: row.signed_date, signed_by: row.signed_by, signed_copy: fileId,
    }, as(manager));
    expect(await stored(c.id)).toMatchObject({ name: 'Renamed', description: 'Internal note.', auto_renewal: true, renewal_notice_days: 45 });
  });

  it.each(LOCKED_NOW)('refuses a person who changes %s, by name, and keeps the value', async (field) => {
    const c = await activated();
    const before = await stored(c.id);
    const value = (await changed())[field];
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, [field]: value }, as(manager)));
    expect(err, `the change of ${field} was accepted`).toBeTruthy();
    expect(err!.code).toBe('RECORD_LOCKED');
    expect(err!.status ?? err!.statusCode).toBe(409);
    expect(String(err!.message)).toContain(lockSentence(field));
    expect(JSON.stringify((await stored(c.id))[field])).toBe(JSON.stringify(before[field]));
  });

  // Only a date is compared by its day: a text that keeps its first ten
  // characters is still a change (hotcrm#3220 review).
  it.each(SAME_PREFIX)('refuses a change of %s that keeps its first characters', async (field, value) => {
    const c = await contractIn('activated', { signed_copy: await committedFile(verify, manager.id), special_terms: LONG_TERMS });
    const before = await stored(c.id);
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, [field]: value }, as(manager)));
    expect(err, `the change of ${field} was accepted`).toBeTruthy();
    expect(err!.code).toBe('RECORD_LOCKED');
    expect(err!.status ?? err!.statusCode).toBe(409);
    expect((await stored(c.id))[field]).toBe(before[field]);
  });

  // The read shape `{ id, name, size, mimeType, url }` sent back unchanged is
  // the same file: the lock compares the file by its id and lets it by, and
  // the hook drops the unchanged key (the test below). Without that drop the
  // engine's file validation refuses the object shape on its own (the
  // platform half of the Signed Copy save error, hotcrm#3220): what this pins
  // is that a refusal, if any, is not the lock.
  //
  // ⛔ Deliberately loose: this and its Expired twin assert only "not
  // RECORD_LOCKED". Tighten both to a 200 (a save that lands) once the
  // platform accepts its own read shape for a file field.
  it('does not take the signed copy in its read shape, unchanged, for a change', async () => {
    const c = await activated();
    const row = await stored(c.id);
    const fileId = typeof row.signed_copy === 'object' ? row.signed_copy.id : row.signed_copy;
    const shape = { id: fileId, name: 'signed.pdf', size: 1234, mimeType: 'application/pdf', url: `/api/v1/files/${fileId}` };
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Echoed.', signed_copy: shape }, as(manager)));
    expect(err?.code, String(err?.message)).not.toBe('RECORD_LOCKED');
    expect(String(err?.message ?? '')).not.toContain(lockSentence('signed_copy'));
  });

  // The lock compares a file or an account by its id only, so an object that
  // keeps the stored id and changes the rest passes it. The hook then drops
  // the unchanged key, so nothing but the stored value can be written
  // (hotcrm#3220 review).
  it.each(['signed_copy', 'crm_account'])('writes nothing but the stored %s when it comes back with its id and another name', async (field) => {
    const c = await activated();
    const before = await stored(c.id);
    const id = typeof before[field] === 'object' ? before[field].id : before[field];
    const input: Rec = { id: c.id, description: 'Renamed object.', [field]: { id, name: 'Not the signed one', url: '/elsewhere' } };
    // The account as an object is refused to whoever holds no Modify All on
    // accounts, before the hook: the platform looks the object up as the
    // contract's master and finds none. Since hotcrm#3069 that is the sales
    // manager too, so an administrator shows what the hook does.
    if (field === 'crm_account') {
      expect((await refusal(verify.hooks.run('crm_contract', 'update', { ...input }, as(manager))))?.code).toBe('PERMISSION_DENIED');
    }
    const who = field === 'crm_account' ? { as: await verify.signIn() } : as(manager);
    await verify.hooks.run('crm_contract', 'update', input, who);
    const row = await stored(c.id);
    expect(row.description).toBe('Renamed object.');
    expect(JSON.stringify(row[field])).toBe(JSON.stringify(before[field]));
  });

  it('refuses a person who clears the signed copy, by the same lock', async () => {
    const c = await activated();
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: null }, as(manager)));
    expect(err?.code).toBe('RECORD_LOCKED');
    expect((await stored(c.id)).signed_copy).toBeTruthy();
  });

  it.each(['en', 'zh-CN', 'ja-JP', 'es-ES'])('answers 409 over REST in %s, with the way to change it', async (locale) => {
    const c = await activated();
    const res = await verify.raw(`/api/v1/data/crm_contract/${c.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${manager.token}`, 'accept-language': locale },
      body: JSON.stringify({ contract_type: 'license' }),
    });
    const body = await res.json() as Rec;
    expect(res.status).toBe(409);
    expect(body.code).toBe('RECORD_LOCKED');
    expect(String(body.error)).toBe(lockSentence('contract_type', locale === 'en' ? undefined : locale));
    expect((await stored(c.id)).contract_type).toBe('subscription');
  });
});

describe('what the lock leaves alone (hotcrm#3220)', () => {
  it('a Draft contract still takes each of these fields', async () => {
    const c = await contractIn('draft');
    const values = await changed();
    delete values.signed_copy; // filed on its own below
    await verify.hooks.run('crm_contract', 'update', { id: c.id, ...values }, as(manager));
    const row = await stored(c.id);
    for (const [field, value] of Object.entries(values)) expect(row[field], field).toBe(value);
  });

  it('the upload that activates the contract keeps the Signed Date and Signed By typed on the same save', async () => {
    const c = await contractIn('pending_signature', { signed_date: null, signed_by: null });
    await verify.hooks.run('crm_contract', 'update', {
      id: c.id, signed_copy: await committedFile(verify, manager.id), signed_date: '2026-02-02', signed_by: 'Bea Buyer',
    }, as(manager));
    const row = await stored(c.id);
    expect(row.status).toBe('activated');
    expect(row.signed_date).toBe('2026-02-02');
    expect(row.signed_by).toBe('Bea Buyer');
    expect(row.signed_copy).toBeTruthy();
  });

  // The account's lock is `readonlyWhen`, judged on the record after the
  // write too: the activating save that sends it back unchanged still lands.
  it('the upload that activates the contract lands with the account sent back unchanged', async () => {
    const c = await contractIn('pending_signature', { signed_date: null });
    await verify.hooks.run('crm_contract', 'update', {
      id: c.id, signed_copy: await committedFile(verify, manager.id), crm_account: c.crm_account,
    }, as(manager));
    const row = await stored(c.id);
    expect(row.status).toBe('activated');
    expect(row.crm_account).toBe(c.crm_account);
    expect(row.signed_copy).toBeTruthy();
  });

  it('the upload alone still stamps today as the Signed Date', async () => {
    const c = await contractIn('pending_signature', { signed_date: null });
    await verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: await committedFile(verify, manager.id) }, as(manager));
    expect(await stored(c.id)).toMatchObject({ status: 'activated', signed_date: today() });
  });

  it('an applied change order still moves the end date and re-counts the term', async () => {
    const c = await activated();
    await systemUpdate(verify, 'crm_contract', {
      id: c.id, change_reason: 'Extended', change_amendment: await committedFile(verify, manager.id), change_new_end_date: '2027-07-01',
    });
    const row = await stored(c.id);
    expect(row.end_date).toBe('2027-07-01');
    expect(Number(row.contract_term_months)).toBe(18);
  });
});

// ───────────────────────────────────────────── Expired and Terminated ──

describe('an Expired contract keeps the locks; a Terminated one does not (hotcrm#3220)', () => {
  const expired = async (): Promise<Rec> =>
    contractIn('expired', { signed_copy: await committedFile(verify, manager.id) });
  const EXPIRED_SENTENCE = (): string => lockSentence('expired');

  /** A new value for each of the three fields Change carries, other than the fixture's. */
  const changedBefore: Record<string, unknown> = { contract_value: 15_000, end_date: '2027-03-01', payment_terms: 'net_60' };

  it.each([...LOCKED_BEFORE, ...LOCKED_NOW])('refuses a person who changes %s on an Expired contract, and keeps the value', async (field) => {
    const c = await expired();
    const before = await stored(c.id);
    const value = field in changedBefore ? changedBefore[field] : (await changed())[field];
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, [field]: value }, as(manager)));
    expect(err, `the change of ${field} was accepted`).toBeTruthy();
    expect(err!.code).toBe('RECORD_LOCKED');
    expect(err!.status ?? err!.statusCode).toBe(409);
    expect(String(err!.message)).toContain(EXPIRED_SENTENCE());
    expect(JSON.stringify((await stored(c.id))[field])).toBe(JSON.stringify(before[field]));
  });

  it.each(SAME_PREFIX)('refuses a change of %s on an Expired contract that keeps its first characters', async (field, value) => {
    const c = await contractIn('expired', { signed_copy: await committedFile(verify, manager.id), special_terms: LONG_TERMS });
    const before = await stored(c.id);
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, [field]: value }, as(manager)));
    expect(err, `the change of ${field} was accepted`).toBeTruthy();
    expect(err!.code).toBe('RECORD_LOCKED');
    expect(err!.status ?? err!.statusCode).toBe(409);
    expect((await stored(c.id))[field]).toBe(before[field]);
  });

  // Loose on purpose, like its Activated twin: tighten to a 200 once the
  // platform accepts its own read shape for a file field.
  it('does not take the signed copy of an Expired contract in its read shape, unchanged, for a change', async () => {
    const c = await expired();
    const row = await stored(c.id);
    const fileId = typeof row.signed_copy === 'object' ? row.signed_copy.id : row.signed_copy;
    const shape = { id: fileId, name: 'signed.pdf', size: 1234, mimeType: 'application/pdf', url: `/api/v1/files/${fileId}` };
    const err = await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Echoed.', signed_copy: shape }, as(manager)));
    expect(err?.code, String(err?.message)).not.toBe('RECORD_LOCKED');
    expect(String(err?.message ?? '')).not.toContain(EXPIRED_SENTENCE());
  });

  it.each(['en', 'zh-CN'])('answers 409 over REST in %s on an Expired contract', async (locale) => {
    const c = await expired();
    const res = await verify.raw(`/api/v1/data/crm_contract/${c.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${manager.token}`, 'accept-language': locale },
      body: JSON.stringify({ start_date: '2025-06-01' }),
    });
    const body = await res.json() as Rec;
    expect(res.status).toBe(409);
    expect(body.code).toBe('RECORD_LOCKED');
    expect(String(body.error)).toBe(lockSentence('expired', locale === 'en' ? undefined : locale));
    expect((await stored(c.id)).start_date).toBe('2026-01-01');
  });

  it('writes nothing but the stored signed copy of an Expired contract when it comes back with its id and another name', async () => {
    const c = await expired();
    const before = await stored(c.id);
    const id = typeof before.signed_copy === 'object' ? before.signed_copy.id : before.signed_copy;
    await verify.hooks.run('crm_contract', 'update', {
      id: c.id, description: 'Renamed object.', signed_copy: { id, name: 'Not the signed one', url: '/elsewhere' },
    }, as(manager));
    const row = await stored(c.id);
    expect(row.description).toBe('Renamed object.');
    expect(JSON.stringify(row.signed_copy)).toBe(JSON.stringify(before.signed_copy));
  });

  it('saves a Description edit on an Expired contract', async () => {
    const c = await expired();
    await verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Closed out.' }, as(manager));
    expect(await stored(c.id)).toMatchObject({ description: 'Closed out.', status: 'expired', contract_type: 'subscription' });
  });

  it('the expiry sweep still moves an Activated contract to Expired, its terms as signed', async () => {
    const c = await activated();
    const before = await stored(c.id);
    await systemUpdate(verify, 'crm_contract', { id: c.id, status: 'expired' });
    const row = await stored(c.id);
    expect(row.status).toBe('expired');
    for (const field of [...LOCKED_BEFORE, ...LOCKED_NOW]) {
      expect(JSON.stringify(row[field]), field).toBe(JSON.stringify(before[field]));
    }
  });

  it('a Terminated contract still takes each of these fields from a person', async () => {
    const c = await contractIn('terminated');
    const values: Record<string, unknown> = { ...(await changed()), ...changedBefore };
    delete values.signed_copy; // filed on its own below
    // The term's dates and months move together (`contract_validation`).
    values.start_date = '2025-03-01';
    values.contract_term_months = 24;
    await verify.hooks.run('crm_contract', 'update', { id: c.id, ...values }, as(manager));
    const row = await stored(c.id);
    for (const [field, value] of Object.entries(values)) {
      if (field === 'contract_value') expect(Number(row[field]), field).toBe(value);
      else expect(row[field], field).toBe(value);
    }

    const file = await committedFile(verify, manager.id);
    await verify.hooks.run('crm_contract', 'update', { id: c.id, signed_copy: file }, as(manager));
    expect((await stored(c.id)).signed_copy).toBeTruthy();
  });
});
