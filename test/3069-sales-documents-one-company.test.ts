// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { DOCUMENTS, salesDocuments, typed } from './helpers/sales-documents';

/**
 * A quote, an order and a contract belong to their own owner, with one company
 * (hotcrm#3069 part C): what each position may do with a colleague's document,
 * the differences the card announces to a one-company customer, and nothing
 * beside them. Two companies: `3069-sales-documents-two-companies.test.ts`.
 */

let verify: VerifyStack;
let ann: Person;
let bob: Person;
let manager: Person;
const { one, row, send, account, contact, document, documents, force, letters, reach, share, owners } = salesDocuments(() => verify);
const person = (name: string, ...positions: string[]): Promise<Person> =>
  signUpPerson(verify, `${name}@one-company.test`, { name, positions });

beforeAll(async () => {
  verify = await hotcrmStack();
  ann = await person('ann', 'crm_sales_rep');
  bob = await person('bob', 'crm_sales_rep');
  manager = await person('manager', 'crm_sales_manager');
}, 240_000);

/** As measured over REST on a7489d3, while the three followed the account. */
const AS_BEFORE: [position: string, quote: string, order: string, contract: string][] = [
  ['crm_sales_manager', 'RETD', 'RETD', 'RETD'],
  ['crm_sales_director', 'R---', 'R---', 'R---'],
  ['crm_finance_controller', '----', 'R---', 'R---'],
  ['crm_ar_accountant', '----', 'R---', 'R---'],
  ['crm_marketing_user', '----', '----', '----'],
  ['crm_service_agent', '----', '----', '----'],
  ['crm_service_director', '----', '----', '----'],
  ['crm_sales_rep', '----', '----', '----'],
];

describe('a colleague\'s documents on a colleague\'s account', () => {
  it.each(AS_BEFORE)('%s: as before', async (position, ...expected) => {
    const who = await person(`as-before-${position}`, position);
    expect(await reach(who, await documents(await account(ann), ann))).toEqual(expected);
  }, 60_000);

  it('somebody with no position reaches none', async () => {
    expect(await reach(await person('nobody'), await documents(await account(ann), ann))).toEqual(['----', '----', '----']);
  }, 60_000);

  it('a recycle bin answers as before: the manager has the one of quotes and of orders, and none of contracts', async () => {
    const got = [];
    for (const object of DOCUMENTS) got.push((await send(manager, 'GET', `/data/${object}/recycle-bin`)).status);
    expect(got).toEqual([200, 200, 403]);
  });
});

