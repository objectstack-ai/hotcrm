---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Invoicing (#3056, part of #3050): **Request Invoice** on each payment plan step.

- In a payment plan step's **⋯** menu, for whoever may create invoice requests (sales reps, sales managers, administrators). It asks for the tax rate and creates a **Draft** invoice request with the step's account, order and contract, and one line: the item is the order's name and the step's name (the contract's name when the step has no order), quantity 1, unit price the step's **Planned Amount**. The new request then opens for editing; nothing is submitted.
- Copied, not linked: the request does not remember the step, and changing the step later changes nothing on it. The amount is not split across the order's lines (use **Copy from Order Lines** for that).
- The request's own rules apply as on **New**: an order or a contract, and no request for an account Pending or Rejected in account approval. A tax rate outside 0–100 is refused before anything is written.
