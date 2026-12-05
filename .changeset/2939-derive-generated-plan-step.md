---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: the order's automatic payment plan step is now the rest of the order, worked out from the plan as it stands (#2939).

FROM (#2934, unreleased until this release): each Prepare Billing run took what it billed off the order's automatic full-amount step (Created From = Order Confirmation), and deleting a billing step gave its amount back after the delete, up to three attempts, relying on the order's total as a cap. A give-back that failed left the step short until a person fixed it, and a split plan could drift when a billing step that had taken nothing was deleted. When the order's total changed after billing, the plan was left alone and the order showed Payment Plan Differs. A step with money received on it, or an invoice naming it, was never changed.

TO: the automatic step is the order's Total Price less all the order's other steps. It is worked out again on every Prepare Billing run (in the run's transaction), when a billing step is deleted, and when the total of an order that has billing steps changes. It never goes below the larger of the money received on it and the amount invoiced against it (the invoices naming it, to the cent; a cancelled invoice counts for nothing), nor below 0; at 0 with nothing received and no invoice naming it, it is deleted, and one with money received or an invoice naming it is kept (at that floor). When the floor holds it up, the plan adds up to more than the order and the order shows Payment Plan Differs: an order invoiced in full against its automatic step keeps that step at the invoiced amount when it is billed again, so the possible double invoice shows. An order with more than one automatic step is left as it is, and so is a cancelled order's automatic step (Prepare Billing still bills a cancelled order's project until #2940 lands; the billing step it adds leaves the automatic step as it is). Nothing is added or given back any more, so a missed update is put right by the next one.

Changed for the person who split a plan by hand: a run or a deleted billing step sets the automatic step to the rest of the order, also when a rep had lowered it without adding the steps that make up the difference. A plan with no billing step is still the rep's when the total changes.

Upgrading: no backfill. An order billed before #2934 (its automatic step still at the full amount beside billing steps) is put right the next time it is billed, a billing step of it is deleted, or its total changes.
