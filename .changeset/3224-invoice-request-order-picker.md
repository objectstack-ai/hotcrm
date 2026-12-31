---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Order to Cash (#3224): an invoice request's **Order** picker lists only the orders it can be submitted on.

- FROM: the **Order** picker on an invoice request listed every order of the account, Draft, In Approval and Cancelled ones included, and the request was refused only when it was submitted. TO: it lists only the account's **Confirmed** and **Completed** orders, the same statuses the submit accepts.
- The picker narrows the choice only. A request whose order later goes back to Draft or is cancelled still opens with its order and still saves an edit; submitting it is still refused, and one already In Approval still shows **Order Check**, as before. Who can see or change what is unchanged.
- The user docs and the in-app Order to Cash manual say so in every language.
