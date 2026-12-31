---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Order to Cash (#3228): the requester of an invoice request or a red reversal request gets one notice for each approval decision.

- FROM: a rejection left the requester two inbox notices about the same event, the approval's own 「请求已驳回」 and the app's 「开票申请 … 已驳回」 / red reversal rejection notice. TO: only the app's rejection notice, which carries the approver's comment and what to do next.
- An approval still tells the requester by the approval's own 「请求已批准」 notice; the app's approved notice goes to Accounts Receivable, as before. Other approvals in the app are unchanged; who can see or change what is unchanged.
- A request already waiting in approval when this is installed keeps the old behaviour until it is decided (the setting is read from the step as it was opened); requests submitted afterwards get one notice.
- The user docs and the in-app Order to Cash manual say so in every language.
