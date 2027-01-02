// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { approveAccount, committedFile, hotcrmStack, signUpPerson, today, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * A copied line keeps its place (#3129): Generate Quote numbers the quote's
 * lines in the deal's line order, and Accept numbers the order's lines in the
 * quote's. The source lines are seeded with ids that sort AGAINST their
 * numbers, which is what a random id does to a rep now and then.
 */

let verify: VerifyStack;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@copied-line-order.test', {
    name: 'Line Order Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

const products = (names: string[]) =>
  verify.seed('crm_product', names.map((name) => ({ name: `${name} ${++k}`, list_price: 100, is_active: true })));

/** Source lines as `[line number, discount]`; ids run the other way. */
const seedLines = async (object: string, parentKey: string, parentId: string, lines: [number, number?][]) => {
  const items = await products(lines.map((_, i) => `Item ${i}`));
  const run = ++k;
  await verify.seed(object, lines.map(([line_number, discount], i) => ({
    id: `ord${String(run).padStart(4, '0')}${String(999 - i)}xxxxxx`, [parentKey]: parentId, crm_product: items[i]!.id,
    quantity: i + 1, unit_price: 100, line_number, ...(discount ? { discount } : {}),
  })));
  return items.map((p) => String(p.id));
};

/** The source's lines as its own list reads them, which is by number alone (`opportunity_line_item.view.ts`). */
const listed = async (object: string, parentKey: string, parentId: string) => {
  const res = await verify.apiAs(rep.token, 'POST', `/data/${object}/query`, {
    where: { [parentKey]: parentId }, orderBy: [{ field: 'line_number', order: 'asc' }], limit: 50,
  });
  expect(res.status, await res.clone().text()).toBe(200);
  const body = await res.json() as Rec;
  return ((body.records ?? body.data?.records) as Rec[]).map((l) => l.crm_product);
};

const numbered = async (object: string, parentKey: string, parentId: string) =>
  (await verify.rows(object, { [parentKey]: parentId }))
    .sort((a, b) => a.line_number - b.line_number)
    .map((l) => [l.line_number, l.crm_product]);

const newDeal = async () => {
  const n = ++k;
  const [account] = await verify.seed('crm_account', [{ name: `Line Order Co ${n}`, owner_id: rep.id }]);
  const [opp] = await verify.seed('crm_opportunity', [{
    name: `Line Order Deal ${n}`, amount: 1000, stage: 'proposal', close_date: '2030-06-30',
    crm_account: account!.id, owner_id: rep.id,
  }]);
  return { account: String(account!.id), opp: String(opp!.id) };
};

const generate = async (oppId: string) => {
  const run = await verify.flows.run('quote_generation', { recordId: oppId }, { as: rep.token });
  const paused = await verify.flows.resume(run, { quoteName: `LO-${++k}`, expirationDays: 30, discount: 0 }, { as: rep.token }) as Rec;
  const [quote] = await verify.rows('crm_quote', { crm_opportunity: oppId });
  return { screen: (paused.screen ?? paused.output?.screen) as Rec, quoteId: String(quote!.id) };
};

const acceptedOrder = async (lines: [number, number?][]) => {
  const { account, opp } = await newDeal();
  await approveAccount(verify, account);
  const [contact] = await verify.seed('crm_contact', [{ first_name: 'Lina', last_name: `O ${k}`, email: `l${k}@line-order.test`, crm_account: account }]);
  const [quote] = await verify.seed('crm_quote', [{
    name: `LO quote ${k}`, crm_account: account, crm_contact: contact!.id, crm_opportunity: opp, owner_id: rep.id,
    quote_date: today(), expiration_date: '2030-12-31', status: 'draft', signed_copy: await committedFile(verify, rep.id),
  }]);
  const id = String(quote!.id);
  const items = await seedLines('crm_quote_line_item', 'crm_quote', id, lines);
  for (const status of ['in_review', 'presented', 'accepted']) {
    await verify.hooks.run('crm_quote', 'update', { id, status }, { as: rep.token });
  }
  const order = await vi.waitFor(async () => {
    const [o] = await verify.rows('crm_sales_order', { crm_quote: id });
    expect(o).toBeDefined();
    expect(await verify.rows('crm_sales_order_line', { crm_sales_order: o!.id })).toHaveLength(lines.length);
    return o!;
  }, { timeout: 15_000, interval: 50 });
  return { items, orderId: String(order.id) };
};

