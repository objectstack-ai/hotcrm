// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { committedFile, hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { salesDocuments, typed, type Rec } from './helpers/sales-documents';

/**
 * The account-approval gate and a writer who cannot open the account
 * (hotcrm#3069 part C). An order, a contract and a quote are records of their
 * own, so a person may name by id an account they cannot open. They are
 * answered as for an id that does not exist, whatever that account's approval,
 * and nothing is saved. Who can read the account, and a document that already
 * has it, are judged as before (`account-approval-deal-gate.test.ts`).
 */

let verify: VerifyStack;
let ann: Person;
let bob: Person;
const { one, row, send, account, contact, document, force, letters, share } = salesDocuments(() => verify);
const VERDICTS = ['pending', 'rejected'] as const;
const GATE = /has not passed account approval|approval was rejected/;

beforeAll(async () => {
  verify = await hotcrmStack();
  ann = await signUpPerson(verify, 'ann@unread-account.test', { name: 'ann', positions: ['crm_sales_rep'] });
  bob = await signUpPerson(verify, 'bob@unread-account.test', { name: 'bob', positions: ['crm_sales_rep'] });
}, 240_000);

/** Bob's account at `verdict`, which Ann cannot open. */
const bobs = async (verdict: string): Promise<string> => {
  const id = await account(bob);
  await force('crm_account', id, { approval_status: verdict });
  return id;
};
/** Ann's own presented quote, on an account of hers. */
const quoteOf = async (on: string, signed = true): Promise<string> => {
  const quote = await document('crm_quote', on, ann, { subtotal: 100 });
  await force('crm_quote', quote, {
    status: 'presented', discount_approval_status: 'approved', approved_subtotal: 100, approved_discount: 50,
    ...(signed ? { signed_copy: await committedFile(verify, ann.id) } : {}),
  });
  return quote;
};
const line = (order: Rec): Rec => ({ name: order.name, order_date: order.order_date, crm_account: order.crm_account, crm_contact: order.crm_contact, subtotal: 100 });

/**
 * Every way a person writes an account onto one of the three. The platform
 * offers no bulk create on an order or a contract (405), alone or in a batch;
 * the three doors stay here so that opening it asks this question.
 */
const DOORS: Record<string, (to: string, at: string, mine: { quote: string; order: string; contract: string }) => [method: string, path: string, body: Rec]> = {
  'New Order': (to, at) => ['POST', '/data/crm_sales_order', typed('crm_sales_order', to, at, 'Named')],
  'New Contract': (to, at) => ['POST', '/data/crm_contract', typed('crm_contract', to, at, 'Named')],
  'New Quote': (to, at) => ['POST', '/data/crm_quote', typed('crm_quote', to, at, 'Named')],
  'orders created in one call': (to, at) => ['POST', '/data/crm_sales_order/createMany', [typed('crm_sales_order', to, at, 'Named'), typed('crm_sales_order', to, at, 'Named')] as unknown as Rec],
  'contracts created in one call': (to, at) => ['POST', '/data/crm_contract/createMany', [typed('crm_contract', to, at, 'Named'), typed('crm_contract', to, at, 'Named')] as unknown as Rec],
  'a batch': (to, at) => ['POST', '/batch', { atomic: true, operations: [
    { object: 'crm_sales_order', action: 'create', data: typed('crm_sales_order', to, at, 'Named') },
    { object: 'crm_contract', action: 'create', data: typed('crm_contract', to, at, 'Named') },
  ] }],
  'an import of orders': (to, at) => ['POST', '/data/crm_sales_order/import', { format: 'json', rows: [line(typed('crm_sales_order', to, at, 'Named'))] }],
  'an import of contracts': (to, at) => ['POST', '/data/crm_contract/import', { format: 'json', rows: [typed('crm_contract', to, at, 'Named')] }],
  'the account of an order': (to, _at, mine) => ['PATCH', `/data/crm_sales_order/${mine.order}`, { crm_account: to }],
  'the account of a contract': (to, _at, mine) => ['PATCH', `/data/crm_contract/${mine.contract}`, { crm_account: to }],
  'the account of a quote, accepted in the same save': (to, _at, mine) => ['PATCH', `/data/crm_quote/${mine.quote}`, { crm_account: to, status: 'accepted' }],
  'quotes accepted in one call': (to, _at, mine) => ['POST', '/data/crm_quote/updateMany', { records: [{ id: mine.quote, data: { crm_account: to, status: 'accepted' } }] }],
  'a quote accepted in a batch': (to, _at, mine) => ['POST', '/batch', { atomic: true, operations: [
    { object: 'crm_quote', action: 'update', id: mine.quote, data: { crm_account: to, status: 'accepted' } },
  ] }],
};

