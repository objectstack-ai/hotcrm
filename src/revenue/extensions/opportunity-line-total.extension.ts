// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { Field } from '@objectstack/spec/data';

/**
 * The opportunity's Pre-Discount Amount (hotcrm#2952, with the maintainer's
 * ruling on hotcrm#2945, 2026-12-06: 「按综合建议裁决」).
 *
 * A `sum` roll-up of the deal's product lines' stored `total_price`: each
 * line's quantity × sales price less the line's own discount, before any
 * discount the deal's quote takes off the whole. Declaring it is what gives
 * the deal's line table its 合计, under the Total column
 * (objectstack#39800, ruled 7449202435).
 *
 * ⛔ Never `amount`. When a quote is accepted, `amount` becomes what the deal
 * was won at, the quote's subtotal less its discount (hotcrm#2945); a roll-up
 * on `amount` would be recomputed from the lines on the next line write and
 * put the pre-discount figure back. This field keeps the pre-discount figure
 * beside it, so the discount given stays readable after the deal is won.
 *
 * It is this module's, added through `objectExtensions` (ADR-0130 D5), because
 * the lines are: the app package's build knows no line object, and with the
 * quote-and-product module disabled a deal has no lines to total.
 *
 * A deal with no lines holds no line total; its amount is typed.
 *
 * The runtime applies one extension of an object per package, so these fields
 * ride the module's one `crm_opportunity` entry, in `record-tabs.extension.ts`.
 */
export const OpportunityLineTotalFields = {
  pre_discount_amount: Field.summary({
    label: 'Pre-Discount Amount',
    group: 'financials',
    scale: 2,
    readonly: true,
    currencyConfig: { currencyMode: 'dynamic' },
    // The help says what moves Amount from the quote side (hotcrm#3027, ruled
    // A): this module's own field, so the sentences leave with the module.
    description: "The sum of this opportunity's product line totals, before the discount its quote takes off the whole. A quote's line items and Subtotal stay on the quote: they are not copied back to this opportunity. Accepting a quote sets Amount to the quote's Subtotal less its Discount Amount. To accept a quote whose Subtotal is 100,000 or more, first raise Amount to that Subtotal, if it is lower, and save this opportunity: that save sends it for Large Deal Approval.",
    summaryOperations: {
      object: 'crm_opportunity_line_item',
      field: 'total_price',
      function: 'sum',
      relationshipField: 'crm_opportunity',
    },
  }),
};
