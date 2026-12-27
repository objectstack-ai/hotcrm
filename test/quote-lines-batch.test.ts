// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import composedStack, { type AnyRec } from './helpers/composed-stack';
import { hotcrmStack, lowerHooks, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * New quote lines are taken as one batch (hotcrm#3175).
 *
 * The console saves a quote with its lines in one request. Every hook on a new
 * `crm_quote_line_item` receives all lines of that save at once
 * (`quote_line_item_price_fill`, `quote_line_item_line_number`,
 * `quote_line_item_freeze`, `quote_total_rollup`), reads what they need once,
 * and answers for each line as it did when it ran line by line. What a line
 * holds afterwards is checked here on saves of several lines, written by a
 * rep through the REST door, with the hooks in the form production runs them:
 * only then does the platform hand the lines of a save over together.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let manager: Person;
let rep: Person;
let k = 0;

beforeAll(async () => {
  lowerHooks();
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@quote-lines-batch.test', {
    name: 'Batch Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  rep = await signUpPerson(verify, 'rep@quote-lines-batch.test', {
    name: 'Batch Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const productAt = async (listPrice: number): Promise<Rec> => (await verify.seed('crm_product', [{
  name: `Batch Product ${++k}`, product_code: `BT-${k}`, is_active: true, list_price: listPrice,
}]))[0]!;

const accountId = async (): Promise<string> =>
  String((await verify.seed('crm_account', [{ name: `Batch Co ${++k}`, owner_id: rep.id }]))[0]!.id);

const quoteDoc = async (over: Rec = {}): Promise<Rec> => ({
  name: `Batch Quote ${++k}`, crm_account: await accountId(), status: 'draft',
  quote_date: '2030-01-01', expiration_date: '2030-12-31', ...over,
});

const quoteOf = async (over: Rec = {}): Promise<Rec> =>
  verify.hooks.run('crm_quote', 'insert', await quoteDoc(over), { as: rep.token });

type Op = { object: string; action: 'create'; data: Rec };
const lineOp = (quote: unknown, product: Rec, over: Rec = {}): Op =>
  ({ object: 'crm_quote_line_item', action: 'create', data: { crm_quote: quote, crm_product: product.id, quantity: 1, ...over } });

const save = (operations: Op[]): Promise<Response> =>
  verify.apiAs(rep.token, 'POST', '/batch', { atomic: true, operations }) as Promise<Response>;

/** A quote with these lines, in one request, as the console's form saves it. */
const saveQuote = async (lines: Array<{ product: Rec } & Rec>, over: Rec = {}): Promise<{ res: Response; name: string }> => {
  const data = await quoteDoc(over);
  const res = await save([
    { object: 'crm_quote', action: 'create', data },
    ...lines.map(({ product, ...rest }) => lineOp({ $ref: 0 }, product, rest)),
  ]);
  return { res, name: String(data.name) };
};

/** Lines of any quotes with one insert, as an import writes them. */
const insertLines = (ops: Op[]): Promise<Response> =>
  verify.apiAs(rep.token, 'POST', '/data/crm_quote_line_item/createMany', ops.map((op) => op.data)) as Promise<Response>;

const savedQuote = async (name: string): Promise<Rec> => (await verify.rows('crm_quote', { name }))[0]!;
const linesOf = async (quoteId: string): Promise<Rec[]> =>
  (await verify.rows('crm_quote_line_item', { crm_quote: quoteId })).sort((a, b) => a.line_number - b.line_number);

