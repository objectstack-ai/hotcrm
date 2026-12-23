---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Invoicing (#3054, part of #3050): sales asks finance for an invoice with an **Invoice Request**.

- **Invoice Request** — a new tab on the account, the order and the contract, and a new **Invoice Requests** group in Order to Cash. A request names its account and an order or a contract; choosing the order fills the account and the contract. No request is created for an account that is Pending or Rejected in account approval.
- **Lines** — item, specification, quantity, unit price (tax included) and tax rate; several rates on one request. Amount = quantity × unit price and Tax = amount ÷ (1 + rate) × rate, rounded to the cent on each line; the request's Amount and Tax add up the lines. **Copy from Order Lines** fills the lines from the order at the rate you enter.
- **Billing details** — a request takes the account's Default Billing Info, or another enabled one of the account; its details are copied onto the request, may be corrected until it is submitted, and are frozen from submission. **Billing Check** (and a red or amber row in finance's list) shows when the details differ from the Billing Info or it is not Verified.
- **Statuses** — Draft, In Approval, To Invoice, Partly Invoiced, Invoiced, Rejected, Withdrawn and Cancelled. The requester submits, withdraws and cancels; only finance cancels a request that is To Invoice (with a reason) and marks **Invoicing Complete**. The approval itself and the per-account limit arrive with later invoicing changes: until then no request leaves In Approval except by being withdrawn.
- **Lists** — My Invoice Requests, Awaiting My Approval, and To Invoice for finance. Sales (reps and managers) create and edit requests on the accounts they can edit, sales leadership reads them, finance (Accounts Receivable, Finance Controller) reads and works every request but creates none, and no request is deleted.
