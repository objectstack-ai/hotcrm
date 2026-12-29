---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Order to Cash (#3200): a contract's **Payment Plans** and **Payments** tabs hold only the contract's own records.

- FROM: on a contract's **Payment Plans** and **Payments** tabs, **Add** listed every account's records with no contract. TO: it lists only the records of the contract's account that are under no contract yet. On the plan step and payment forms, **Contract** now offers only the account's contracts, so choose the account first; choosing the contract still fills it in, and **New** on the contract's tabs still opens with the contract and its account filled in.
- FROM: a plan step or a payment of an order under no contract could be put under a contract of the same account, so the contract counted a record its order did not. TO: that save is refused, from **Add**, the form or an import, and the message (in English, Simplified Chinese, Japanese and Spanish) names the order and the contract and says to put the order under the contract first; the order's plan steps and payments then follow it, as they already did. A record with no order can still be added.
- A record saved that way before this release stays where it is, and an edit of its other fields still saves. Who can see or change what is unchanged.
- The user docs and the in-app Order to Cash manuals say so in every language.
