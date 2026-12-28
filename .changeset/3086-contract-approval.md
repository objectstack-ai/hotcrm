---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Contracts: a contract is approved before it is signed, and uploading the signed copy activates it (#3086).

- **New statuses.** FROM: Draft → Internal Review → Activated, where Internal Review was a status anyone who could edit the contract set by hand, with no approval behind it. TO: Draft → **In Approval** (审批中 · En aprobación · 承認中) → **Pending Signature** (待签署 · Pendiente de firma · 署名待ち) → Activated → Expired / Terminated. The stored value of In Approval stays `in_approval`.
- **Nobody sets the status by hand.** Status is read-only on the form. **Submit for Approval**, **Back to Draft** and **Terminate** move it, the new **Contract Approval** flow decides it, and uploading the signed copy activates it. The REST API refuses any other status change a person writes (`403`), including setting Pending Signature or Activated without approval. Administrators get one hand entry, **Set Status**, which asks for a **Status Change Reason**. The status and the reason keep their history.
- **Two-level approval.** A Sales Manager approves. When a Sales Manager submits, their own manager approves instead; with no manager, another Sales Manager does; with no other one, an administrator. A Sales Director also approves when the new **Approval Amount** is over 500,000, and for a multi-order contract of 0. Exactly 500,000 does not count. An order contract uses its order amount. Nobody approves their own contract or approves twice in a row, and an empty position goes to an administrator. The Inbox shows the Approval Amount beside each request.
- **While and after approval.** In Approval locks the contract, and the submitter can recall it. A rejection or a recall returns it to Draft. Approved, it is Pending Signature with its terms locked (`409`), and Back to Draft reopens them for a new approval. A contract is submitted only with a Billing Frequency.
- **Upgrade.** A contract still in Internal Review waits on nobody. Run `pnpm exec tsx scripts/backfill-contract-in-approval.ts --url … --email … --password …`, then again with `--apply`, to return each one to Draft with a reason so its owner submits it again; or use Set Status on each one. The contract docs, the state-machine and automation pages, and the in-app Contracts and Automation manuals are updated in all languages.
