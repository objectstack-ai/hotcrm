---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Project Delivery: Prepare Billing refuses a project whose order is Cancelled (#2940).

FROM: cancelling an order deletes its payment plan steps that received nothing, which clears Billed On on the hours and expenses they billed; the next Prepare Billing on the project took those rows again and put a new step on the cancelled order. Time approved after the cancel went onto the cancelled order the same way. The step then showed in Planned This Month and later in Overdue Payment Plans.

TO: Prepare Billing refuses a project whose order is Cancelled, before it writes anything, with the reason "This project's order is Cancelled, so nothing more is billed on it. Link the project to its current order, then prepare billing again." (localized in every shipped language). Linked to an active order, the run bills onto that order as before. Only Cancelled orders are refused: Completed orders and contracts in any status are billed as before. The button stays shown. The project manual now also says that after part of a step was received and the order cancelled, the project's Billed can read more than what is left on the order's plan.
