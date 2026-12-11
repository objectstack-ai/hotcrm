---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Expenses: the expenses on a sent report are locked for administrators too (#2977).

FROM: an administrator could change or delete an expense on a report that was waiting for approval, rejected, approved or paid, or move it to another project, which could leave a report waiting for approval with nothing on it at 0.00, or change what an approved or paid report pays back. TO: they are refused like everyone else, with the same message in the caller's language saying why and what to do (recall the report, or move a rejected report back to Draft). An administrator's repair stays the whole report: deleting a report that waits for approval or was rejected still frees its expenses back to Draft, and an approved or paid report is deleted by nobody (#2761). Writes by the platform itself (approvals, Submit for Reimbursement, imports and data repairs) are unchanged. The Expenses docs and the in-app manual say the same.