describe('every hook on a new quote line takes the lines of a save together', () => {
  const hooksOn = (object: string): AnyRec[] =>
    ((composedStack as AnyRec).hooks as AnyRec[]).filter((h) => [h.object].flat().includes(object));
  const inserts = (h: AnyRec): boolean => h.events.some((e: string) => e.endsWith('Insert'));

  it('no hook on their insert runs line by line', () => {
    // One without `batch` makes the platform store the lines one by one again, for all of them.
    const onInsert = hooksOn('crm_quote_line_item').filter(inserts);
    expect(onInsert.map((h) => h.name).sort()).toEqual([
      'quote_line_item_freeze', 'quote_line_item_line_number', 'quote_line_item_price_fill', 'quote_total_rollup',
    ]);
    expect(onInsert.filter((h) => h.batch !== true).map((h) => h.name)).toEqual([]);
  });

  it.each([
    'quote_line_item_price_fill_update', 'quote_line_item_line_number_update',
    'quote_line_item_freeze_update', 'quote_total_rollup_update',
    'opportunity_line_item_price_fill_update', 'opportunity_line_item_line_number_update',
  ])('%s keeps the rule for a line changed later, which `batch` does not take', (name) => {
    const [hook] = ['crm_quote_line_item', 'crm_opportunity_line_item'].flatMap(hooksOn).filter((h) => h.name === name);
    expect([inserts(hook!), hook!.batch]).toEqual([false, undefined]);
  });

  it('a line changed in the sandbox takes the new product\'s price and title, and moves the total', async () => {
    const [first, second] = [await productAt(100), await productAt(250)];
    const { res, name } = await saveQuote([{ product: first }, { product: first }]);
    expect(res.status, await res.clone().text()).toBe(200);
    const [line] = await linesOf((await savedQuote(name)).id);
    const changed = await verify.apiAs(rep.token, 'PATCH', `/data/crm_quote_line_item/${line!.id}`, { crm_product: second.id, unit_price: 200 }) as Response;
    expect(changed.status, await changed.clone().text()).toBe(200);
    const quote = await savedQuote(name);
    expect((await linesOf(quote.id)).map((l) => [l.line_number, l.product_title, l.list_price, l.unit_price])).toEqual([
      [1, second.name, 250, 200], [2, first.name, 100, 100],
    ]);
    expect(quote).toMatchObject({ subtotal: 300, total_price: 300 });
  });
});

describe('a quote saved with several lines in one request', () => {
  it('ten different products: each line has its own price and title, the numbers run 1 to 10, the totals are their sum', async () => {
    const products: Rec[] = [];
    for (let i = 1; i <= 10; i += 1) products.push(await productAt(i * 10));
    const { res, name } = await saveQuote(products.map((product, i) => ({
      product, quantity: 2, ...(i === 3 ? { unit_price: 35 } : {}), // the fourth at a price of its own
    })), { discount: 10 });
    expect(res.status, await res.clone().text()).toBe(200);
    const quote = await savedQuote(name);
    const lines = await linesOf(quote.id);
    expect(lines.map((l) => [l.line_number, l.crm_product, l.product_title, l.list_price, l.unit_price])).toEqual(
      products.map((p, i) => [i + 1, p.id, p.name, (i + 1) * 10, i === 3 ? 35 : (i + 1) * 10]),
    );
    // 2 × (550 − 5) = 1,090, less 10%.
    expect(quote).toMatchObject({ subtotal: 1_090, line_items_total: 1_090, discount_amount: 109, total_price: 981 });
  });

  it('the same product twice: two lines, each priced, titled and numbered', async () => {
    const product = await productAt(100);
    const { res, name } = await saveQuote([{ product, quantity: 1 }, { product, quantity: 3 }]);
    expect(res.status, await res.clone().text()).toBe(200);
    const quote = await savedQuote(name);
    expect((await linesOf(quote.id)).map((l) => [l.line_number, l.product_title, l.quantity, l.list_price, l.unit_price])).toEqual([
      [1, product.name, 1, 100, 100],
      [2, product.name, 3, 100, 100],
    ]);
    expect(quote.subtotal).toBe(400);
  });

  it('a line whose product has no active price in the book is refused by name, and nothing is saved', async () => {
    const [priced, missing] = [await productAt(100), await productAt(200)];
    const book = await verify.hooks.run('crm_price_book', 'insert', { name: `Batch Book ${++k}`, is_active: true }, { as: manager.token }) as Rec;
    await verify.hooks.run('crm_price_book_entry', 'insert', {
      crm_price_book: book.id, crm_product: priced.id, list_price: 80, is_active: true,
    }, { as: manager.token });
    const { res, name } = await saveQuote([{ product: priced }, { product: missing }, { product: priced }], { crm_price_book: book.id });
    const text = await res.clone().text();
    expect(res.status, text).toBe(400);
    expect(text).toContain('VALIDATION_FAILED');
    expect(text).toContain(`${book.name} has no active price for ${missing.name}. Add the product to ${book.name}, or choose another price book on the quote.`);
    // The refused line, among the operations of the request: the quote is the first.
    expect(JSON.parse(text).failedOperation).toEqual({ index: 2, object: 'crm_quote_line_item' });
    expect(await verify.rows('crm_quote', { name })).toHaveLength(0);
  });

  it('five more lines cost no more reads of products, books and prices', async () => {
    const products: Rec[] = [];
    for (let i = 0; i < 10; i += 1) products.push(await productAt(50));
    const engine = verify.kernel.getService<Rec>('objectql');
    const reads = async (count: number): Promise<Record<string, number>> => {
      const spies = [vi.spyOn(engine, 'find'), vi.spyOn(engine, 'findOne')];
      try {
        const { res } = await saveQuote(products.slice(0, count).map((product) => ({ product })));
        expect(res.status, await res.clone().text()).toBe(200);
        const of = (object: string) => spies.flatMap((s) => s.mock.calls).filter(([o]) => o === object).length;
        return { products: of('crm_product'), books: of('crm_price_book'), prices: of('crm_price_book_entry') };
      } finally {
        for (const s of spies) s.mockRestore();
      }
    };
    const five = await reads(5);
    expect(five.products, 'control: the reads are seen').toBeGreaterThan(0);
    expect(await reads(10)).toEqual(five);
  });
});

