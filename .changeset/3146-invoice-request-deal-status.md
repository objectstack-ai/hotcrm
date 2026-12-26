---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

An invoice request is submitted only on a deal that stands (#3146, part of #3050). FROM: a request on a **Draft** order could be submitted and went into approval; submit only checked the amount against **Available to Request**. TO:

- A request that names an order is submitted only while the order is **Confirmed** or **Completed**. On a draft order (or one still in its own approval) it is refused: "The order is not confirmed yet, so the invoice request cannot be submitted. Confirm the order first." On a cancelled order: "The order is cancelled, so the invoice request cannot be submitted." Only the order's status counts, not its contract's.
- A request that names only a contract is submitted only while the contract is **Activated**, **Expired** or **Terminated**; before that: "The contract is not active yet, so the invoice request cannot be submitted." The amount stays limited by Available to Request.
- On submit and resubmit only, for everyone, administrators included, and for a request made from a payment plan step. A draft request is created and edited as before. Red reversal requests are not affected.
- Requests already in approval are not touched. If a request's order goes back to draft or is cancelled after the submit, the request's new **Order Check** reads **Order Not Confirmed** or **Order Cancelled**; nothing is rejected automatically, the approver decides. Confirmed again, the check clears.
