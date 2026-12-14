---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Line amounts are stored, and the quote and the opportunity total them (#2952).

- **A line's Total is saved with the line.** On opportunity lines, quote lines and order lines, **Total** (quantity × sales price, less the line discount, to the cent) is now computed when the line is saved and stored, instead of being worked out each time it is read. A quote's Subtotal, an order's Subtotal and an open deal's Amount now add the lines' Totals as shown, each to the cent, so a line with a fraction of a cent can move them by a cent the next time a line is saved. It still cannot be typed. The quote line and the order line no longer carry a separate **Subtotal** field, which always showed the same figure as Total.
- **The quote's line table adds up Total.** A new **Line Items Total** in the quote's Pricing section is the sum of its line totals, and the line table's totals row shows it under the Total column. While a quote has lines it equals the Subtotal. A quote with no lines has none, and its Subtotal is typed or taken from the opportunity as before.
- **The opportunity's line table adds up Total, as Pre-Discount Amount.** A new **Pre-Discount Amount** in the opportunity's Financials section is the sum of its line totals, before any discount its quote takes off the whole, and the line table's totals row shows it under the Total column. **Amount** is unchanged by this release: it is still the sum of the lines on an open deal, and a closed deal keeps it.
- With ObjectStack's rule that a line table totals only the columns its record declares a total for (objectstack#39800), Sales Price is no longer totalled. Until the pinned ObjectStack carries that rule, the table also totals Sales Price.

**Upgrading an existing database.** Run two platform commands once after the upgrade, lines first, and **before anyone works in the upgraded app** (`docs/MAINTENANCE.md` §3.7):

1. `os migrate stored-expressions --object crm_opportunity_line_item --object crm_quote_line_item --object crm_sales_order_line --apply` fills each line's Total.
2. `os migrate summary-nulls --object crm_quote --object crm_opportunity --apply` fills Line Items Total and Pre-Discount Amount.

Until both have run, a line saved before the upgrade has no Total wherever it is read: on screen, on the printed quote, and in the billing hand-off sent when a deal is won, which then gives billing lines with no total. The first command saves each line, so it also recalculates an open deal's Amount, the Subtotal of a quote that is not Accepted or Expired, and a Draft order's Subtotal from the same lines; they keep their value except where a line had a fraction of a cent. It leaves a closed deal's Amount, an Accepted or Expired quote's Subtotal, and a Confirmed, Completed or Cancelled order's Subtotal and Total Price as they were (#2960). A fresh install needs neither.

A report, list view or integration that reads `subtotal` on a quote line or an order line reads `total_price` instead: the two always held the same value.
