---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Contracts: sales reps create, edit and delete their own contract drafts (#3087).

- **Sales Rep gains create, edit and delete on Contract.** FROM: a rep read the contracts of their accounts and could change none of them; after **Draft Contract** on an order they were told to ask a Sales Manager or an administrator to complete it. TO: on an account they own (or one shared to them with edit), a rep creates a framework agreement or another contract, edits it while it is a **Draft**, submits it for approval, uploads the signed copy once it is **Pending Signature** (which activates it), and terminates it. An order contract is still drafted only with **Draft Contract**, at the order's amount. An account Pending or Rejected in account approval still gets no contract.
- **A rep does not edit a contract once it is submitted.** In Approval stays locked by its approval; on Pending Signature the terms stay locked for everyone; an Activated contract a rep only terminates. Any other edit of theirs is refused (`403 FORBIDDEN`), and **Change** is no longer offered to them: it stays a Sales Manager's until the change order replaces it. "Rep" here means anyone holding none of the Sales Manager, Sales Director or administrator positions.
- **Deleting.** FROM: only a System Administrator deleted contracts (any status but Activated and Expired). TO: a Sales Rep and a Sales Manager delete a **Draft that was never submitted for approval**. Once submitted, even if rejected or recalled back to Draft, a contract is terminated, not deleted, and the refusal says why (`409`). An administrator deletes what they deleted before. Activated and Expired contracts are still deleted by nobody.
- **Draft Contract** now ends with 「请补全并提交审批」 (complete it and submit it for approval) instead of sending the rep to a manager.
- The contract, order and sharing docs and the in-app Contracts and Orders manuals are updated in all languages; refusals are translated into zh-CN, es-ES and ja-JP.
