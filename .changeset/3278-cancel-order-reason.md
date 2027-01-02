---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Cancelling an order needs a reason, is refused while the order has an invoice that still counts, and tells Accounts Receivable (#3278).

FROM: **Cancel Order** was one click. No reason was asked, an order with issued invoices could be cancelled while the invoices stood, and nobody in finance was told.

TO:
- **Reason.** Cancel Order asks for a **Cancellation Reason**. It shows on the cancelled order and stays in its history. An import or an API call that cancels an order must carry it too, in `cancel_reason`; without one, or with blank spaces only, the save is refused.
- **Invoices.** With the Order to Cash module on, an order with an issued invoice, or one whose red reversal is not registered yet, cannot be cancelled. The message names the amount. Request the red reversal, or have finance void the invoice, then cancel the order. An invoice the person cannot open counts too.
- **Notice.** When a Confirmed order is cancelled, everyone in Accounts Receivable gets a notice in the app with the order, the customer, the reason, who cancelled it, the amount received and the invoice requests still open. Neither the money nor the requests stop the cancel. Cancelling a Draft sends none. The new automation is **Order Cancelled Notice**.

Orders cancelled before this version need no reason and can still be opened and edited.

**Before you upgrade**: if another system cancels orders in HotCRM, have it send `cancel_reason` with the status, and expect a refusal for an order that is still invoiced.
