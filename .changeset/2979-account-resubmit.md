---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Account approval: a rejected account can be corrected and sent back for approval (#2979).

FROM: once a Sales Manager rejected an account, nothing could send it back. Account Approval runs only when an account is created, and Approval Status is read-only, so editing the account left it Rejected for good, with no request and no way to ask again.

TO: a rejected account carries a **Resubmit for Approval** action (重新提交审批). After correcting what the approver rejected, the owner, or anyone who can edit accounts, clicks it and confirms: the account is Pending again and the Sales Managers get a new request in the same review a new account goes through, with the same notices. The rejected request stays in the account's approval history. Saving the account does not send it back by itself: only the action does. Accounts whose Approval Status is blank (older accounts, and accounts Convert Lead created) or Approved are never offered it, and a pressed-past request on them is refused with nothing submitted. Translated in English, Chinese, Japanese and Spanish; the account docs, the automation reference and the in-app Getting Started page describe it.
