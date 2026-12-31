---
"hotcrm": patch
---

Clause-②: no (narrowing)
Metadata-protocol: none
Skills-docs: none — hotcrm ships no skills/

An invoice request that was rejected and then cancelled no longer shows **Rejected** in its header (#3227). It used to show **Cancelled** and **Rejected** side by side, the request's status and the approval's last verdict, so it was not clear which one counted. Its header now shows **Cancelled** with a **Locked** mark beside it: a cancelled request is now a closed record, and nobody changes or deletes it, an administrator included (until now an administrator could still delete one, or edit a field the request does not lock). Since a cancelled request can no longer be deleted, the account, order and contract it names can no longer be deleted either: they refuse deletion while a request names them, and before this an administrator could delete the cancelled request first. The approval history stays on the **Approvals** tab, and a request **In Approval** still shows that it is in approval. Rejected, Withdrawn and Invoiced requests are unchanged. For a moment after an approver decides a step of a request **In Approval**, the request is held and the automations that refresh it skip it, so one held request no longer fails the save of an invoice, another request or a Billing Info, and the others are still refreshed; when the request is handed on to Accounts Receivable its Quota Check is worked out again, while a **Billing Info Changed After Submit** reminder skipped then is added only if the Billing Info is edited again.
