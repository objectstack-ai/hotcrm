---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: Prepare Billing now takes what it bills off the order's automatic full-amount payment plan step (#2934).

FROM: an order confirmed with an automatic full-amount step (Created From = Order Confirmation) kept that step at the order total while each Prepare Billing run added a billing step beside it, so the order showed **Payment Plan Differs** permanently and the expected receipts counted the order twice.

TO: each run reduces that step by the amount billed, in the run's own transaction, and deletes it at zero; the plan keeps adding up to the order, and Payment Plan Differs reads true only when the plan really differs. A run that bills more than the step still holds deletes it and keeps the whole bill; that threshold is the step's own amount, which is below the order's total when a rep split the plan, and the order then shows Payment Plan Differs because the plan grew by the excess. The step is left as it is when money is received on it, an invoice names it, or the order has more than one generated step. Deleting a billing step gives its amount back to the automatic step while that step is still there, never past the order's total. The give-back runs after the delete has committed, outside its transaction: if the automatic step keeps changing under it, it gives up after three attempts and logs a warning, and the automatic step stays short until a person corrects it. It does not record what each billing run actually took off the automatic step: it gives back the deleted step's planned amount and relies on the Total Price cap for steps that took less or nothing.

Upgrading: billing steps written before this release did not reduce the automatic step, so an order billed before the upgrade keeps showing Payment Plan Differs until a person lowers its automatic step; new runs reduce it from now on.
