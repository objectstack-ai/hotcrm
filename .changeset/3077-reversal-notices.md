---
"hotcrm": minor
---

Order to Cash: who is told about a red reversal request (#3077, part of the invoicing design #3050), as invoice requests tell (#3060).

- **Approved** — everyone holding Accounts Receivable in the request's organization is told in the inbox which invoice and the amount to reverse; the request waits in their **Reversals to Register** list (`crm.invoice_reversal_approved`).
- **Rejected** at any level — the requester is told, with the comment the approver gave (`crm.invoice_reversal_rejected`).
- **Registered** — when finance registers the red invoice with **Register Red Reversal**, the requester is told the original invoice is **Red Reversed**, with the red invoice's number (`crm.invoice_reversal_registered`, new flow `invoice_reversal_registered_notice`).
- A request the requester recalls tells nobody. Four locales each; no permission or sharing change.
