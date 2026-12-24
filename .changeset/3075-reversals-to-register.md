---
"hotcrm": minor
---

Order to Cash: **Reversals to Register** (zh-CN 待登记红冲), finance's queue of red reversal requests that are Approved and whose red invoice is not registered yet (#3075, part of the invoicing design #3050, follow-up to #3059).

- A new list view on Red Reversal Requests, oldest approval first, with the request number, invoice, account, amount, reason, requester and submitted / last-changed time. **Register Red Reversal** on the invoice takes a request off it; requests In Approval, Rejected or Withdrawn never appear.
- Placed in the Order to Cash app's Invoice Requests group after **To Invoice** and **Billing Info to Verify**, and on the Red Reversal Requests list switcher. Labels in all four locales.
- No permission or sharing change: the list shows what each reader already reads. Notices on red reversal decisions are not part of this change.
