---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

A deal won by accepting a quote is won at the quote's net amount (#2945).

- **Accepting a quote sets the opportunity's Amount to what it was sold for.** The amount becomes the accepted quote's Subtotal less its Discount Amount; tax and shipping are left out, so it is not the quote's Total Price. Before, the deal closed at the pre-discount line total: a 1,250,000 quote at 25% off closed its deal at 1,250,000 while its order and contract carried 937,500. Now the deal is won at 937,500. Every won figure that reads the amount follows: the dashboards, forecasts, campaign revenue and the billing hand-off.
- **The pre-discount figure stays visible** as the deal's **Pre-Discount Amount** (#2952), so the discount given can still be read.
- **The large-deal won alert reads the net amount.** A deal its discount brings under the alert line sends no alert. The large-deal approval is unchanged: it is decided before the deal is won, on the amount before any quote discount, and the sharing rules for large deals only cover open deals.
- A deal closed by hand keeps the amount it had, and a line written to a won deal never puts the line total back into its amount. A deal that needed no large-deal approval (its amount was under the line) but whose quote nets at or over the line is still won by the acceptance, at the amount it had.

**Upgrading an existing database.** After the steps for #2952, switch on the new packaged flow **Won Deals Take Their Accepted Quote's Net Amount**, which ships switched off, let it run once (it runs on the hour, and needs scheduled work on for the deployment), then switch it off (`docs/MAINTENANCE.md` §3.8). It gives each Closed Won deal its one accepted quote's net amount; a deal with two accepted quotes is left as it is. Past forecast snapshots are not recomputed.
