---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**In-app manuals: the lifecycle and approval diagrams are drawn live, and the prose no longer states numbers an administrator can change (#2706).** The opportunity, lead, contract, order, case, quote and travel-request manuals used a hand-drawn diagram for each record's status path; each now embeds the object's own status rule, drawn by the console from the running metadata, its statuses named in the reader's language. The opportunity manual also embeds the **Large Deal Approval** flow: its steps are named in the reader's language, and each branch shows its condition with the amount your deployment actually uses. The manuals stop stating the large-deal amounts, the stalled-deal window and sweep time, the quote expiration time, the lead follow-up deadlines and the renewal notice limit, which an administrator can change on the flow; they name the flow instead. The administrator's automation page still lists the shipped values. The decision step of **Large Deal Approval** is renamed *Over the Director Sign-off Threshold?* (zh-CN 是否超过总监签批门槛？), its branches *Over the threshold* and *Standard*, and its description no longer carries the amounts. No threshold or approval route changed.
