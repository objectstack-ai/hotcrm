// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { BatchHookContext, Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/** What both hooks refuse. */
const REFUSALS: Hook['refusals'] = {
  DUPLICATE_VALUE: {
    message: '{{book}} already has a price for {{product}}. A price book holds one entry per product: edit that entry instead.',
    status: 409,
    params: ['book', 'product'],
  },
};

/**
 * One entry per product per price book (REQ-0009, phase 1).
 *
 * A second entry for a product a book already prices is refused, naming the
 * book and the product, so the rep or manager who hit it knows which entry to
 * edit instead. Two hooks: one for the entries of an insert, all at once
 * (`batch: true`, so Add Products asks once and not once a product, #3109),
 * and one for an update that moves an entry to another book or product.
 *
 * The first looks twice, before and after the insert. Two runs of Add Products
 * on one book can both look before either has stored; the numbering of the
 * entries then makes the second insert wait for the first, and its look after
 * the insert finds the other's entries and takes its own back.
 *
 * Not a unique index: the platform's refusal for a broken index names the
 * columns, not the records, and the card asks for the book and the product by
 * name. No organization scope is needed, unlike `price_book_standard`: the
 * key is the book's id, and a book belongs to one organization.
 */
const priceBookEntryHook: Hook = {
  name: 'price_book_entry_unique',
  object: 'crm_price_book_entry',
  // ⛔ Keep `afterInsert`: it is the look that stops two runs at once from
  // pricing a product twice, and no index stands behind it. The test database
  // runs writers one after another, so only the case "a price stored between
  // the two looks" in `test/mass-add-one-write.test.ts` goes red without it.
  events: ['beforeInsert', 'afterInsert'],
  batch: true,
  priority: 200,
  description: 'Refuse a second entry for the same product in the same price book, naming both.',
  refusals: REFUSALS,
  handler: async (ctx: BatchHookContext<'crm_price_book_entry', 'beforeInsert' | 'afterInsert'>) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    // A reference arrives as an id, or expanded as `{ id }`.
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const added = ctx.records
      .map((record) => {
        const input = record.input as Record<string, unknown>;
        return { book: refId(input.crm_price_book), product: refId(input.crm_product), id: refId(record.result) };
      })
      .filter((entry) => entry.book && entry.product);
    if (added.length === 0) return;
    // Who else prices these products in these books, read once for all of them.
    const own = new Set(added.map((entry) => entry.id).filter(Boolean));
    const keyOf = (entryBook: unknown, entryProduct: unknown): string => [refId(entryBook), refId(entryProduct)].join('|');
    const stored = await api.object('crm_price_book_entry').find({
      where: {
        crm_price_book: { $in: [...new Set(added.map((entry) => entry.book))] },
        crm_product: { $in: [...new Set(added.map((entry) => entry.product))] },
      },
      fields: ['id', 'crm_price_book', 'crm_product'], top: 5000,
    });
    const taken = new Set(stored.filter((entry) => !own.has(refId(entry.id))).map((entry) => keyOf(entry.crm_price_book, entry.crm_product)));
    // The first one already priced, or named twice in this very insert.
    const again = added.find((entry) => {
      const key = keyOf(entry.book, entry.product);
      if (taken.has(key)) return true;
      taken.add(key);
      return false;
    });
    if (!again) return;
    const { book, product } = again;

    const [bookRow, productRow] = await Promise.all([
      api.object('crm_price_book').findOne({ where: { id: book }, fields: ['id', 'name'] }),
      api.object('crm_product').findOne({ where: { id: product }, fields: ['id', 'name'] }),
    ]);
    const bookName = typeof bookRow?.name === 'string' && bookRow.name.trim() !== '' ? bookRow.name : 'This price book';
    // The product as its record title names it: the name alone (#2369 row 10).
    const productName = typeof productRow?.name === 'string' && productRow.name.trim() !== '' ? productRow.name : 'this product';
    throw Object.assign(refuse(
      `${bookName} already has a price for ${productName}. A price book holds one entry per product: edit that entry instead.`,
      'DUPLICATE_VALUE',
      409,
    ), { params: { book: bookName, product: productName } });
  },
};

/** The same rule on an entry moved to another book or product. */
const priceBookEntryUpdateHook: Hook = {
  name: 'price_book_entry_unique_update',
  object: 'crm_price_book_entry',
  events: ['beforeUpdate'],
  priority: 200,
  description: 'Refuse moving an entry onto a product the price book already prices, naming both.',
  refusals: REFUSALS,
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    // A reference arrives as an id, or expanded as `{ id }`.
    function refId(value: unknown): string {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    }
    const { input, previous } = ctx;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const has = (key: string): boolean => Object.prototype.hasOwnProperty.call(input, key);
    if (!has('crm_price_book') && !has('crm_product')) return;

    const book = refId(has('crm_price_book') ? input.crm_price_book : previous?.crm_price_book);
    const product = refId(has('crm_product') ? input.crm_product : previous?.crm_product);
    if (!book || !product) return;
    const selfId = previous?.id ?? input.id;
    const twins = (await api.object('crm_price_book_entry').find({
      where: { crm_price_book: book, crm_product: product }, fields: ['id'], top: 2,
    })).filter((entry) => entry.id !== selfId);
    if (twins.length === 0) return;

    const [bookRow, productRow] = await Promise.all([
      api.object('crm_price_book').findOne({ where: { id: book }, fields: ['id', 'name'] }),
      api.object('crm_product').findOne({ where: { id: product }, fields: ['id', 'name'] }),
    ]);
    const bookName = typeof bookRow?.name === 'string' && bookRow.name.trim() !== '' ? bookRow.name : 'This price book';
    // The product as its record title names it: the name alone (#2369 row 10).
    const productName = typeof productRow?.name === 'string' && productRow.name.trim() !== '' ? productRow.name : 'this product';
    throw Object.assign(refuse(
      `${bookName} already has a price for ${productName}. A price book holds one entry per product: edit that entry instead.`,
      'DUPLICATE_VALUE',
      409,
    ), { params: { book: bookName, product: productName } });
  },
};

export default [priceBookEntryHook, priceBookEntryUpdateHook];
