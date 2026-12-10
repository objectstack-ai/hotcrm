---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Settled orders keep their totals, and three smaller fixes (#2960).

- **A Confirmed, Completed or Cancelled order keeps its Subtotal and Total Price when the system re-saves its lines.** The order now does what the quote already did for an Accepted or Expired quote. An upgrade's line re-save (`os migrate stored-expressions`, see the line-amount notes in this release), an import or an integration writing an order's lines without a person no longer recalculates a settled order's totals from them, so a line with a fraction of a cent cannot move them by a cent. A Draft order still follows its lines, and an order sent Back to Draft follows them again from its next line change.
- **Saving an opportunity that sends Pre-Discount Amount back no longer fails.** A save that carried the read-only Pre-Discount Amount, even unchanged, was refused whole with a permission error. Now the field is dropped from the save and the rest is kept, as the quote's Line Items Total always was. Nobody can change the figure: it is still the sum of the deal's lines.
- **Accepting a quote over the large-deal line is checked even when the deal's Amount cannot be read.** An Amount that came back empty to the acceptance check let a quote over the line through, where a zero Amount was refused. Both are now judged as 0.
- **The won-amount backfill past 20,000 deals.** Running the flow again does not reach the deals after the first 20,000. `docs/MAINTENANCE.md` §3.8 now gives the way through: copies of the flow, each narrowed to a Close Date range.
