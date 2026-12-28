---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Orders: deleting the quote, opportunity or contact an order came from works whether or not the order carries a contract (#3107).

- **FROM → TO.** FROM: a sales manager or an administrator could delete the quote, opportunity or contact of an order without a contract, but on an order with one the delete was refused with an English sentence about validation rules. TO: the delete goes through in both cases, on a Draft, Confirmed, Completed or Cancelled order. The order stays as it is, and only its **Source Quote**, **Opportunity** or **Contact** is emptied. Restoring the deleted record from the recycle bin fills the link again; as before, an opportunity that an Accepted, Rejected or Expired quote names is not restored, because that quote is locked.
- **Unchanged.** An order In Approval is locked, so the delete is still refused until its approval is over. An order still carries only a contract of its own account. Sales reps cannot delete quotes, opportunities or contacts, as before.
- The Import & Export page says, in all three languages, what a contact delete does to orders.
