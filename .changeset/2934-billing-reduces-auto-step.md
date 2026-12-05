---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: Prepare Billing now takes what it bills off the order's automatic full-amount payment plan step (#2934).

FROM: an order confirmed with an automatic full-amount step (Created From = Order Confirmation) kept that step at the order total while each Prepare Billing run added a billing step beside it, so the order showed **Payment Plan Differs** permanently and the expected receipts counted the order twice.

TO: billing keeps that step in line with the order, in the run's own transaction, and deletes it at zero; the plan keeps adding up to the order, and Payment Plan Differs reads true only when the plan really differs. A step with money received or an invoice issued against it is still kept in line, but never taken below the larger of what is received and what is invoiced on it (a cancelled invoice counts for nothing); when that holds it up, the order shows Payment Plan Differs, so an invoice already issued for the whole order is not hidden. In this same release the step is worked out as the rest of the order rather than reduced run by run, and a deleted billing step or a changed total works it out again (#2939, its own entry): read that entry for how it behaves.
