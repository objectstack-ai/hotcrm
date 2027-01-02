// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import composed from './helpers/composed-stack';
import {
  activateContract, hotcrmStack, lowerHooks, predicateUpdate, signUpPerson, systemUpdate, type Person,
} from './helpers/verify-stack';

/**
 * Customer Since on the account (hotcrm#3281), on the booted app, every hook in
 * the form production runs (`lowerHooks`, the sandbox).
 *
 * The day an account first becomes a Customer, by a won deal, an activated
 * contract or a person, in the organization's time zone. It is written once.
 * An account that was a customer before the date was kept stays empty until a
 * sales manager or an administrator fills it in.
 *
 * "Earlier" days are written at the database: the sandbox reads the real clock.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let manager: Person;
let rep: Person;
let sysAdmin: Person;
let repAndManager: Person;
let repAndAdmin: Person;
let k = 0;
const MARCH = '2026-03-05';
/** The sets this app ships in its community artifact, by name. */
const ROLE_SETS: Rec = Object.fromEntries(((composed as Rec).permissions as Rec[]).map((s) => [s.name, s]));

const dayIn = (timeZone: string): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
/** One of these two is never on the UTC day, and they never share a day. */
const ZONES = ['Pacific/Kiritimati', 'Etc/GMT+12'];

