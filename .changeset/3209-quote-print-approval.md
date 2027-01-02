---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Quotes (#3209, Part of #3205): **Print Quote** is not shown before the quote's approval, or its opportunity's, is through.

- FROM: anyone who could open a quote saw **Print Quote**, a Draft and a quote pending approval included. TO: the button is not shown on the quote's record page or in the quote list while the quote's opportunity needs its Large Deal Approval and does not have it, or while the quote needs its own approval and does not have it (never approved, pending, rejected, or changed beyond what was approved). When neither needs approval, or both are approved, it is there at every status, a Draft included. Administrators see the same.
- The quote's new **Print Status** says why, in the card's words: "The opportunity this quote belongs to must be approved before the quote can be printed." or "This quote must be approved before it can be printed." **Opportunity Awaiting Approval** shows the opportunity's side. Both are read-only.
- Print Status is judged on every change to the quote's price (its Discount %, its lines), its approval, its opportunity, and, through the new flow **Quotes Follow Their Opportunity's Approval for Printing**, on every change to the opportunity's Large Deal Approval, Approved Amount, open or closed state, or Amount against the 100,000 line (and any Amount change of a deal approved before Approved Amount existed). A bulk (predicate) update of a quote's price does not judge it again: the quote's next change on its own does. The rules are the quote approval's own: nothing about when a quote needs approval changes.
- Only the button is hidden, as ruled; the print service is unchanged.
- Existing data: a quote saved before this release has no Print Status and keeps its button until its price, its approval or its opportunity's approval next changes, unless its quote approval is pending: that quote does not show it. No data is rewritten on upgrade. Who can see or change what is unchanged.
- Every new label and sentence is in English, Simplified Chinese, Japanese and Spanish. The user docs and the in-app Revenue manual say so in every language.
