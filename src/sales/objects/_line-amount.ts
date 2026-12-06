// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { F } from '@objectstack/spec';

/**
 * A line's amount, authored once (hotcrm#2952): quantity × sales price, less
 * the line's own discount.
 *
 * Three line objects store it as their `total_price` — the opportunity line
 * and the quote line (`src/revenue`) and the order line (here). It lives in the
 * app package because two packages need it, and a module imports along its
 * edge into sales (AGENTS.md, rule 2 of the layout).
 *
 * It is a STORED computed field, not a `formula` (objectstack#39800, ruled
 * 7449202435): the engine computes the expression on every insert and update,
 * from the stored line merged with the change, so a value a client sends never
 * stands. A formula is computed on read and stored nowhere, and a roll-up
 * cannot sum it: the engine refuses `sum` over a formula field. Stored, the
 * quote's and the opportunity's `sum` roll-ups total it, and a line grid's
 * totals row shows 合计 under it.
 *
 * Every read is `has()`-guarded and cast to `double`, so a line with no
 * discount (or a row written before a field existed) computes rather than
 * aborts, and an integer quantity times a decimal price is one CEL type.
 * Rounded to the cent, as a line on a document is: the line table's 合计 adds
 * the stored values, and the parents' hooks (`quote_total_rollup`,
 * `opportunity_amount_rollup`, `sales_order_total_rollup`) round each line the
 * same way before they sum, so the 合计 equals the Subtotal to the cent (two
 * lines of 1 × 10.01 at 50% are 5.01 each and 10.02 together, not 10.01).
 * `round` is half away from zero on the product × 100, as JavaScript's
 * `Math.round` the hooks use (the products here are never negative).
 *
 * ⛔ Not a second copy anywhere: the line objects declare no other field with
 * this expression (the line `subtotal` formulas were removed with #2952).
 */
export const LINE_AMOUNT_EXPRESSION = F`double(round((has(record.quantity) && record.quantity != null ? double(record.quantity) : 0.0) * (has(record.unit_price) && record.unit_price != null ? double(record.unit_price) : 0.0) * (1.0 - (has(record.discount) && record.discount != null ? double(record.discount) : 0.0) / 100.0) * 100.0)) / 100.0`;