describe('one insert with lines of two quotes', () => {
  it('each quote prices from its own book, counts its own numbers on, and holds its own total', async () => {
    const product = await productAt(100);
    const book = await verify.hooks.run('crm_price_book', 'insert', { name: `Batch Book ${++k}`, is_active: true }, { as: manager.token }) as Rec;
    await verify.hooks.run('crm_price_book_entry', 'insert', {
      crm_price_book: book.id, crm_product: product.id, list_price: 80, is_active: true,
    }, { as: manager.token });
    const [a, b] = [await quoteOf(), await quoteOf({ crm_price_book: book.id })];
    await verify.hooks.run('crm_quote_line_item', 'insert', { crm_quote: a.id, crm_product: product.id, quantity: 1 }, { as: rep.token });

    const res = await insertLines([lineOp(a.id, product, { quantity: 2 }), lineOp(b.id, product), lineOp(a.id, product), lineOp(b.id, product, { quantity: 5 })]);
    expect(res.ok, await res.clone().text()).toBe(true);

    expect((await linesOf(a.id)).map((l) => [l.line_number, l.quantity, l.list_price])).toEqual([[1, 1, 100], [2, 2, 100], [3, 1, 100]]);
    expect((await linesOf(b.id)).map((l) => [l.line_number, l.quantity, l.list_price])).toEqual([[1, 1, 80], [2, 5, 80]]);
    expect((await verify.rows('crm_quote', { id: a.id }))[0]).toMatchObject({ subtotal: 400, total_price: 400 });
    expect((await verify.rows('crm_quote', { id: b.id }))[0]).toMatchObject({ subtotal: 480, total_price: 480 });
  });

  it('a settled quote among them refuses the save in the freeze\'s words, and the other quote gains no line', async () => {
    const product = await productAt(100);
    const open = await quoteOf();
    const [settled] = await verify.seed('crm_quote', [await quoteDoc({ status: 'expired', owner_id: rep.id })]);
    const res = await insertLines([lineOp(open.id, product), lineOp(settled!.id, product)]);
    const text = await res.clone().text();
    expect(res.status, text).toBe(409);
    expect(text).toContain('RECORD_LOCKED');
    expect(text).toContain(`Quote ${settled!.name} is Expired, so its line items can no longer be added, changed or removed.`);
    expect(await linesOf(open.id)).toHaveLength(0);
    expect(await linesOf(settled!.id)).toHaveLength(0);
  });
});
