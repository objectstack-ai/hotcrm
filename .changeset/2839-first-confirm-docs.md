---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Order to Cash: the manual now says a first confirm is checked too (#2839).** The invoices and payments manual (English, Simplified and Traditional Chinese) and the module's in-app page said that confirming an order for the first time is never checked against what it has already received or invoiced. That was wrong: a payment or an invoice can be recorded on an order still in Draft, and when it puts the order above its Total Price the first confirm is refused with the same message as a re-confirm. The pages now state the rule as it works: only the move from Draft to Confirmed is checked, a first confirm included; an order with nothing invoiced or received passes, and edits of an order already confirmed are not checked. The rule itself is unchanged.
