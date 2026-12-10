// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The opportunity's Pre-Discount Amount, for the sets that read deals and not
 * their product lines (hotcrm#2952).
 *
 * `crm_opportunity.pre_discount_amount` is a roll-up of the deal's line totals
 * (`src/revenue/extensions/opportunity-line-total.extension.ts`), and a roll-up
 * shows its sum to whoever reads the parent field, so lint reports a set that
 * reads the deal but not its lines (`security-rollup-source-unreadable`). The
 * figure is no news to these sets: until a quote is accepted it is the deal's
 * Amount, which each of them reads, and Amount is what it was before hotcrm#2945
 * moved a won deal to its accepted quote's net figure. So the row reads the
 * total and names the reason; the lines stay unread.
 *
 * `editable: true` grants no edit: the field is `readonly`, so the platform
 * drops it from a person's write, as it drops the quote's Line Items Total,
 * which no set declares. `editable: false` (the default) made the field gate
 * refuse the whole save with 403 when a form sent the unchanged figure back
 * (hotcrm#2960).
 */
export const PRE_DISCOUNT_AMOUNT_FIELDS = {
  'crm_opportunity.pre_discount_amount': {
    readable: true,
    editable: true,
    rollupSourceUnreadableReason: "The deal's line total before its quote's discount: the figure Amount shows until a quote is accepted, which this set reads; it reads the total, never the lines (hotcrm#2952).",
  },
} as const;
