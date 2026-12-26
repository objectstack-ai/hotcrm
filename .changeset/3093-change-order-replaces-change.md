---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Contracts: **Change** on an activated contract now makes a change order instead of changing the contract on save (#3093, Contracts 6 of #3084, after #2809).

- **Same buttons, new effect.** **Change** stays in the contract header's **⋯** menu, one for framework agreements and Other contracts, one for order contracts. FROM: it asked for a reason and the signed amendment and wrote the new value, end date or payment terms straight onto the contract, with no approval. TO: it asks for the reason and the new terms (an order contract ticks **Take Order Amount**), and **Submit for Approval** makes a **Change Order** In Approval. The contract keeps its values until the change order is approved and the supplementary agreement is uploaded on it.
- **The old door is closed, the API included.** A person's write of the contract's change inputs (Change Reason, Signed Amendment, and the hidden new-value, new-end-date, new-payment-terms and update-from-order inputs) is refused with `403 FORBIDDEN`, administrators included. Only an applied change order writes them, as the system. The refusals on an activated contract's **Contract Value**, **End Date** and **Payment Terms** now say to use a change order.
- **Who sees Change.** The contract's owner, a sales manager or an administrator, who may make change orders: the people a change order is accepted from. FROM: sales managers, the Sales Director and administrators. A sales rep now sees Change on an activated contract they own; the Sales Director no longer does (they approve change orders, and never could make one).
- The rep's refusal on an activated contract now points to Change, the Contracts docs (en, zh-Hans, zh-Hant), the invoice floor paragraph and the in-app Contracts manual (en, zh) are updated, and every action text is in all four languages.
