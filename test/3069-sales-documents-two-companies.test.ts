// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootStackOnce, type VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { bootOptions, committedFile, seedClaimSettled, signUpPerson, type Person } from './helpers/verify-stack';
import { DOCUMENTS, salesDocuments, typed, type DocumentSet, type Rec } from './helpers/sales-documents';

/**
 * Two companies share a customer and keep their quotes, orders and contracts
 * to themselves (hotcrm#3069 part C):
 *
 *   Group (division, top)
 *   ├─ East (company)   owns the customer
 *   ├─ South (company)  is given it to read, and sells to it
 *   └─ Head Office (department, of no company)
 *
 * `companies: 'any-number'` is the platform's own stand-in for the Enterprise
 * licence a second company needs. One company:
 * `3069-sales-documents-one-company.test.ts`.
 */

const EAST = 'co_east';
const SOUTH = 'co_south';
const TOP = 'co_group';
const OFFICE = 'co_office';

let verify: VerifyStack;
let organization_id: string;
let admin: string;
let eastRep: Person;
let southRep: Person;
let customer: string;
let east: DocumentSet;
let south: DocumentSet;
const { one, row, send, account, contact, document, documents, force, letters, reach, share, owners } = salesDocuments(() => verify);

const people = new Map<string, Person>();
/** Somebody who holds `position` in `unit`, and belongs there. */
const holds = async (position: string, unit: string, name = position): Promise<Person> => {
  const key = `${name} ${unit}`;
  const known = people.get(key);
  if (known) return known;
  const who = await signUpPerson(verify, `${name}-${unit}@shared-customer.test`, { name: key });
  await verify.seed('sys_user_position', [{ user_id: who.id, position, organization_id, business_unit_id: unit }]);
  await verify.seed('sys_business_unit_member', [{ user_id: who.id, business_unit_id: unit, is_primary: true }]);
  people.set(key, who);
  return who;
};
const shareForReading = async (id: string, to: Person): Promise<void> => {
  expect((await share('crm_account', id, admin, to, 'read')).status).toBe(201);
  await vi.waitFor(async () => expect(await letters(to, 'crm_account', id, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
};

beforeAll(async () => {
  verify = await bootStackOnce(artifact, bootOptions({ companies: 'any-number' }));
  await seedClaimSettled(verify);
  admin = await verify.signIn();
  organization_id = String((await verify.contextFor(admin)).tenantId);
  for (const [id, name, kind, parent] of [[TOP, 'Group', 'division', ''], [EAST, 'East', 'company', TOP], [SOUTH, 'South', 'company', TOP], [OFFICE, 'Head Office', 'department', TOP]]) {
    await verify.seed('sys_business_unit', [{ id, name, kind, active: true, organization_id, ...(parent ? { parent_business_unit_id: parent } : {}) }]);
  }
  eastRep = await holds('crm_sales_rep', EAST);
  southRep = await holds('crm_sales_rep', SOUTH);
  customer = await account(eastRep);
  east = await documents(customer, eastRep);
  south = await documents(customer, southRep);
  await shareForReading(customer, southRep);
}, 240_000);

it('each document has the company of its owner, on one customer', async () => {
  for (const [set, company] of [[east, EAST], [south, SOUTH]] as const) {
    for (const object of DOCUMENTS) {
      const stored = await row(object, set[object]);
      expect([stored?.crm_account, stored?.owning_company_id], `${object} of ${company}`).toEqual([customer, company]);
    }
  }
});

describe('a sales rep of South on the customer East shares for reading', () => {
  it('reads it and its contacts, and does not change it', async () => {
    expect(await letters(southRep, 'crm_account', customer, 'RETD', { description: 'x' })).toBe('R---');
  });

  it('quotes, orders and contracts there, and the documents are South\'s', async () => {
    const at = await contact(customer);
    for (const object of DOCUMENTS) {
      const made = await send(southRep, 'POST', `/data/${object}`, typed(object, customer, at));
      expect(made.status, `${object}: ${JSON.stringify(made.body)}`).toBe(201);
      const stored = await row(object, String(made.body.id ?? made.body.record?.id ?? made.body.data?.id));
      expect([stored?.owner_id, stored?.owning_company_id], object).toEqual([southRep.id, SOUTH]);
    }
  }, 60_000);

  it('makes it a customer by activating their contract there', async () => {
    const shared = await account(eastRep);
    await shareForReading(shared, southRep);
    const contract = await document('crm_contract', shared, southRep, { payment_terms: 'net_30', billing_frequency: 'monthly' });
    await force('crm_contract', contract, { status: 'pending_signature' });
    const signed = await send(southRep, 'PATCH', `/data/crm_contract/${contract}`, { signed_copy: await committedFile(verify, southRep.id) });
    expect([signed.status, (await row('crm_contract', contract))?.status], JSON.stringify(signed.body)).toEqual([200, 'activated']);
    await vi.waitFor(async () => expect((await row('crm_account', shared))?.type).toBe('customer'), { timeout: 10_000, interval: 100 });
    expect(await letters(southRep, 'crm_account', shared, 'RE', { description: 'x' }), 'the person still only reads it').toBe('R-');
  }, 60_000);

  it('reaches no document of East, and East\'s rep none of South', async () => {
    expect([await reach(southRep, east), await reach(southRep, south, 'RE')]).toEqual([['----', '----', '----'], ['RE', 'RE', 'RE']]);
    expect([await reach(eastRep, south), await reach(eastRep, east, 'RE')]).toEqual([['----', '----', '----'], ['RE', 'RE', 'RE']]);
  });

  it('accepts no second quote on a deal East already won, and is told nothing of East\'s', async () => {
    const deal = await one('crm_opportunity', { name: 'Shared deal', crm_account: customer, stage: 'closed_won', win_reason: 'better_price', amount: 500, close_date: '2030-01-01', owner_id: eastRep.id });
    expect((await share('crm_opportunity', deal, eastRep, southRep, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(southRep, 'crm_opportunity', deal, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    const first = await document('crm_quote', customer, eastRep, { name: 'Secret of East', crm_opportunity: deal });
    await force('crm_quote', first, { status: 'accepted' });
    const second = await document('crm_quote', customer, southRep, { crm_opportunity: deal, subtotal: 100, signed_copy: await committedFile(verify, southRep.id) });
    await force('crm_quote', second, { status: 'presented', discount_approval_status: 'approved', approved_subtotal: 100, approved_discount: 50 });
    const answer = await send(southRep, 'PATCH', `/data/crm_quote/${second}`, { status: 'accepted' });
    expect([answer.status, answer.body.code], JSON.stringify(answer.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(answer.body.error).toContain('another quote of the same opportunity is already Accepted');
    for (const hidden of ['Secret of East', first, String((await row('crm_quote', first))?.quote_number), eastRep.id]) expect(JSON.stringify(answer.body)).not.toContain(hidden);
    expect((await row('crm_quote', second))?.status).toBe('presented');
  }, 60_000);

  it('a list and a search show their own alone', async () => {
    for (const object of DOCUMENTS) {
      const { body } = await send(southRep, 'GET', `/data/${object}?top=500`);
      const ids = ((body.records ?? body.data) as Rec[]).map((r) => String(r.id));
      expect([ids.includes(south[object]), ids.includes(east[object])], object).toEqual([true, false]);
    }
  });
});

/** What a position does with a document of the company it is held in. */
const POSITIONS: [position: string, quote: string, order: string, contract: string][] = [
  ['crm_sales_manager', 'RE', 'RE', 'RE'],
  ['crm_sales_director', 'R-', 'R-', 'R-'],
  ['crm_executive', 'R-', 'R-', 'R-'],
  ['crm_finance_controller', '--', 'R-', 'R-'],
  ['crm_ar_accountant', '--', 'R-', 'R-'],
  ['crm_service_director', '--', '--', '--'],
];
const NONE = ['--', '--', '--'];

describe.each(POSITIONS)('%s', (position, ...own) => {
  it('held in a company: its documents, and none of the other company, also on the customer they share', async () => {
    for (const [unit, mine, theirs] of [[EAST, east, south], [SOUTH, south, east]] as const) {
      const who = await holds(position, unit);
      if (unit === SOUTH) await shareForReading(customer, who);
      expect([await reach(who, mine, 'RE'), await reach(who, theirs, 'RE')], unit).toEqual([own, NONE]);
    }
  }, 60_000);

  it('held at the top unit: both; in the head-office department: none', async () => {
    const top = await holds(position, TOP);
    const office = await holds(position, OFFICE);
    expect([await reach(top, east, 'RE'), await reach(top, south, 'RE')]).toEqual([own, own]);
    expect([await reach(office, east, 'RE'), await reach(office, south, 'RE')]).toEqual([NONE, NONE]);
  }, 60_000);
});

it('a manager gives away and deletes documents of their own company only', async () => {
  const manager = await holds('crm_sales_manager', SOUTH);
  const shared = await account(eastRep);
  expect(await reach(manager, await documents(shared, eastRep), 'TD')).toEqual(NONE);
  expect(await reach(manager, await documents(shared, southRep), 'TD')).toEqual(['TD', 'TD', 'TD']);
}, 60_000);

it('the lines and the change orders follow the document, not the customer', async () => {
  const product = await one('crm_product', { name: 'Widget', product_code: 'W-3069C2', is_active: true, list_price: 10, family: 'cloud' });
  const manager = await holds('crm_sales_manager', SOUTH);
  for (const [owner, seen] of [[eastRep, '-'], [southRep, 'R']] as const) {
    const set = await documents(customer, owner);
    await force('crm_contract', set.crm_contract, { status: 'activated' });
    const children = [
      ['crm_quote_line_item', { crm_quote: set.crm_quote, crm_product: product, quantity: 1, unit_price: 10 }],
      ['crm_sales_order_line', { crm_sales_order: set.crm_sales_order, crm_product: product, quantity: 1, unit_price: 10 }],
      ['crm_contract_change', { crm_contract: set.crm_contract, reason: 'More', new_value: 13_000 }],
    ] as const;
    for (const [object, doc] of children) {
      const id = await one(object, doc);
      expect([await letters(southRep, object, id, 'R'), await letters(manager, object, id, 'R')], object).toEqual([seen, seen]);
    }
  }
}, 60_000);

describe('a document nobody owns', () => {
  const managers = async (object: string, id: string): Promise<string[]> => {
    const got = [];
    for (const unit of [EAST, SOUTH, TOP, OFFICE]) got.push(await letters(await holds('crm_sales_manager', unit), object, id, 'RE'));
    return got;
  };

  it.each(DOCUMENTS)('%s, its owner emptied: the managers of its company and of the top unit, nobody else', async (object) => {
    const id = await document(object, customer, southRep);
    const emptied = await send(await holds('crm_sales_manager', SOUTH), 'PATCH', `/data/${object}/${id}`, { owner_id: null });
    expect(emptied.status, JSON.stringify(emptied.body)).toBe(200);
    const stored = await row(object, id);
    expect([stored?.owner_id ?? null, stored?.owning_company_id], 'it keeps its company').toEqual([null, SOUTH]);
    await vi.waitFor(async () => expect(await managers(object, id)).toEqual(['--', 'RE', 'RE', '--']), { timeout: 20_000, interval: 200 });
    expect(await letters(southRep, object, id, 'RE')).toBe('--');
  }, 60_000);

  it.each(DOCUMENTS)('%s of no company: the managers at the top unit alone', async (object) => {
    const id = await document(object, customer);
    const stored = await row(object, id);
    expect([stored?.owner_id ?? null, stored?.owning_company_id ?? null], 'the premise').toEqual([null, null]);
    await vi.waitFor(async () => expect(await managers(object, id)).toEqual(['--', '--', 'RE', '--']), { timeout: 20_000, interval: 200 });
  }, 60_000);
});

describe('the shared customer', () => {
  it('handed over with the tick: East\'s documents go along, South\'s stay', async () => {
    const colleague = await holds('crm_sales_rep', EAST, 'colleague');
    const given = await account(eastRep);
    const [theirs, ours] = [await documents(given, eastRep), await documents(given, southRep)];
    const answer = await send(await holds('crm_sales_manager', EAST), 'POST', `/data/crm_account/${given}/change-owner`, {
      ownerId: colleague.id, cascade: DOCUMENTS.map((object) => ({ object, field: 'crm_account' })),
    });
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(await owners(theirs)).toEqual([colleague.id, colleague.id, colleague.id]);
    expect(await owners(ours)).toEqual([southRep.id, southRep.id, southRep.id]);
  }, 60_000);

  it('with South\'s documents on it, East\'s manager cannot delete it, and an administrator or a manager at the top unit can', async () => {
    const both = await account(eastRep);
    const ours = await documents(both, southRep);
    const refused = await send(await holds('crm_sales_manager', EAST), 'DELETE', `/data/crm_account/${both}`);
    expect(refused.status).toBe(403);
    expect(await owners(ours), 'kept').toEqual([southRep.id, southRep.id, southRep.id]);
    expect((await send(admin, 'DELETE', `/data/crm_account/${both}`)).status).toBe(200);
    const again = await account(eastRep);
    await documents(again, southRep);
    expect((await send(await holds('crm_sales_manager', TOP), 'DELETE', `/data/crm_account/${again}`)).status).toBe(200);
  }, 60_000);

  const UNSEEN: [what: string, make: (of: string, at: string) => Promise<unknown>][] = [
    ['an open quote', (of, at) => document('crm_quote', of, southRep, { crm_contact: at })],
    ['an activated contract', async (of, at) => force('crm_contract', await document('crm_contract', of, southRep, { crm_contact: at }), { status: 'activated' })],
    ['an open opportunity', (of, at) => one('crm_opportunity', { name: 'Hidden deal', crm_account: of, primary_contact: at, stage: 'proposal', amount: 1, close_date: '2030-01-01', owner_id: southRep.id })],
  ];
  it.each(UNSEEN)('contact_delete_unseen: a contact on %s of South is not deleted by East\'s manager, and the answer names no record', async (_what, make) => {
    const of = await account(eastRep);
    const at = await contact(of);
    await make(of, at);
    const answer = await send(await holds('crm_sales_manager', EAST), 'DELETE', `/data/crm_contact/${at}`);
    expect([answer.status, answer.body.code ?? answer.body.error?.code], JSON.stringify(answer.body)).toEqual([409, 'DELETE_RESTRICTED']);
    expect(JSON.stringify(answer.body)).not.toMatch(/Document \d|Hidden deal/);
    expect(await row('crm_contact', at), 'kept').toBeDefined();
  }, 60_000);
});
