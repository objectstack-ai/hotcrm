// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The demo's accepted quote, named as its order's Source Quote (hotcrm#2558,
 * hotcrm#2668).
 *
 * `crm_sales_order` is the app package's and its seed rows are authored there
 * (`src/sales/data/sales_order.seed.ts`), but `crm_quote` on the order is this
 * module's field (`../extensions/sales-order-quote.extension.ts`): disabled,
 * the module takes the field with it, so the app-package row may not name it.
 * This module therefore writes the link itself, onto the order the app package
 * already seeded:
 *
 * - `mode: 'update'` with the order's name as its key: the loader finds the
 *   Acme order and sets one column on it, and it never inserts an order (a
 *   key that matches nothing writes nothing).
 * - The object is the order with this module's extension merged in, so the
 *   loader reads `crm_quote` as the lookup it is and resolves the quote's name
 *   to its id (the merge is what `defineSeed` checks the record against).
 * - It loads after the quotes because of the seed loader, not because of its
 *   place in `CrmSeedData`. The loader sorts datasets by object dependency,
 *   and this dataset's object carries the `crm_quote` lookup, so quotes come
 *   first. Within one object it keeps registration order. If that order is
 *   reversed, `test/seed-locale-twins.test.ts` (the #2668 case) goes red in
 *   both stories.
 * - The revenue stack is handed the app package's object names
 *   (`artifactObjects`), without which `defineStack` refuses a dataset on an
 *   object this package does not define.
 *
 * Only the renewal is linked: Globex's order was placed without a quote, and
 * Initech's is typed by hand (see the order seed's header).
 */
import { defineSeed } from '@objectstack/spec/data';
import { SalesOrder } from '../../sales/objects/sales_order.object';
import { SalesOrderQuoteExtensions } from '../extensions/sales-order-quote.extension';
import { SEED_EN_LOCALES } from '../../sales/data/_locale';

/** The order as this module sees it: the app package's fields and this module's Source Quote. */
const SalesOrderWithQuote = {
  ...SalesOrder,
  fields: { ...SalesOrder.fields, ...SalesOrderQuoteExtensions[0]!.fields },
};

export const salesOrderQuoteLinks = defineSeed(SalesOrderWithQuote, {
  mode: 'update',
  locale: SEED_EN_LOCALES,
  externalId: 'name',
  records: [
    { name: 'Acme Annual Renewal 2025 Order', crm_quote: 'Acme Annual Renewal 2025 Quote' },
  ],
});
