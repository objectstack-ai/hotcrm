---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

**Project Delivery: Prepare Billing puts a project's approved billable time and expenses on a payment plan (#2621, REQ-0002, REQ-0007).** A project already showed *Approved to Bill*, but nothing recorded which of it had been billed. On a project's page, its Project Manager, a Project Director, the PMO or an administrator now chooses **Prepare Billing** and a **Bill Up To** date: the billable hours on approved timesheets and the approved billable expenses dated up to that day that are not billed yet go on one new **Payment Plan** under the project's order, or its contract when it has no order, for their total at the bill rates. The payment plan names the project and is listed on the project's page; finance records the payment against it as for any payment plan. Each hour and expense taken shows the payment plan in a new read-only **Billed On** field, so the next run takes only what is new.

- A payment plan has a new optional **Project** field, so a fixed-fee project's own payment plans can be listed on its page too.
- The action is not offered on a Non-billable project, nor to team members, who do not see Billed On either; a project with neither an order nor a contract is refused with a sentence saying to link one; Order to Cash turned off refuses it before anything is written. A run is all or nothing: one that fails or runs out of time leaves no payment plan and marks nothing as billed, so trying again bills each row once, and two runs at the same moment cannot bill a row twice (the second is refused).
- Deleting a billing payment plan (an administrator) clears its rows' Billed On, so the next run bills them again.
- Project Delivery now depends on Order to Cash (it already depended on Expenses). Upgrading keeps every row; the new fields read empty on existing records.

Metadata-impact: maintainer — permission set: `project_member` gains two `readable: false` field rows (Billed On on the time entry and on the expense)