describe('a copied line keeps its place (#3129)', () => {
  it('the quote numbers its lines in the deal\'s order', async () => {
    const { opp } = await newDeal();
    const [a, b, c] = await seedLines('crm_opportunity_line_item', 'crm_opportunity', opp, [[1], [2], [3]]);
    const { quoteId } = await generate(opp);
    expect(await numbered('crm_quote_line_item', 'crm_quote', quoteId)).toEqual([[1, a], [2, b], [3, c]]);
  });

  it('the order numbers its lines in the quote\'s order', async () => {
    const { items: [a, b, c], orderId } = await acceptedOrder([[1], [2], [3]]);
    expect(await numbered('crm_sales_order_line', 'crm_sales_order', orderId)).toEqual([[1, a], [2, b], [3, c]]);
  });

  it('a line the quote refuses is counted, and the lines after it keep their order', async () => {
    const { opp } = await newDeal();
    const [a, , c, d] = await seedLines('crm_opportunity_line_item', 'crm_opportunity', opp, [[1], [2, 70], [3], [4]]);
    const { quoteId, screen } = await generate(opp);
    expect(screen.nodeId).toBe('result_partial');
    expect(String(screen.description)).toContain('(3 copied)');
    expect(await numbered('crm_quote_line_item', 'crm_quote', quoteId)).toEqual([[1, a], [2, c], [3, d]]);
  });

  it('gaps in the deal\'s numbers close up on the quote, and a line added later goes last', async () => {
    const { opp } = await newDeal();
    const [a, b, c] = await seedLines('crm_opportunity_line_item', 'crm_opportunity', opp, [[2], [5], [9]]);
    const { quoteId } = await generate(opp);
    expect(await numbered('crm_quote_line_item', 'crm_quote', quoteId)).toEqual([[1, a], [2, b], [3, c]]);
    const [late] = await products(['Late']);
    await verify.hooks.run('crm_quote_line_item', 'insert', { crm_quote: quoteId, crm_product: late!.id, quantity: 1 }, { as: rep.token });
    expect((await numbered('crm_quote_line_item', 'crm_quote', quoteId)).at(-1)).toEqual([4, late!.id]);
  });

  it('lines with the same number, or with none, are copied as the deal\'s own list shows them', async () => {
    const { opp } = await newDeal();
    const items = await seedLines('crm_opportunity_line_item', 'crm_opportunity', opp, [[1], [2], [2], [3], [4]]);
    // Only a row older than the numbering has no number: a save would give it one, the driver does not.
    const [last] = await verify.rows('crm_opportunity_line_item', { crm_opportunity: opp, crm_product: items[4] });
    await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_opportunity_line_item')
      .update('crm_opportunity_line_item', last!.id, { line_number: null });
    const shown = await listed('crm_opportunity_line_item', 'crm_opportunity', opp);
    expect(shown.filter((p) => p !== items[4])).toEqual([items[0], items[2], items[1], items[3]]);
    const { quoteId } = await generate(opp);
    expect(await numbered('crm_quote_line_item', 'crm_quote', quoteId)).toEqual(shown.map((p, i) => [i + 1, p]));
  });

  it('lines a rep saves together are numbered as entered, and the quote follows', async () => {
    const { opp } = await newDeal();
    const entered = (await products(['F', 'E', 'D', 'C', 'B', 'A'])).map((p) => String(p.id));
    const res = await verify.apiAs(rep.token, 'POST', '/data/crm_opportunity_line_item/createMany',
      entered.map((crm_product) => ({ crm_opportunity: opp, crm_product, quantity: 1, unit_price: 100 })));
    expect(res.ok, await res.clone().text()).toBe(true);
    const inOrder = entered.map((p, i) => [i + 1, p]);
    expect(await numbered('crm_opportunity_line_item', 'crm_opportunity', opp)).toEqual(inOrder);
    const { quoteId } = await generate(opp);
    expect(await numbered('crm_quote_line_item', 'crm_quote', quoteId)).toEqual(inOrder);
  });
});
