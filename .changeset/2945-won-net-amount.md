---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

A deal won by accepting a quote is won at the quote's net amount (#2945).

- **Accepting a quote sets the opportunity's Amount to what it was sold for.** The amount becomes the accepted quote's Subtotal less its Discount Amount; tax and shipping are left out, so it is not the quote's Total Price. Before, the deal closed at the pre-discount line total: a 1,250,000 quote at 25% off closed its deal at 1,250,000 while its order and contract carried 937,500. Now the deal is won at 937,500. Every won figure that reads the amount follows: the dashboards, forecasts, campaign revenue and the billing hand-off.
- **The pre-discount figure stays visible** as the deal's **Pre-Discount Amount** (#2952), so the discount given can still be read.
- **The large-deal won alert reads the net amount.** A deal its discount brings under the alert line sends no alert. The sharing rules for large deals only cover open deals and are unchanged.
- **A quote priced over the large-deal line needs its deal approved before it can be accepted.** Accepting a quote is now judged on the larger of the deal's amount and the quote's Subtotal, both before the quote's discount. A deal of 25,000 whose quote's Subtotal is 120,000 cannot have the quote accepted until the deal is approved as a large deal, and a deal approved at 150,000 (its Approved Amount) cannot accept a quote whose Subtotal is 600,000 until it is approved again at that figure: the refusal tells the rep to bring the deal's amount up to the quote's and save it, which sends it for approval. Before, such a quote was accepted and the deal won without that approval.
- A deal closed by hand keeps the amount it had, and a line written to a won deal never puts the line total back into its amount.

**Upgrading an existing database.** After the steps for #2952, switch on the new packaged flow **Won Deals Take Their Accepted Quote's Net Amount**, which ships switched off, let it run once (it runs on the hour, and needs scheduled work on for the deployment), then switch it off (`docs/MAINTENANCE.md` §3.8). It gives each deal its quote's acceptance won (Win Reason *Quote Accepted*) its one accepted quote's net amount, and writes only the deals not already at it. A deal closed by hand, or whose rep had recorded a win reason before the quote was accepted, keeps its amount, and so does a deal with two accepted quotes; `docs/MAINTENANCE.md` §3.8 says how to find them, and gives the path for an isolated tenancy, where the shipped flow does not run. Past forecast snapshots are not recomputed.