describe('what an account no longer carries', () => {
  it('its owner does not reach a colleague\'s documents on it, and reaches their own', async () => {
    const mine = await account(ann);
    expect(await reach(ann, await documents(mine, bob))).toEqual(['----', '----', '----']);
    expect(await reach(ann, await documents(mine, ann), 'RE')).toEqual(['RE', 'RE', 'RE']);
  }, 60_000);

  it.each(['read', 'edit'] as const)('sharing it to %s opens the contact, and none of the documents nor their payments', async (level) => {
    const customer = await account(ann);
    const set = await documents(customer, ann);
    const payment = await one('crm_payment', { crm_account: customer, crm_sales_order: set.crm_sales_order, payment_date: '2026-12-02', amount: 10, method: 'bank_transfer' });
    const person = await contact(customer);
    expect((await share('crm_account', customer, ann, bob, level)).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(bob, 'crm_account', customer, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    expect([await letters(bob, 'crm_contact', person, 'R'), await letters(bob, 'crm_payment', payment, 'R')]).toEqual(['R', '-']);
    expect(await reach(bob, set)).toEqual(['----', '----', '----']);
  }, 60_000);

  it('the lines and the change orders follow their document', async () => {
    const customer = await account(ann);
    const product = await one('crm_product', { name: 'Widget', product_code: 'W-3069C', is_active: true, list_price: 10, family: 'cloud' });
    const children = async (owner: Person): Promise<[object: string, id: string, edit: Record<string, unknown>][]> => {
      const set = await documents(customer, owner);
      await force('crm_contract', set.crm_contract, { status: 'activated' });
      return [
        ['crm_quote_line_item', await one('crm_quote_line_item', { crm_quote: set.crm_quote, crm_product: product, quantity: 1, unit_price: 10 }), { quantity: 2 }],
        ['crm_sales_order_line', await one('crm_sales_order_line', { crm_sales_order: set.crm_sales_order, crm_product: product, quantity: 1, unit_price: 10 }), { quantity: 2 }],
        ['crm_contract_change', await one('crm_contract_change', { crm_contract: set.crm_contract, reason: 'More', new_value: 13_000 }), {}],
      ];
    };
    const verbs = (object: string): string => (object === 'crm_contract_change' ? 'R' : 'RE');
    for (const [object, id, edit] of await children(bob)) {
      expect(await letters(ann, object, id, verbs(object), edit), `${object} of a colleague`).toMatch(/^-+$/);
    }
    for (const [object, id, edit] of await children(ann)) {
      expect(await letters(ann, object, id, verbs(object), edit), `${object} of one's own`).toBe(verbs(object));
    }
  }, 60_000);

  it('a document shared itself opens, and the account does not', async () => {
    const customer = await account(ann);
    const set = await documents(customer, ann);
    for (const object of DOCUMENTS) {
      expect((await share(object, set[object], ann, bob, 'edit')).status, object).toBe(201);
      await vi.waitFor(async () => expect(await letters(bob, object, set[object], 'RE'), object).toBe('RE'), { timeout: 10_000, interval: 100 });
    }
    expect(await letters(bob, 'crm_account', customer, 'R')).toBe('-');
    const theirs = await documents(customer, ann);
    const shared = [];
    for (const who of [bob, manager]) for (const object of DOCUMENTS) shared.push((await share(object, theirs[object], who, bob, 'read')).status < 300);
    expect(shared, 'the sales manager shares one too, a rep who cannot open it does not').toEqual([false, false, false, true, true, true]);
  }, 60_000);
});

describe('creating a document', () => {
  it('takes reading the account: a rep it is shared with for reading creates all three, and owns them', async () => {
    const customer = await account(ann);
    const at = await contact(customer);
    for (const object of DOCUMENTS) {
      expect((await send(bob, 'POST', `/data/${object}`, typed(object, customer, at))).status, `${object}, not shared`).toBeGreaterThanOrEqual(400);
    }
    expect((await share('crm_account', customer, ann, bob, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(bob, 'crm_account', customer, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    expect(await letters(bob, 'crm_account', customer, 'E', { description: 'x' }), 'the account stays as it is').toBe('-');
    for (const object of DOCUMENTS) {
      const made = await send(bob, 'POST', `/data/${object}`, typed(object, customer, at));
      expect(made.status, `${object}: ${JSON.stringify(made.body)}`).toBe(201);
      const id = String(made.body.id ?? made.body.record?.id ?? made.body.data?.id);
      expect((await row(object, id))?.owner_id, object).toBe(bob.id);
      expect(await letters(ann, object, id, 'R'), `${object}: not the account owner's`).toBe('-');
    }
  }, 60_000);
});

describe('a document nobody owns', () => {
  it.each(DOCUMENTS)('%s: the sales manager reads, changes and gives it an owner, then deletes it', async (object) => {
    const id = await document(object, await account(ann));
    expect((await row(object, id))?.owner_id ?? null, 'the premise').toBeNull();
    await vi.waitFor(async () => expect(await letters(manager, object, id, 'RE')).toBe('RE'), { timeout: 10_000, interval: 100 });
    expect(await letters(ann, object, id, 'RE'), 'not the account owner\'s').toBe('--');
    expect(await letters(manager, object, id, 'D'), 'deleting asks for an owner first').toBe('-');
    expect(await letters(manager, object, id, 'TD')).toBe('TD');
  }, 60_000);
});

describe('an account that changes hands', () => {
  const handOver = async (by: Person, ticked: boolean) => {
    const customer = await account(ann);
    const [hers, theirs] = [await documents(customer, ann), await documents(customer, manager)];
    const payment = await one('crm_payment', { crm_account: customer, crm_sales_order: hers.crm_sales_order, payment_date: '2026-12-02', amount: 10, method: 'bank_transfer' });
    const answer = await send(by, 'POST', `/data/crm_account/${customer}/change-owner`, {
      ownerId: bob.id,
      ...(ticked ? { cascade: DOCUMENTS.map((object) => ({ object, field: 'crm_account' })) } : {}),
    });
    return { customer, hers, theirs, payment, answer };
  };

  it('the dialog offers the three documents, and nothing else', async () => {
    const { body } = await send(manager, 'GET', '/data/crm_account/change-owner/cascades');
    expect((body.data.cascades as { object: string; field: string }[]).map((c) => `${c.object}.${c.field}`).sort())
      .toEqual(['crm_contract.crm_account', 'crm_quote.crm_account', 'crm_sales_order.crm_account']);
  });

  it('with the tick, the previous owner\'s documents move, and the payment on the order; a third person\'s stay', async () => {
    const { customer, hers, theirs, payment, answer } = await handOver(manager, true);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect((await row('crm_account', customer))?.owner_id).toBe(bob.id);
    expect(await owners(hers)).toEqual([bob.id, bob.id, bob.id]);
    expect(await owners(theirs)).toEqual([manager.id, manager.id, manager.id]);
    await vi.waitFor(async () => expect((await row('crm_payment', payment))?.owner_id).toBe(bob.id), { timeout: 10_000, interval: 100 });
    expect([await reach(bob, hers, 'RE'), await reach(ann, hers, 'RE')]).toEqual([['RE', 'RE', 'RE'], ['--', '--', '--']]);
  }, 60_000);

  it('without it the documents stay, and the manager moves them one by one afterwards', async () => {
    const { customer, hers, answer } = await handOver(manager, false);
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect((await row('crm_account', customer))?.owner_id).toBe(bob.id);
    expect(await owners(hers)).toEqual([ann.id, ann.id, ann.id]);
    expect([await reach(bob, hers, 'RE'), await reach(ann, hers, 'RE')]).toEqual([['--', '--', '--'], ['RE', 'RE', 'RE']]);
    for (const object of DOCUMENTS) {
      expect((await send(manager, 'POST', `/data/${object}/${hers[object]}/change-owner`, { ownerId: bob.id })).status, object).toBe(200);
    }
    expect(await reach(bob, hers, 'RE')).toEqual(['RE', 'RE', 'RE']);
  }, 60_000);
});
