---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Contracts and the payment plan, the follow-ups of #2957: Record Payment refuses closed steps, activating a contract needs a billing frequency, and the contract's "Status & Approval" field group is now "Status" (#2966).

- **Record Payment refuses closed payment plan steps.** FROM: Record Payment opened the payment form on any step, also one whose order was Cancelled and one already received in full. TO: it refuses both before the form, records nothing, and says why ("This payment plan step's order is cancelled. No payment was recorded." / "This payment plan step is already received in full. No payment was recorded.", localized in every shipped language). "Received in full" means the step's Received has reached its Planned Amount. A step under a contract alone, with no order, still opens the form. A payment entered from the Payments list is not affected.
- **Activating a contract needs a Billing Frequency.** FROM: since #2947 a contract has no default frequency, so one could be activated without one and the billing hand-off sent `billing_frequency: null`. TO: the save that moves a contract into Activated with Billing Frequency empty is refused (400 `VALIDATION_FAILED`, "A contract is activated with its Billing Frequency. Choose one before you set the status to Activated.", localized). Only that move is held: a contract already Activated without one keeps saving its other edits and still expires or is terminated, and a contract created already Activated (an import) is not held, as the hand-off never fires for one. A bulk update that moves contracts into Activated is judged row by row and refused the same way. An integration that activates contracts sets the frequency in the same save or before it.
- **The contract field group "Status & Approval" is now "Status"** (状态 · Estado · ステータス), in every language pack and the docs. Nothing about approval was ever in it.
