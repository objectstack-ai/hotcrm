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

describe('a save of many lines', () => {
  it('two hundred and ten lines from one price book: every line takes the book\'s price', async () => {
    // The book's entries are read once for all lines of the save; none may be left out.
    const products: Rec[] = await verify.seed('crm_product', Array.from({ length: 210 }, () => ({
      name: `Batch Product ${++k}`, product_code: `BT-${k}`, is_active: true, list_price: 1_000,
    })));
    const book = await verify.hooks.run('crm_price_book', 'insert', { name: `Batch Book ${++k}`, is_active: true }, { as: manager.token }) as Rec;
    await verify.seed('crm_price_book_entry', products.map((p, i) => ({ crm_price_book: book.id, crm_product: p.id, list_price: i + 1, is_active: true })));
    const { res, name } = await saveQuote(products.map((product) => ({ product })), { crm_price_book: book.id });
    expect(res.status, await res.clone().text()).toBe(200);
    const quote = await savedQuote(name);
    const priceOf = new Map(products.map((p, i) => [p.id, i + 1]));
    const lines = await linesOf(quote.id);
    expect(lines).toHaveLength(210);
    expect(lines.filter((l) => l.list_price !== priceOf.get(l.crm_product)).map((l) => l.line_number)).toEqual([]);
    expect(quote.subtotal).toBe((210 * 211) / 2);
  }, 120_000);

  it('a product with two active prices in the book does not cost another product its price', async () => {
    // `price_book_entry_unique` is a hook check, not an index: rows written
    // around it can hold two active entries for one product. The read capped
    // at books × products then returns both, and B's only entry falls past
    // the cap; B must still take its price, as it did when lines were priced
    // one at a time.
    const [a, b, moved] = [await productAt(1_000), await productAt(1_000), await productAt(1_000)];
    const book = await verify.hooks.run('crm_price_book', 'insert', { name: `Batch Book ${++k}`, is_active: true }, { as: manager.token }) as Rec;
    // The read comes back in id order: A's two entries sort ahead of B's one.
    await verify.seed('crm_price_book_entry', [
      { id: `000-dup-${++k}-1`, crm_price_book: book.id, crm_product: a.id, list_price: 70, is_active: true },
      { id: `000-dup-${k}-2`, crm_price_book: book.id, crm_product: moved.id, list_price: 70, is_active: true },
      { id: `zzz-only-${k}`, crm_price_book: book.id, crm_product: b.id, list_price: 30, is_active: true },
    ]);
    // The hook reads a list as a whole since #3109, so the second entry reaches
    // A below the hooks, as a row stored before the rule did.
    await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_price_book_entry')
      .update('crm_price_book_entry', `000-dup-${k}-2`, { crm_product: a.id });
    const entries = await verify.rows('crm_price_book_entry', { crm_price_book: book.id });
    expect(entries.map((e: Rec) => e.crm_product).sort(), 'control: the duplicate is there').toEqual([a.id, a.id, b.id].sort());
    const { res, name } = await saveQuote([{ product: a }, { product: b }], { crm_price_book: book.id });
    expect(res.status, await res.clone().text()).toBe(200);
    const quote = await savedQuote(name);
    expect((await linesOf(quote.id)).map((l) => [l.crm_product, l.list_price])).toEqual([[a.id, 70], [b.id, 30]]);
    expect(quote.subtotal).toBe(100);
  });
});

