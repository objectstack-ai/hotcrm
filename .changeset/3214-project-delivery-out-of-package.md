---
"hotcrm": minor
---

Clause-②: yes (narrowing)
Metadata-protocol: none

Project Delivery leaves the package (#3214). HotCRM installs the Sales app and five modules: Service, Products and Quotes, Marketing, Order to Cash and Expenses.

- FROM: the package carried a sixth module, **HotCRM Project Delivery** (`app.objectstack.hotcrm.psa`), with the **Project Delivery** app, projects, staffing, project plans, budgets, rate cards, timesheets and Prepare Billing. TO: it is not in the package, and there is no setting that puts it back. Its code is kept in the repository under `parked/project-delivery/`, whose README says why and what restoring it would re-wire.
- FROM: an expense, an expense report and a travel request had a **Project** field and column, a report or trip on a project went to the project's approvers, and Submit for Reimbursement made one report per project. TO: there is no Project field; Submit for Reimbursement puts the selected expenses on one report, and every report and travel request goes to the spender's manager.
- Roles: the **Project Manager** and **Project Team Member** permission sets and the **Project Director**, **PMO**, **Project Manager** and **Project Team Member** positions are gone. **Finance Controller**, **System Administrator** (and the SaaS **Tenant Admin**), **Sales Leadership**, **Sales Manager** and **Sales Rep** lose their grants on the eight Project Delivery objects and their fields. Nobody gains anything.
- Upgrading: an install that ran Project Delivery keeps every project, staffing, task, budget, rate card, timesheet and time entry row, and the project each expense named, in its database; nothing reads them. A person whose only role was one of the four positions signs in with no role: give them another.
- The user docs, the in-app manuals, the README and the homepage no longer describe the module, in every language; the counts are recounted.
- Withdrawn: the note "Approval inbox: a project request shows its Planned Revenue beside it" (#3044) is not in this release. It described a Project Delivery change, and the module left the package.
