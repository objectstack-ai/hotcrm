// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Revenue hook registrations. See `src/sales/objects/hooks.ts` for why these
 * are named re-exports rather than an assembled array, and why a `*.hook.ts`
 * lives beside the `*.object.ts` it names.
 */

export { default as opportunityLineItemHook } from './opportunity_line_item.hook';
export { default as priceBookHook } from './price_book.hook';
export { default as priceBookEntryHook } from './price_book_entry.hook';
export { default as productHook } from './product.hook';
export { default as quoteHook } from './quote.hook';
export { default as quoteApprovalHook } from './quote.approval.hook';
export { default as quoteRestoredLinkHook } from './quote.restored-link.hook';
export { default as quoteLineItemHook } from './quote_line_item.hook';
