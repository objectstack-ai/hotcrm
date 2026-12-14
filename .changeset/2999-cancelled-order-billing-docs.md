---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Manuals: the billing pages no longer say Prepare Billing still bills a cancelled order's project (#2999).

FROM: the in-app Project Delivery and Order to Cash manuals and the product docs (time and expenses, collection plan; English, Simplified and Traditional Chinese) said Prepare Billing still billed, or still added steps to, a cancelled order's project "until hotcrm#2940 lands".

TO: since #2940 shipped, those sentences say what the product does: Prepare Billing refuses a project whose order is Cancelled and adds nothing to that order; link the project to its current order and the next run bills onto it. Where the same page already describes the refusal, the stale sentence is removed or points to it instead of saying it twice. No product behaviour changes.
