---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Approvals: nobody approves their own request, in every approval HotCRM ships (#2944).

FROM: ten approval steps did not exclude the person who submitted the request: both steps of the Large Deal Approval (Sales Manager and Sales Director), the deal qualification and status-change reviews, the account and lead-conversion approvals, and both steps of the project initiation and project budget approvals. A rep who also held the Sales Manager position was an approver of their own large deal, and an administrator could reassign such a step to the person who submitted it. The expense, timesheet and quote-discount approvals already excluded the submitter.

TO: every approval step excludes its submitter, so whether you may approve yourself no longer depends on which approval it is. The submitter's own Approve is refused, and an administrator's reassign to the submitter is refused too. When someone else holds the step's position, they decide it. When nobody else does (the submitter is its only holder, or nobody holds it), the step goes to the organization's administrators, the submitter left out.

**One-person organizations.** When the only administrator is also the submitter, nobody can approve the request (if nobody holds the position either, it waits on the position, and the first person given it can decide it): it stays pending and the record stays locked (a large deal cannot be closed won, a project stays In Approval). The submitter can Recall it to unlock the record. To get it approved, add a colleague, then reassign the request to them or give them the step's position (Sales Manager, Sales Director, Project Director or PMO, Finance Controller). An organization that approved its own deals or projects as administrator before this release needs that second person from now on.