describe('an import of lines with one bad row', () => {
  it('the other rows are imported and the bad one is reported in the price fill\'s words, as before the batch', async () => {
    // Measured on main before hotcrm#3175 and on this branch, the same: the
    // platform's import stores row by row when a batch is refused, so one
    // unpriced line does not keep the good ones out. A `createMany` stays one
    // write, all or nothing, as it was.
    const [priced, missing] = [await productAt(100), await productAt(200)];
    const book = await verify.hooks.run('crm_price_book', 'insert', { name: `Batch Book ${++k}`, is_active: true }, { as: manager.token }) as Rec;
    await verify.hooks.run('crm_price_book_entry', 'insert', {
      crm_price_book: book.id, crm_product: priced.id, list_price: 80, is_active: true,
    }, { as: manager.token });
    const quote = await quoteOf({ crm_price_book: book.id });
    const rows = [priced, missing, priced].map((p, i) => ({ crm_quote: quote.id, crm_product: p.id, quantity: i + 1 }));
    const res = await verify.apiAs(rep.token, 'POST', '/data/crm_quote_line_item/import', { format: 'json', rows }) as Response;
    expect(res.status, await res.clone().text()).toBe(200);
    const body = await res.json() as Rec;
    expect((body.results as Rec[]).map((r) => [r.row, r.ok])).toEqual([[1, true], [2, false], [3, true]]);
    expect((body.results as Rec[])[1]!.error).toBe(`${book.name} has no active price for ${missing.name}. Add the product to ${book.name}, or choose another price book on the quote.`);
    expect((await linesOf(quote.id)).map((l) => [l.line_number, l.quantity, l.list_price])).toEqual([[1, 1, 80], [2, 3, 80]]);
    expect((await savedQuote(quote.name)).subtotal).toBe(320);

    const all = await insertLines(rows.map((data) => ({ object: 'crm_quote_line_item', action: 'create' as const, data })));
    expect(all.status, await all.clone().text()).toBe(400);
    expect(await linesOf(quote.id)).toHaveLength(2);
  });
});