const send = async (who: Person | string, method: 'POST' | 'PATCH' | 'PUT' | 'GET', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(path.startsWith('/') ? path : `/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${typeof who === 'string' ? who : who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const setZone = async (timezone: string): Promise<void> => {
  const put = await send(admin, 'PUT', '/api/settings/localization', { timezone });
  expect(put.status, JSON.stringify(put.body)).toBe(200);
};

beforeAll(async () => {
  lowerHooks();
  verify = await hotcrmStack();
  admin = await verify.signIn();
  const person = (slug: string, positions: string[], permissionSets: string[]): Promise<Person> =>
    signUpPerson(verify, `${slug}@customer-since.test`, { name: slug, positions, permissionSets });
  manager = await person('manager', ['crm_sales_manager'], ['sales_manager']);
  rep = await person('rep', ['crm_sales_rep'], ['sales_rep']);
  repAndManager = await person('both', ['crm_sales_rep', 'crm_sales_manager'], ['sales_rep', 'sales_manager']);
  repAndAdmin = await person('adminrep', ['crm_sales_rep'], ['sales_rep', 'system_admin']);
  sysAdmin = await person('sysadmin', [], ['system_admin']);
}, 240_000);
afterEach(() => setZone('UTC'));
afterAll(() => setZone('UTC'));

const row = async (id: string): Promise<Rec> => (await verify.rows('crm_account', { id }))[0]!;
const since = async (id: string): Promise<string | null> => {
  const v = (await row(id)).customer_since;
  return v == null || v === '' ? null : String(v instanceof Date ? v.toISOString() : v).slice(0, 10);
};
const settled = (id: string): Promise<void> =>
  vi.waitFor(async () => expect((await row(id)).type).toBe('customer'), { timeout: 15_000, interval: 50 });

const prospect = async (extra: Rec = {}): Promise<string> => {
  const [a] = await verify.seed('crm_account', [{ name: `Since Co ${++k}`, type: 'prospect', owner_id: rep.id, approval_status: 'approved', ...extra }]);
  return String(a!.id);
};
/** A row as the version before this field left it: the type, and nothing else. */
const fromBefore = async (type: string): Promise<string> => {
  const id = await prospect();
  await raw(id, { type, customer_since: null, customer_since_unknown: null });
  return id;
};
/** A write under the hooks: what the database held before the upgrade. */
const raw = async (id: string, doc: Rec): Promise<void> => {
  const ql = verify.kernel.getService<Rec>('objectql');
  await ql.getDriverForObject('crm_account').update('crm_account', id, doc);
  const stored = await row(id);
  if ('type' in doc) expect(stored.type).toBe(doc.type);
  expect(await since(id)).toBe(doc.customer_since ?? null);
};
const openDeal = async (account: string): Promise<string> => {
  const [d] = await verify.seed('crm_opportunity', [{
    name: `Since Deal ${++k}`, crm_account: account, stage: 'negotiation', amount: 5_000, close_date: '2027-06-30', owner_id: rep.id,
  }]);
  return String(d!.id);
};
/** The rep wins a deal, and the account's promotion has run. */
const win = async (account: string): Promise<void> => {
  const id = await openDeal(account);
  const before = (await verify.rows('crm_task', { related_to_opportunity: id })).length;
  const res = await send(rep, 'PATCH', `data/crm_opportunity/${id}`, { stage: 'closed_won', win_reason: 'better_product' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await vi.waitFor(async () => expect((await verify.rows('crm_task', { related_to_opportunity: id })).length).toBe(before + 1), { timeout: 15_000, interval: 50 });
  await settled(account);
};
const activate = async (account: string): Promise<void> => {
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Ana', last_name: `Since ${++k}`, email: `ana${k}@customer-since.test`, crm_account: account, owner_id: rep.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Since Contract ${k}`, crm_account: account, crm_contact: contact!.id, status: 'pending_signature', contract_form: 'framework',
    contract_type: 'service', contract_value: 10_000, billing_frequency: 'monthly', payment_terms: 'net_30',
    start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12, owner_id: rep.id,
  }]);
  await activateContract(verify, String(contract!.id), rep.id);
  await settled(account);
};
const setType = async (who: Person | string, id: string, type: string): Promise<void> => {
  const res = await send(who, 'PATCH', `data/crm_account/${id}`, { type });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

describe('account_customer_since: filled once, on the day the account first becomes a customer', { timeout: 60_000 }, () => {
  it('a won deal fills it, and a second won deal leaves it (Done when 1)', async () => {
    const id = await prospect();
    await win(id);
    expect(await since(id)).toBe(dayIn('UTC'));
    await raw(id, { customer_since: MARCH });
    await win(id);
    expect(await since(id)).toBe(MARCH);
  });

  it('a contract activated first and a deal won later: the day of the contract (Done when 2)', async () => {
    const id = await prospect();
    await activate(id);
    expect(await since(id)).toBe(dayIn('UTC'));
    await raw(id, { customer_since: MARCH });
    await win(id);
    expect(await since(id)).toBe(MARCH);
  });

  it('a person sets the type: Former Customer and back, and every other type and back, keep the first date (Done when 3)', async () => {
    const id = await prospect();
    await setType(rep, id, 'customer');
    expect(await since(id)).toBe(dayIn('UTC'));
    await raw(id, { customer_since: MARCH });
    for (const type of ['former', 'customer', 'prospect', 'customer', 'former']) await setType(rep, id, type);
    await win(id);
    expect(await since(id)).toBe(MARCH);
  });

  it('an account created as a Customer takes the day it is created, unless a date comes with it', async () => {
    const plain = await send(rep, 'POST', 'data/crm_account', { name: `Since New ${++k}`, type: 'customer' });
    expect(plain.status, JSON.stringify(plain.body)).toBe(201);
    const [made] = await verify.rows('crm_account', { name: `Since New ${k}` });
    expect(await since(String(made!.id))).toBe(dayIn('UTC'));
    expect(await since(await prospect({ type: 'customer', customer_since: MARCH }))).toBe(MARCH);
  });

  it('a prospect, a partner and a former customer take no date', async () => {
    for (const type of ['prospect', 'partner', 'former']) expect(await since(await prospect({ type }))).toBeNull();
  });

  it('a type set to Customer by mistake: set back first, then cleared by a manager, the first real sale dates it', async () => {
    const id = await prospect();
    await setType(rep, id, 'customer');
    await setType(rep, id, 'prospect');
    await raw(id, { customer_since: MARCH });
    expect((await send(manager, 'PATCH', `data/crm_account/${id}`, { customer_since: null })).status).toBe(200);
    expect(await since(id)).toBeNull();
    await win(id);
    expect(await since(id)).toBe(dayIn('UTC'));
  });

  it('two sales at the same moment, and a contract beside them, give one date', async () => {
    const id = await prospect();
    await Promise.all([win(id), win(id), activate(id)]);
    expect(await since(id)).toBe(dayIn('UTC'));
    expect((await row(id)).customer_since_unknown).not.toBe(true);
  });
});

describe('a customer from before the upgrade stays empty', { timeout: 60_000 }, () => {
  it('another sale leaves it empty, and a sales manager fills it in (Done when 4)', async () => {
    const id = await fromBefore('customer');
    await win(id);
    expect(await since(id)).toBeNull();
    await activate(id);
    expect(await since(id)).toBeNull();
    expect((await send(manager, 'PATCH', `data/crm_account/${id}`, { customer_since: MARCH })).status).toBe(200);
    expect(await since(id)).toBe(MARCH);
    for (const type of ['former', 'customer']) await setType(manager, id, type);
    expect(await since(id)).toBe(MARCH);
  });

  it.each([
    ['customer', ['former']],
    ['customer', ['former', 'prospect']],
    ['customer', ['prospect']],
    ['customer', ['partner', 'prospect']],
    ['former', []],
    ['former', ['prospect']],
  ])('a %s, then %j, then a won deal', async (type, path) => {
    const id = await fromBefore(type);
    for (const next of path) await setType(rep, id, next);
    await win(id);
    expect(await since(id)).toBeNull();
  });

  it('a prospect from before the upgrade takes the date of its first sale', async () => {
    const id = await fromBefore('prospect');
    await win(id);
    expect(await since(id)).toBe(dayIn('UTC'));
  });

  it('a date a manager clears is not filled in again with another day', async () => {
    const id = await prospect();
    await win(id);
    expect((await send(manager, 'PATCH', `data/crm_account/${id}`, { customer_since: null })).status).toBe(200);
    for (const type of ['former', 'customer']) await setType(rep, id, type);
    expect(await since(id)).toBeNull();
  });
});

describe('the day is the organization\'s', { timeout: 60_000 }, () => {
  it.each(ZONES)('in %s, by a person, a won deal and a contract', async (zone) => {
    await setZone(zone);
    const typed = await prospect();
    await setType(rep, typed, 'customer');
    expect(await since(typed)).toBe(dayIn(zone));
    const won = await prospect();
    await win(won);
    expect(await since(won)).toBe(dayIn(zone));
    const signed = await prospect();
    await activate(signed);
    expect(await since(signed)).toBe(dayIn(zone));
  });
});

describe('who may type it', { timeout: 60_000 }, () => {
  it('a rep reads it and cannot change, clear or create it (Done when 5)', async () => {
    const id = await prospect({ type: 'customer', customer_since: MARCH });
    const read = await send(rep, 'GET', `data/crm_account/${id}`);
    expect(String((read.body.record ?? read.body).customer_since).slice(0, 10)).toBe(MARCH);
    for (const value of ['2020-01-01', null]) {
      const res = await send(rep, 'PATCH', `data/crm_account/${id}`, { customer_since: value });
      expect(res.status, JSON.stringify(res.body)).toBe(403);
    }
    const mixed = await send(rep, 'PATCH', `data/crm_account/${id}`, { type: 'former', customer_since: '2020-01-01' });
    expect(mixed.status).toBe(403);
    expect((await send(rep, 'POST', 'data/crm_account', { name: `Since Typed ${++k}`, customer_since: '2020-01-01' })).status).toBe(403);
    expect(await since(id)).toBe(MARCH);
  });

  // Every member holds the default set, which edits their own accounts, beside
  // the set of their role: the role set has to carry the read-only row.
  it.each(['sales_leadership', 'marketing_user', 'service_agent', 'service_director', 'finance_controller', 'ar_accountant'])(
    '%s reads it and cannot change or create it, on an account of their own', async (set) => {
      const who = await signUpPerson(verify, `${set}@customer-since.test`, { name: set, permissionSets: [set] });
      const id = await prospect({ owner_id: who.id, type: 'customer', customer_since: MARCH });
      const read = await send(who, 'GET', `data/crm_account/${id}`);
      expect(String((read.body.record ?? read.body).customer_since).slice(0, 10)).toBe(MARCH);
      expect((await send(who, 'PATCH', `data/crm_account/${id}`, { phone: '+1-212-555-0199' })).status).toBe(200);
      expect((await send(who, 'PATCH', `data/crm_account/${id}`, { customer_since: '2020-01-01' })).status).toBe(403);
      expect((await send(who, 'POST', 'data/crm_account', { name: `Since Role ${++k}`, customer_since: '2020-01-01' })).status).toBe(403);
      expect(await since(id)).toBe(MARCH);
    },
  );

  it('a member with no role, holding the default set alone, can on an account of their own', async () => {
    const member = await signUpPerson(verify, 'member@customer-since.test', { name: 'member', permissionSets: [] });
    const own = await prospect({ owner_id: member.id, type: 'customer' });
    expect((await send(member, 'PATCH', `data/crm_account/${own}`, { customer_since: MARCH })).status).toBe(200);
    expect(await since(own)).toBe(MARCH);
    const other = await prospect({ type: 'customer', customer_since: MARCH });
    expect((await send(member, 'PATCH', `data/crm_account/${other}`, { customer_since: '2020-01-01' })).status).toBeGreaterThanOrEqual(400);
    expect(await since(other)).toBe(MARCH);
  });

  it('every shipped set that names an account says whether it edits the date; only the default set leaves it open', () => {
    const sets = verify.metadata.items<Rec>('permission').filter((s) => s.objects?.crm_account?.allowRead);
    const says = (answer: unknown): string[] => sets.filter((s) => s.fields?.['crm_account.customer_since']?.editable === answer).map((s) => String(s.name)).filter((n) => n in ROLE_SETS).sort();
    expect(says(true)).toEqual(['sales_manager', 'system_admin']);
    expect(says(undefined)).toEqual(['crm_user']);
  });

  it('a sales manager and an administrator can, also when they are a rep too', async () => {
    for (const who of [manager, repAndManager, sysAdmin, repAndAdmin, admin]) {
      const id = await prospect({ type: 'customer' });
      const res = await send(who, 'PATCH', `data/crm_account/${id}`, { customer_since: MARCH });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(await since(id)).toBe(MARCH);
    }
  });

  it('in bulk, a rep is refused and a manager is not', async () => {
    const ids = [await prospect({ type: 'customer' }), await prospect({ type: 'customer' })];
    const where = { id: { $in: ids } };
    await expect(predicateUpdate(verify, 'crm_account', { customer_since: MARCH }, where, rep.token)).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    for (const path of ['updateMany', 'batch']) {
      const res = await send(rep, 'POST', `data/crm_account/${path}`, {
        operation: 'update', records: ids.map((id) => ({ id, data: { customer_since: MARCH } })),
      });
      expect(res.status, `${path}: ${JSON.stringify(res.body)}`).toBeGreaterThanOrEqual(400);
    }
    for (const id of ids) expect(await since(id)).not.toBe(MARCH);
    await predicateUpdate(verify, 'crm_account', { customer_since: MARCH }, where, manager.token);
    for (const id of ids) expect(await since(id)).toBe(MARCH);
  });
});

describe('a bulk change of the type', { timeout: 60_000 }, () => {
  it('decides per account: each by its own earlier type', async () => {
    const fresh = await prospect();
    const before = await fromBefore('former');
    const dated = await prospect({ type: 'former', customer_since: MARCH });
    await predicateUpdate(verify, 'crm_account', { type: 'customer' }, { id: { $in: [fresh, before, dated] } }, manager.token);
    expect(await since(fresh)).toBe(dayIn('UTC'));
    expect(await since(before)).toBeNull();
    expect(await since(dated)).toBe(MARCH);
  });

  it('remembers an old customer that leaves in bulk', async () => {
    const id = await fromBefore('customer');
    await predicateUpdate(verify, 'crm_account', { type: 'prospect' }, { id: { $in: [id] } }, manager.token);
    await win(id);
    expect(await since(id)).toBeNull();
  });
});

describe('import', { timeout: 60_000 }, () => {
  const load = async (who: Person | string, object: string, doc: Rec): Promise<Rec> => {
    const res = await send(who, 'POST', `data/${object}/import`, doc);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body;
  };
  const accountFile = (who: Person | string, line: string): Promise<Rec> =>
    load(who, 'crm_account', { mappingName: 'crm_account_import', format: 'csv', csv: `Account Name,Account Type,Customer Since\n${line}\n` });
  const named = async (name: string): Promise<Rec | undefined> => (await verify.rows('crm_account', { name }))[0];

  it('a manager\'s file sets it; a blank cell on a new Customer takes the day of the import', async () => {
    expect((await accountFile(manager, `Since File ${++k},Customer,${MARCH}`)).created).toBe(1);
    expect(await since(String((await named(`Since File ${k}`))!.id))).toBe(MARCH);
    expect((await accountFile(manager, `Since File ${++k},Client,`)).created).toBe(1);
    expect(await since(String((await named(`Since File ${k}`))!.id))).toBe(dayIn('UTC'));
  });

  it('a blank cell leaves an old customer empty and a filled date as it is', async () => {
    const old = await fromBefore('customer');
    const dated = await prospect({ type: 'customer', customer_since: MARCH });
    for (const id of [old, dated]) await accountFile(manager, `${(await row(id)).name},Customer,`);
    expect(await since(old)).toBeNull();
    expect(await since(dated)).toBe(MARCH);
  });

  it('a rep\'s row with a date is refused, one with a blank cell is not', async () => {
    const refused = await accountFile(rep, `Since File ${++k},Customer,${MARCH}`);
    expect(refused.created).toBe(0);
    expect(await named(`Since File ${k}`)).toBeUndefined();
    expect((await accountFile(rep, `Since File ${++k},Customer,`)).created).toBe(1);
  });

  it('a deal an import moves to Closed Won fills it, as the button does', async () => {
    const id = await prospect();
    const deal = await openDeal(id);
    const [stored] = await verify.rows('crm_opportunity', { id: deal });
    const out = await load(admin, 'crm_opportunity', {
      format: 'json', writeMode: 'update', matchFields: ['name'], rows: [{ name: stored!.name, stage: 'closed_won', win_reason: 'better_product' }],
    });
    expect(out.updated, JSON.stringify(out)).toBe(1);
    await settled(id);
    expect(await since(id)).toBe(dayIn('UTC'));
  });

  it('a deal an import creates already won changes neither the type nor the date', async () => {
    const id = await prospect();
    const out = await load(admin, 'crm_opportunity', {
      format: 'json', rows: [{ name: `Since Old Deal ${++k}`, crm_account: id, stage: 'closed_won', win_reason: 'better_product', amount: 5_000, close_date: MARCH }],
    });
    expect(out.created, JSON.stringify(out)).toBe(1);
    await new Promise((r) => setTimeout(r, 500));
    expect((await row(id)).type).toBe('prospect');
    expect(await since(id)).toBeNull();
  });
});

describe('the report (Done when 6)', { timeout: 60_000 }, () => {
  it('counts accounts by the month of Customer Since', async () => {
    const ids: string[] = [];
    for (const day of ['2019-03-05', '2019-03-31', '2019-09-01']) ids.push(await prospect({ type: 'customer', customer_since: day }));
    const analytics = verify.kernel.getService<Rec>('analytics');
    const res = await analytics.queryDataset(
      verify.metadata.items<Rec>('dataset').find((d: Rec) => d.name === 'account_metrics'),
      { dimensions: ['customer_since'], measures: ['account_count'], runtimeFilter: { id: { $in: ids } } },
      { isSystem: true },
    );
    const rows = (res.rows ?? []) as Rec[];
    const count = (month: string): number => Number(rows.find((r) => String(r.customer_since).startsWith(month))?.account_count ?? 0);
    expect([count('2019-03'), count('2019-09')]).toEqual([2, 1]);
  });
});
