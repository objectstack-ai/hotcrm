---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to contract to payment: the handoff says who completes a drafted contract, a draft no longer claims a billing frequency, the contract's "In Approval" status is renamed to what it is, activation no longer trips over Change, and finance can record a payment from the payment plan step (#2947).

- **Draft Contract's result now names who completes the contract.** FROM: "Open it to complete the term, the dates and the type", shown to a sales rep who cannot edit contracts. TO: the term, the dates and the type are placeholders, and a sales manager or an administrator completes them on the contract. No permission changes; the drafted contract's type (Subscription) and 12-month term stay the placeholders #1129 froze, and the manuals now say so.
- **A contract has no default Billing Frequency.** FROM: every new contract, a drafted one included, started on Monthly. TO: Billing Frequency starts empty until someone picks one, and the billing hand-off sends `billing_frequency: null` for a contract activated without one. Existing contracts keep the frequency they hold.
- **"In Approval" is now "Internal Review"** (内部复核 · Revisión interna · 社内確認中) on contracts, in every language pack and the docs. No approval was ever attached to it, and none is added: whoever can edit the contract moves it on. The stored value stays `in_approval`, so imports, integrations, reports and filters are unaffected. Project and budget "In Approval", which do carry approvals, are unchanged. A real contract approval is tracked in #2809.
- **Activating a contract ignores Change's inputs.** FROM: a save that moved a contract into Activated was refused with "Change applies only to an activated contract" when it also carried one of Change's staging fields. TO: on the save that activates the contract those inputs are dropped and nothing is changed through them; a Change on an already activated contract behaves as before. The four staging fields are also read-only on every console editing surface. The reported error was not reproduced; this removes the path it can take.
- **Record Payment on a payment plan step.** A new button for whoever may create payments (Accounts Receivable and administrators; never sales) opens a payment form with the step, its order and its contract filled in and the step's Open amount suggested. It runs as the person, so no permission changes. Invoices stay unlinked from plan steps (#2803): there is no invoice button beside it.
