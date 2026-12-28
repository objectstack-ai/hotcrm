---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Orders: deleting the quote, opportunity or contact an order came from works whether or not the order carries a contract (#3107).

- **FROM → TO.** FROM: a sales manager or an administrator could delete the quote, opportunity or contact of an order without a contract, but on an order with one the delete was refused with an English sentence about validation rules. TO: the delete goes through in both cases, on a Draft, Confirmed, Completed or Cancelled order. The order stays as it is, and only its **Source Quote**, **Opportunity** or **Contact** is emptied.
- **Before you delete.**
  - A deleted quote can be restored from the recycle bin, and the order's link fills again, unless that order is In Approval.
  - A deleted opportunity or contact often cannot be restored, as before: the restore is refused while a locked record would name it again. That is an Accepted, Rejected or Expired quote (both), a Closed Won or Closed Lost opportunity with the contact as its primary contact, a converted lead with the contact as its Converted Contact, or an order In Approval (both).
  - On a Draft order under a framework agreement, deleting the source quote also removes the discount approval it carried, so Confirm Order may submit the order for approval again.
- **Unchanged.** An order In Approval is locked, so the delete is still refused until its approval is over. An order still carries only a contract of its own account. Sales reps cannot delete quotes, opportunities or contacts, as before.
- The Import & Export page says, in all three languages, what a contact delete does to orders.
