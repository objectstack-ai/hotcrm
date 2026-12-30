---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Quotes (#3207, #3208): a quote is approved by its discount against the list price and by what it is above the opportunity's approved amount.

- FROM: a quote went to a sales manager only when its own Discount % or one line's was above 30%, and a large quote on a deal under the line was refused at Accept until the deal's Amount was raised to the quote's and approved again. TO: **Submit for Review** judges the quote and sends it to the **Quote Approval** when any of three reasons holds: the discount is over 30% against the product's List Price; the discount cannot be judged (no lines, or a product with no list price); the Subtotal is 100,000 or more and above the opportunity's approved amount (0 when the deal is not approved). A quote needing none says so, and **Discount Approval** reads Not Required.
- The discount is the deepest line's, judged on the price the customer pays: the Unit Price less the line's Discount % and the quote's Discount %, against the list price. A unit price at 65% of list is 35%; 20% on the line plus 20% on the quote is 36%; exactly 30% needs no approval; above list is no discount. It is the order approval's algorithm.
- The quote shows **Approval Reason**, **Approval Amount**, **Effective Discount %**, **Opportunity Approved Amount**, **Approved Subtotal** and **Submitted By**. A sales manager's own quote goes to their manager, and above 500,000 a sales director approves after the first level. The quote and its lines stay locked while it waits.
- A quote that needs approval and has none is refused at Presented and at Accepted, with "This quote must be approved before it can be presented to the customer."; one raised above what was approved, even while Presented, is refused with "The quote's amount or discount is above what was approved. Submit it for review again.". The `discount_approval_before_presented` validation is replaced by this check. Presented quotes can now be revised back to Draft.
- Accepting an approved quote closes its opportunity won at the quote's net amount without approving the deal again, even when that is above the deal's Approved Amount. A deal of 100,000 or more still needs its Large Deal Approval before its quote is accepted.
- Every new message and label is in English, Simplified Chinese, Japanese and Spanish, with the card's Chinese wording.
- Existing data: a quote discount approval already pending finishes on the steps it was opened with, stays locked until it is decided, and its result stands. A quote already Presented is judged when it is accepted: one that needs approval is revised and submitted. Who can see or change what is unchanged.
- The user docs and the in-app Revenue manuals say so in every language.
