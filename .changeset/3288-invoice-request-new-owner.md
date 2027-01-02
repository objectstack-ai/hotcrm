---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

When an order gets a new owner, the new owner carries its invoice requests on (#3288). Before, only the person who had asked for the invoice could, and if they had left, an administrator had to.

FROM: only the person in **Requested By** submits and cancels an invoice request, or an administrator.

TO:
- **Submit, cancel and Copy from Order Lines**: the **owner** of the request too, who is the owner of its order, or of its contract when it names no order. This needs no hand-over: when a colleague or a sales manager made the request on your order, you can submit and cancel it too. The person in Requested By keeps these steps. Nobody else gets them.
- **Requested By**: the owner who submits becomes Requested By, and the approval starts with their own manager. An administrator who submits for somebody does not.
- **The order, the contract and the account** of a saved request are changed only by the person in Requested By, the owner or an administrator. Before, any sales rep, sales manager or finance colleague who could open the account could change them while the request was Draft, Rejected or Withdrawn. They still edit everything else on the request.
- **Handed over while In Approval**, a request stays with the approvers it has, and they decide it. To take it back, the new owner asks the approver to reject it, or an administrator to recall it. Rejected, both people are told, and the new owner corrects it and submits it as their own. Recalled, the new owner submits or cancels it. If the order goes to the very person whose decision the request waits for, that person still decides it.
- **Recall** does not change: the person who submitted the request, or an administrator.
- **Notices**: a rejection and a registered invoice are told to the owner too, when that is not the person in Requested By. The approval's own notices, Request approved and Approval request recalled, go to the person who submitted the request.
- Cancelling a request that is To Invoice stays with finance.

Who can open an invoice request does not change: whoever can open its account. A new owner who cannot open the account does not see the request: share the account with them, or hand it over with the order. The earlier owner still opens the request while the account is open to them. A request saved before HotCRM 7.3 keeps the owner it has until its order, or its contract when it names no order, gets a new one. A new owner of the account does not change it.

There is nothing to do on update.
