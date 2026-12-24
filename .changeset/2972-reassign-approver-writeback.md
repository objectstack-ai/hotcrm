---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Expenses: a reassigned approval moves the **Approver** with it (#2972).

- **The new approver is written back.** FROM: when an administrator reassigned an expense report's approval from the Inbox (or the approver handed it on), the report and its expenses kept a blank **Approver** (a submitter with no manager) or the old one, and the new approver could open the report but not its expenses. TO: the person the first step goes to becomes the **Approver** of the report and of each expense on it, so they can open both and decide, whether or not they manage the submitter. The same holds for a project's report and for a travel request.
- **Unchanged.** Reassigning a report's finance step leaves the Approver as it was: Finance Controllers read every report and expense already. A step handed to a position or a team, rather than a person, also leaves it as it was.
- **Reports already in this state** are corrected by reassigning the waiting step once more (to the person who should decide; if they already hold it, to someone else and back). A report waiting for approval is locked to every other write, administrators included.
