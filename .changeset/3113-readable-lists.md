---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

An empty Awaiting My Approval says nothing is waiting, and two lists stop sorting by an internal id (#3113).

- **Awaiting My Approval** (invoice requests). FROM: when nothing waited, it said the reader had no records yet. TO: it says nothing is waiting for their approval there, and points to the Inbox, where some approvals appear alone. In English, Simplified Chinese, Japanese and Spanish.
- **Billing Info to Verify.** FROM: sorted by the account's internal id, so the rows looked shuffled and the sort button read "Sorted by Account (by ID)". TO: by invoice title, as **All Billing Info**.
- **All Forecasts.** FROM: owners inside one period were ordered by an internal id. TO: by the owner's name. The newest period still comes first, and a quarter before the month that opens it.