describe.each(Object.keys(DOORS))('%s', (door) => {
  it('on an account one cannot open: the answer of an id that does not exist, and nothing saved', async () => {
    const own = await account(ann);
    const at = await contact(own);
    const mine = { quote: await quoteOf(own), order: await document('crm_sales_order', own, ann), contract: await document('crm_contract', own, ann) };
    const answered = async (to: string): Promise<string> => {
      const answer = await send(ann, ...DOORS[door]!(to, at, mine));
      const text = JSON.stringify(answer.body);
      if (to !== 'nowhere') {
        for (const object of ['crm_sales_order', 'crm_contract', 'crm_quote']) {
          expect(await verify.rows(object, { crm_account: to }), `${object} saved: ${text}`).toEqual([]);
        }
      }
      expect((await row('crm_quote', mine.quote))?.status).toBe('presented');
      // A job's and a request's own ids and times differ from one answer to the next.
      return `${answer.status} ${text.replaceAll(to, 'ID').replace(/"(jobId|importId|requestId|duration\w*|\w+At)":("[^"]*"|\d+)/g, '"$1":0')}`;
    };
    const nowhere = await answered('nowhere');
    expect(nowhere).not.toMatch(GATE);
    for (const verdict of VERDICTS) expect(await answered(await bobs(verdict)), verdict).toBe(nowhere);
  }, 90_000);
});

describe.each(VERDICTS)('a %s account', (verdict) => {
  it('one reads: a new order, a new contract and a quote accepted onto it (quote_named_account_approval) are told why', async () => {
    const shared = await bobs(verdict);
    expect((await share('crm_account', shared, bob, ann, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(ann, 'crm_account', shared, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
    const at = await contact(shared);
    const quote = await quoteOf(await account(ann));
    for (const [method, path, body] of [
      ['POST', '/data/crm_sales_order', typed('crm_sales_order', shared, at)],
      ['POST', '/data/crm_contract', typed('crm_contract', shared, at)],
      ['PATCH', `/data/crm_quote/${quote}`, { crm_account: shared, status: 'accepted' }],
    ] as [string, string, Rec][]) {
      const answer = await send(ann, method, path, body);
      expect([answer.status, answer.body.code], path).toEqual([400, 'VALIDATION_FAILED']);
      expect(String(answer.body.error), path).toMatch(GATE);
    }
  }, 60_000);

  it('one cannot open, already on one\'s own quote: it is still not accepted, also when the save sends it back unchanged', async () => {
    const theirs = await bobs(verdict);
    const quote = await quoteOf(theirs);
    for (const extra of [{}, { crm_account: theirs }]) {
      const answer = await send(ann, 'PATCH', `/data/crm_quote/${quote}`, { status: 'accepted', ...extra });
      expect(answer.status).toBe(400);
      expect(String(answer.body.error)).toMatch(GATE);
    }
    expect((await row('crm_quote', quote))?.status).toBe('presented');
  }, 60_000);

  it('a system write naming it is judged, a quote\'s too', async () => {
    const theirs = await bobs(verdict);
    const at = await contact(theirs);
    for (const object of ['crm_sales_order', 'crm_contract'] as const) await expect(one(object, typed(object, theirs, at))).rejects.toThrow(GATE);
    await expect(one('crm_quote', { ...typed('crm_quote', theirs, at), status: 'accepted', signed_copy: await committedFile(verify, ann.id) })).rejects.toThrow(GATE);
  }, 60_000);
});
