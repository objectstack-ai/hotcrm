---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Order to Cash (#3223): the invoice's **Status** is not on the New form, and the Edit form shows it read-only.

- FROM: the invoice's New form asked for **Status**, defaulting to **Issued**, and **Cancelled** could be picked; the Edit form offered it too, and a change there could be refused only on save. TO: the New form does not show **Status**, and the Edit form shows it read-only, so nobody types it. A new invoice is **Issued**; **Void** (reason, date, copies recovered) and **Request Red Reversal** move it, as before.
- The status rules are unchanged: an import may still bring an invoice in as it stands (a red-reversed one with its red invoice), and a voided invoice is still moved by nobody but an administrator. Who can see or change what is unchanged.
- The user docs say so in every language.
