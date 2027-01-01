---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Order to Cash (#3249): an invoice request's **Contract** picker lists only the contracts it can be submitted on.

- FROM: the **Contract** picker on an invoice request listed every contract of the account, Draft, In Approval and Pending Signature ones included, and a request on one of them was refused only when it was submitted ("The contract is not active yet"). TO: it lists only the account's **Activated**, **Expired** and **Terminated** contracts, the same statuses the submit accepts; Expired and Terminated stay listed because they may still have invoicing left.
- The picker narrows the choice only. The contract that choosing an order fills in is still filled and saved whatever its status, and an existing request on a contract the picker no longer lists still opens with it and still saves an edit. Who can see or change what is unchanged. The contract pickers on invoices, payment plans and payments are unchanged.
- The user docs and the in-app Order to Cash manual say so in every language.
