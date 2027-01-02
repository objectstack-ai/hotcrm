// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, lowerHooks, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Generate Quote saves the deal's lines in one step (#3240).
 *
 * It saved them one at a time, and each line read the quote, its price book
 * and its totals again: 3.8 seconds on a hosted environment for three lines.
 * What must not change with the speed is the quote: its lines, their order and
 * numbers, prices and subtotal, and what the result screen says when a line is
 * refused. The hooks run in the form production runs them, the only one in
 * which the platform stores the lines together.
 */

let verify: VerifyStack;
let rep: Person;
let admin: string;
let k = 0;
beforeAll(async () => {
  lowerHooks();
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@quote-lines-one-write.test', {
    name: 'One Write Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const BUDGET_MS = 60_000;

/** A deal with `n` lines; `over` changes single lines, `unpriced` takes a line's product out of the price books. */
const dealOf = async (n: number, over: Record<number, Rec> = {}, unpriced: number[] = []) => {
  const j = ++k;
  const [account] = await verify.seed('crm_account', [{ name: `One Write Co ${j}`, owner_id: rep.id }]);
  const [opp] = await verify.seed('crm_opportunity', [{
    name: `One Write Deal ${j}`, amount: 1, stage: 'proposal', close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id,
  }]);
  const products = await verify.seed('crm_product', Array.from({ length: n }, (_, i) => ({
    name: `One Write Product ${j}.${i}`, is_active: true, list_price: 100 + i,
  })));
  for (const i of unpriced) {
    for (const entry of await verify.rows('crm_price_book_entry', { crm_product: products[i]!.id })) {
      await systemUpdate(verify, 'crm_price_book_entry', { id: entry.id, is_active: false });
    }
  }
  // Ids that sort against the line numbers, as a random id does now and then.
  await verify.seed('crm_opportunity_line_item', products.map((p, i) => ({
    id: `one${String(j).padStart(4, '0')}${999 - i}xxxxxx`, crm_opportunity: opp!.id, crm_product: p.id,
    quantity: i + 1, unit_price: 90 + i, discount: 10, line_number: i + 1, description: `Line ${i}`, ...over[i],
  })));
  return { opp: opp!, products };
};

/** Generate Quote, with the line saves the platform was asked for while it ran. */
const generate = async (oppId: string, as = rep.token) => {
  const run = await verify.flows.run('quote_generation', { recordId: oppId }, { as });
  const engine = verify.kernel.getService<Rec>('objectql');
  const [many, one] = [vi.spyOn(engine, 'insertMany'), vi.spyOn(engine, 'insert')];
  try {
    const paused = await verify.flows.resume(run, { quoteName: `OW-${++k}`, expirationDays: 30, discount: 0 }, { as }) as Rec;
    const [quote] = await verify.rows('crm_quote', { crm_opportunity: oppId });
    const lines = (await verify.rows('crm_quote_line_item', { crm_quote: quote!.id })).sort((a, b) => a.line_number - b.line_number);
    return {
      runId: String((run as Rec).runId), quote: quote!, lines, screen: (paused.screen ?? paused.output?.screen) as Rec,
      lists: many.mock.calls.filter((c) => c[0] === 'crm_quote_line_item').map((c) => (c[1] as Rec[]).length),
      singles: one.mock.calls.filter((c) => c[0] === 'crm_quote_line_item' && !Array.isArray(c[1])).length,
    };
  } finally {
    many.mockRestore();
    one.mockRestore();
  }
};

/** What the quote must hold: the deal's lines less `missing`, numbered from 1 with no gap. */
const expected = (products: Rec[], missing: number[] = []) => products
  .map((p, i) => ({ crm_product: p.id, product_title: p.name, quantity: i + 1, list_price: 100 + i, unit_price: 90 + i, discount: 10, description: `Line ${i}` }))
  .filter((_, i) => !missing.includes(i))
  .map((line, i) => ({ line_number: i + 1, ...line }));
const subtotalOf = (lines: Rec[]) =>
  Math.round(lines.reduce((sum, l) => sum + Math.round(l.quantity * l.unit_price * 90) / 100, 0) * 100) / 100;

const reasonsIn = async (runId: string): Promise<string> =>
  JSON.stringify(((await verify.kernel.getService<Rec>('automation').getRun(runId)) as Rec).steps);

describe('Generate Quote saves its lines in one step (#3240)', () => {
  it.each([['a sales rep', () => rep.token], ['an administrator', () => admin]])(
    'as %s: one save for all lines, and the quote is the deal\'s, line by line',
    async (_who, as) => {
      const { opp, products } = await dealOf(3);
      const done = await generate(opp.id, as());
      expect(done.lists).toEqual([3]);
      expect(done.singles).toBe(0);
      const want = expected(products);
      expect(done.lines).toMatchObject(want);
      expect(done.lines).toHaveLength(3);
      expect(done.quote.subtotal).toBe(subtotalOf(want));
      expect(done.screen.nodeId).toBe('result');
    }, BUDGET_MS);

  it('more than one group of fifty: numbered from 1 to the end, in the deal\'s order', async () => {
    const { opp, products } = await dealOf(60);
    const { lists, lines, quote } = await generate(opp.id);
    expect(lists).toEqual([50, 10]);
    const want = expected(products);
    expect(lines).toHaveLength(60);
    expect(lines).toMatchObject(want);
    expect(quote.subtotal).toBe(subtotalOf(want));
  }, BUDGET_MS);

  it.each([
    ['a discount above the line ceiling', { 1: { discount: 70 } } as Record<number, Rec>, [] as number[], [1], ['Line discount cannot exceed 60%']],
    ['a product with no active price', {}, [1], [1], ['has no active price for One Write Product']],
    ['both, on different lines', { 0: { discount: 61 } } as Record<number, Rec>, [2], [0, 2], ['Line discount cannot exceed 60%', 'has no active price for One Write Product']],
  ])('%s: the others are copied with no gap in their numbers, and the count and the reasons are there', async (_what, over, unpriced, missing, reasons) => {
    const { opp, products } = await dealOf(5, over, unpriced);
    const done = await generate(opp.id);
    const want = expected(products, missing);
    expect(done.lines).toHaveLength(want.length);
    expect(done.lines).toMatchObject(want);
    expect(done.quote.subtotal).toBe(subtotalOf(want));
    expect(done.screen.nodeId).toBe('result_partial');
    expect(String(done.screen.description)).toContain(`but ${missing.length} of the opportunity`);
    expect(String(done.screen.description)).toContain(`(${want.length} copied)`);
    const log = await reasonsIn(done.runId);
    for (const reason of reasons) expect(log).toContain(reason);
  }, BUDGET_MS);

  it.each([['as a sales rep', () => rep.token], ['as an administrator', () => admin]])(
    'a product that no longer exists, %s: its line alone is missing, and the others are numbered with no gap', async (_who, as) => {
      const { opp, products } = await dealOf(5);
      // Below the hooks: the app refuses to delete a product that is on a deal.
      // Its price stays in the book, so only the check of the product refuses the line.
      await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_product').delete('crm_product', products[1]!.id);
      const done = await generate(opp.id, as());
      const want = expected(products, [1]);
      expect(done.lines.map((l) => l.line_number)).toEqual([1, 2, 3, 4]);
      expect(done.lines).toMatchObject(want);
      expect(done.quote.subtotal).toBe(subtotalOf(want));
      expect(done.lists, 'the other lines still go together').toEqual([4]);
      expect(String(done.screen.description)).toContain('but 1 of the opportunity');
      expect(String(done.screen.description)).toContain('(4 copied)');
    }, BUDGET_MS);

  it('every line refused: the quote is there without lines, and the screen says so', async () => {
    const { opp } = await dealOf(2, { 0: { discount: 70 }, 1: { discount: 80 } });
    const { lines, screen, lists } = await generate(opp.id);
    expect(lines).toHaveLength(0);
    expect(lists).toEqual([]);
    expect(String(screen.description)).toContain('but 2 of the opportunity');
    expect(String(screen.description)).toContain('(0 copied)');
  }, BUDGET_MS);

  it('a save that breaks off half way: the quote keeps the lines saved up to then, and the rest count as missing', async () => {
    const { opp, products } = await dealOf(60);
    const engine = verify.kernel.getService<Rec>('objectql');
    const [insertMany, insert] = [engine.insertMany.bind(engine), engine.insert.bind(engine)];
    let groups = 0;
    // The first fifty are stored; the connection is gone from then on.
    const many = vi.spyOn(engine, 'insertMany').mockImplementation((async (...args: any[]) => {
      if (args[0] === 'crm_quote_line_item' && ++groups > 1) throw new Error('connection lost');
      return insertMany(...args);
    }) as never);
    const one = vi.spyOn(engine, 'insert').mockImplementation((async (...args: any[]) => {
      if (args[0] === 'crm_quote_line_item' && groups > 1) throw new Error('connection lost');
      return insert(...args);
    }) as never);
    const run = await verify.flows.run('quote_generation', { recordId: opp.id }, { as: rep.token });
    let paused: Rec;
    try {
      paused = await verify.flows.resume(run, { quoteName: `OW-${++k}`, expirationDays: 30, discount: 0 }, { as: rep.token }) as Rec;
    } finally {
      many.mockRestore();
      one.mockRestore();
    }
    const [quote] = await verify.rows('crm_quote', { crm_opportunity: opp.id });
    const lines = (await verify.rows('crm_quote_line_item', { crm_quote: quote!.id })).sort((a, b) => a.line_number - b.line_number);
    const want = expected(products).slice(0, 50);
    expect(lines).toHaveLength(50);
    expect(lines).toMatchObject(want);
    expect(quote).toMatchObject({ status: 'draft', subtotal: subtotalOf(want) });
    const screen = (paused.screen ?? paused.output?.screen) as Rec;
    expect(String(screen.description)).toContain('but 10 of the opportunity');
    expect(String(screen.description)).toContain('(50 copied)');
  }, BUDGET_MS);

  it('a save that breaks off is never sent again: the lines are counted as missing, not doubled', async () => {
    const { opp } = await dealOf(3);
    const engine = verify.kernel.getService<Rec>('objectql');
    const insertMany = engine.insertMany.bind(engine);
    const insert = engine.insert.bind(engine);
    let asked = 0;
    const broken = (real: (...a: any[]) => Promise<unknown>) => async (...args: any[]) => {
      if (args[0] !== 'crm_quote_line_item') return real(...args);
      asked++;
      throw new Error('connection lost');
    };
    const run = await verify.flows.run('quote_generation', { recordId: opp.id }, { as: rep.token });
    const spies = [vi.spyOn(engine, 'insertMany').mockImplementation(broken(insertMany) as never), vi.spyOn(engine, 'insert').mockImplementation(broken(insert) as never)];
    let paused: Rec;
    try {
      paused = await verify.flows.resume(run, { quoteName: `OW-${++k}`, expirationDays: 30, discount: 0 }, { as: rep.token }) as Rec;
    } finally {
      spies.forEach((s) => s.mockRestore());
    }
    // The list, then its first line alone, which breaks off for the same reason.
    expect(asked).toBe(2);
    const screen = (paused.screen ?? paused.output?.screen) as Rec;
    expect(screen.nodeId).toBe('result_partial');
    expect(String(screen.description)).toContain('but 3 of the opportunity');
    const [quote] = await verify.rows('crm_quote', { crm_opportunity: opp.id });
    expect(await verify.rows('crm_quote_line_item', { crm_quote: quote!.id })).toHaveLength(0);
  }, BUDGET_MS);
});
