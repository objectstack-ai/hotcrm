---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

An invoice request that was rejected and then cancelled shows one badge in its header, **Cancelled** (#3227). It used to show **Cancelled** and **Rejected** side by side, the request's status and the approval's last verdict, so it was not clear which one counted. A cancelled request is now a closed record: nobody changes or deletes it, an administrator included (until now an administrator could still delete one, or edit a field the request does not lock). The approval history stays on the **Approval** tab, and a request **In Approval** still shows that it is in approval. Rejected, Withdrawn and Invoiced requests are unchanged.
