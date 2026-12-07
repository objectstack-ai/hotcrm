---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Sales: **Draft Contract** on an order now asks whether to draft an **Order Contract** or a **Multi-Order Contract** (#2961).

FROM: Draft Contract asked "Draft a contract from order …?" and could only draft an order contract, one contract for one order with its value tied to the order. A multi-order contract for a first order that more orders would follow had to be created by hand from Contracts → New, re-typing the account, contact and payment terms, and then linked to the order.

TO: Draft Contract opens one window that asks for the contract form, and says where each form's amount comes from; Cancel there drafts nothing, as before. **Order Contract** (the default) drafts exactly what it drafted before. **Multi-Order Contract** drafts a Draft multi-order contract with the same account, contact, payment terms and other starting values, its value starting at the order's total and editable as the cap, records the order as its Source Order, and places the order under it straight away. Once the contract is Activated, later orders of the same account can be linked to it; before that, a person's link is still refused. The window after the draft says which form was drafted. All new text ships in English, Simplified Chinese, Japanese and Spanish; the order and contract manuals and the product docs describe the choice.
