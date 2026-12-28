---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Paper invoice voiding (#3141): a **Void** button, stricter void rules, and no invoice deletes for Accounts Receivable.

- **Void** on an **Issued** paper invoice (under the record page's **More**), for Accounts Receivable and the Finance Controller, with no approval. Its dialog takes the **Void Reason**, the **Void Date** and **All Copies Recovered**; voided, the invoice leaves **Invoiced** and the order's and contract's **Uninvoiced** is restored. E-invoices, and invoices in red reversal or red-reversed, offer no **Void**.
- **The void date** must lie in the issue month, on or after the **Issue Date** and no later than today. Before, a back-dated void date let an invoice from an earlier month be voided.
- **The void is registered in the issue month.** In the month after, only the **Finance Controller** may register it, entering a **Late Registration Reason** and ticking **Voided for Tax in the Issue Month** (two new fields); Accounts Receivable is refused. Later than that, nobody voids it: it is red-reversed. A typed edit and an imported row are held to the same rule; **Invoice Import (CSV)** gains the two columns.
- **A voided invoice stays voided**: only an administrator can set it back to **Issued**.
- **Permission change:** the **Accounts Receivable** permission set (`ar_accountant`) no longer deletes invoices, and no longer holds **Modify All** on them (which carries delete). It still creates, reads and edits every invoice, through its read on every account.
