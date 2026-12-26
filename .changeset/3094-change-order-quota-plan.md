---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Contracts 7 (#3094, part of #3084): a framework agreement's quota on the change order, and the payment plan follows the change.

- A framework agreement's **Change Order** shows the **Ordered Amount** (the confirmed and completed orders under it now, tax included) and the **Remaining Quota After Change** (the Value After Change less the Ordered Amount). A Value After Change of 0 means no ceiling, so the remaining quota is empty.
- A new value below what is already ordered now **warns** and the change order is saved: the orders already placed stand. A new value below what is invoiced plus requested, or below what is received, is still refused, naming the amounts, when the change order is made and again when it applies.
- With Order to Cash in use, when a change order that moves the contract's value takes effect, the contract's own payment plan (steps on the contract, not on one of its orders) follows: a single step with nothing received takes the new value (new flow **Payment Plan Follows the Contract Value**). Otherwise the plan is left as it is and the contract's owner is told in the inbox to adjust it by hand. Change on the contract itself still leaves the plan alone.