describe('the approvals read what a batch save wrote (hotcrm#3206, #3207)', () => {
  let account = '';
  let contact = '';
  beforeAll(async () => {
    const [a] = await verify.seed('crm_account', [{ name: `Batch Approval Co ${++k}`, owner_id: rep.id, approval_status: 'approved' }]);
    account = String(a!.id);
    const [c] = await verify.seed('crm_contact', [{ first_name: 'Bea', last_name: 'Batch', crm_account: account, owner_id: rep.id }]);
    contact = String(c!.id);
  });
  /** A rep's deal at `amount`, approved for `approved` when given. */
  const dealAt = async (amount: number, approved?: number): Promise<string> => String((await verify.seed('crm_opportunity', [{
    name: `Batch Deal ${++k}`, stage: approved === undefined ? 'qualification' : 'proposal', amount,
    close_date: '2030-06-30', crm_account: account, owner_id: rep.id, primary_contact: contact,
    ...(approved === undefined ? {} : { approval_status: 'approved', approved_amount: approved }),
  }]))[0]!.id);
  const patchQuote = async (id: string, doc: Rec): Promise<{ status: number; body: Rec }> => {
    const res = await verify.apiAs(rep.token, 'PATCH', `/data/crm_quote/${id}`, doc) as Response;
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
  };
  /** A quote and its lines in one request, then submitted for review. */
  const submitted = async (lines: Array<{ product: Rec } & Rec>, over: Rec = {}): Promise<{ quote: Rec; submit: { status: number; body: Rec } }> => {
    const { res, name } = await saveQuote(lines, { crm_account: account, crm_contact: contact, ...over });
    expect(res.status, await res.clone().text()).toBe(200);
    const { id } = await savedQuote(name);
    const submit = await patchQuote(id, { status: 'in_review' });
    return { quote: await savedQuote(name), submit };
  };

  it('a line over 30% off its list price asks for approval; one within it does not', async () => {
    const product = await productAt(1_000);
    const deep = await submitted([{ product, unit_price: 600 }, { product }]);
    expect(deep.submit.status, JSON.stringify(deep.submit.body)).toBe(200);
    expect(deep.quote).toMatchObject({ subtotal: 1_600, approval_reason: ['discount_over'], approval_amount: 1_600, approval_discount: 40 });
    const shallow = await submitted([{ product, unit_price: 750 }, { product }]);
    expect(shallow.submit.status, JSON.stringify(shallow.submit.body)).toBe(200);
    expect(shallow.quote).toMatchObject({ subtotal: 1_750, approval_reason: [], approval_discount: 25 });
    expect(shallow.quote.approval_amount ?? null).toBeNull();
  }, 60_000);

  it('the subtotal is held against the opportunity\'s approved amount, and a large deal not approved stops the review', async () => {
    const product = await productAt(60_000);
    const lines = [{ product }, { product }];
    const over = await submitted(lines, { crm_opportunity: await dealAt(100_000, 100_000) });
    expect(over.quote).toMatchObject({ subtotal: 120_000, approval_reason: ['over_approved_amount'], approval_amount: 120_000, opportunity_approved_amount: 100_000 });
    const within = await submitted(lines, { crm_opportunity: await dealAt(150_000, 150_000) });
    expect(within.quote).toMatchObject({ subtotal: 120_000, approval_reason: [], opportunity_approved_amount: 150_000 });
    const unapproved = await submitted(lines, { crm_opportunity: await dealAt(200_000) });
    expect(unapproved.submit.status, JSON.stringify(unapproved.submit.body)).toBe(409);
    expect(JSON.stringify(unapproved.submit.body)).toContain('The opportunity this quote belongs to must be approved before the quote can be submitted for review.');
    expect(unapproved.quote.status).toBe('draft');
  }, 60_000);

  it('Print Status is judged on the save that brings the lines, once, whatever their number (hotcrm#3209)', async () => {
    // Every judged quote write reads the quote's lines and its opportunity
    // (`quote_approval_status`); the lines of a save reach the quote in one
    // write, so that happens once a save, not once a line.
    const product = await productAt(1_000);
    const engine = verify.kernel.getService<Rec>('objectql');
    const saved = async (count: number, deep: boolean): Promise<{ print: unknown; quoteWrites: number }> => {
      const update = vi.spyOn(engine, 'update');
      try {
        const lines = Array.from({ length: count }, (_, i) => ({ product, ...(deep && i === 0 ? { unit_price: 500 } : {}) }));
        const { res, name } = await saveQuote(lines, { crm_account: account, crm_contact: contact, crm_opportunity: await dealAt(50_000) });
        expect(res.status, await res.clone().text()).toBe(200);
        return { print: (await savedQuote(name)).print_status, quoteWrites: update.mock.calls.filter(([o]) => o === 'crm_quote').length };
      } finally {
        update.mockRestore();
      }
    };
    expect(await saved(5, false)).toEqual({ print: 'printable', quoteWrites: 1 });
    expect(await saved(10, false)).toEqual({ print: 'printable', quoteWrites: 1 });
    // A line at half its list price: the quote needs its approval before it is printed.
    expect(await saved(10, true)).toEqual({ print: 'quote_unapproved', quoteWrites: 1 });
  }, 60_000);

  it('lines added in one insert to a Presented quote may not take it past what it was cleared for', async () => {
    const product = await productAt(1_000);
    const { quote, submit } = await submitted([{ product }]);
    expect(submit.status, JSON.stringify(submit.body)).toBe(200);
    const presented = await patchQuote(quote.id, { status: 'presented' });
    expect(presented.status, JSON.stringify(presented.body)).toBe(200);
    const big = await productAt(150_000);
    const res = await insertLines([lineOp(quote.id, big), lineOp(quote.id, product)]);
    const text = await res.clone().text();
    expect(res.status, text).toBe(409);
    expect(JSON.parse(text)).toMatchObject({ code: 'RECORD_LOCKED', error: 'This quote must be approved before it can be presented to the customer.' });
    expect(await linesOf(quote.id)).toHaveLength(1);
    expect(await savedQuote(quote.name)).toMatchObject({ status: 'presented', subtotal: 1_000 });
  }, 60_000);
});
