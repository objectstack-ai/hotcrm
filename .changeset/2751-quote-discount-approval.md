---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

**Quotes: a discount above 30% now goes to a sales manager for approval (#2751).** Until now **Submit for Review** set a quote to *In Review* and nothing else: no approval request was opened, no manager's approvals Inbox held it, the quote's prices and lines stayed editable, and anyone who could edit it — its submitter included — could present it.

- **Who approves.** When a quote whose **Discount %**, or any one line's, is above 30% is submitted for review (or created already *In Review*), an approval request opens for the **Sales Managers**. The submitter is never one of the approvers; when nobody else holds the position, the request goes to the organization's administrators. A quote at or under 30% on its own discount and on every line opens no request and is presented as before.
- **While it waits.** The quote and its line items are locked: its discount, prices, lines and status cannot change, the last line included, and **Mark Presented**, **Reject** and **Revise** are refused. The submitter takes it back with **Recall** on the approval, which returns it to *Draft*.
- **The outcome.** Approved, the quote can be presented, for the discount the manager approved. Rejected or recalled, it goes back to *Draft*.
- **One gate on Presented.** A quote above 30% is moved to *Presented* only once a sales manager has approved at least its current discount — through **Mark Presented**, **Edit**, printing or the API alike. A discount deepened after the approval needs a new one: **Revise** the quote and submit it again.

Three read-only fields on the quote show where it stands, in all four languages: **Highest Line Discount %**, **Discount Approval** (Not Required, Pending, Approved, Rejected) and **Approved Discount %**. The new flow is **Quote Discount Approval**. The 30% line sits beside the 60% ceiling, which no approval unblocks.

**Existing quotes.** A quote already *Presented* is untouched. A quote sitting *In Review* when you upgrade has no request open: if it is above 30%, **Mark Presented** refuses it, and **Revise** then **Submit for Review** sends it for approval. No setup is needed; the approvers are whoever holds the Sales Manager position.

Metadata-impact: maintainer — any other change to who can see or change what: an over-30% quote can be presented only after a sales manager's approval, and the quote and its lines are locked while it waits; a hook changed: `quote.hook.ts` exempts the `max_line_discount` roll-up from its freeze of a settled quote, so deleting a settled quote with lines still works
