---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

**Change Owner: each object says whether it offers it, and four roles gain the right to use it (#2697).** The platform's Change Owner action (objectstack#35315, carried by the pinned 19.0.0-next.3) is on by default for every object with an owner and off on a detail that follows its parent. HotCRM now declares where that default is wrong for it:

- **Offered on contacts, quotes, contracts and orders**, details that have a real owner (the platform default would hide it there).
- **Not offered on forecasts, timesheets, expenses, expense reports and travel requests**, whose owner is the person the record is about, nor on **products, rate cards and expense standards**, which are reference data.
- **Hidden on a converted lead, and on a meeting once it is no longer Planned** (Held, Cancelled, No Show); an open lead and a Planned meeting keep it.
- Lines and other details (invoices, payments, budgets, members, time entries, …) stay off, by the platform default.

Who may change the owner, FROM → TO: **Service Director** read only on cases → edit and Change Owner on cases (it reaches the cases the director may edit, its own; the escalated cases shared to the director stay read only); **Marketing User** edit on campaigns → edit and Change Owner on campaigns; **Project Manager** edit on projects → edit and Change Owner on projects; **Sales Manager** edit on contracts → edit and Change Owner on contracts. No other role changes. The Sharing & Security and Profiles pages and the in-app Admin Manual's Access page say who can reassign what.

Metadata-impact: maintainer — permission sets (service_director, marketing_user, project_manager, sales_manager)
