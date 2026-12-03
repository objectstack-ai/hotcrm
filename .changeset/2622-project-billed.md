---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

**Project Delivery: a project shows what has been billed and what is not yet billed (#2622, REQ-0002).** Since Prepare Billing (#2621) a project's approved billable time and expenses go on payment plans, but the project still showed only *Approved to Bill*. Its Financials section now shows **Billed**, what Prepare Billing has put on payment plans, and **Not Yet Billed**, Approved to Bill minus Billed, with **Billed Labor** and **Billed Expenses** beside them. Billed and Not Yet Billed always add up to Approved to Bill: time approved after a run raises Not Yet Billed, and the next run moves it to Billed; deleting a billing payment plan moves its hours and expenses back to Not Yet Billed.

- The **Projects Overview** dashboard gains a billing row (Approved to Bill, Billed, Not Yet Billed) and **Billing by Project**, the list to bill from: every project with something not yet billed, the most first, up to 100. There is no list view filtered on Not Yet Billed, because team members may not read that figure and a list filtered on it would break for them. The `project_financials` dataset gains Billed Labor, Billed Expenses, Billed and Not Yet Billed.
- Invoiced and received are not totalled on the project: they are read on each payment plan in the project's list of payment plans.
- **Team members no longer see the project's billing figures**: Approved to Bill, Billable Labor and Billable Expenses are hidden from the Project Team Member position along with Billed and Not Yet Billed, as the cost figures already were. The bill rate and amount on a member's own time entries are unchanged. Someone who also holds the Finance Controller, System Administrator or Project Manager permission set still reads them, as with the cost figures.
- With Order to Cash turned off, the figures keep counting from the hours and expenses themselves.
- A new page of the Project Delivery Manual, *Billing Time and Expenses — From Approval to Payment*, follows billing from the approved hour to the payment.
- Upgrading: the new figures read empty on existing projects until their hours or expenses next change. An administrator fills them at once with `os migrate summary-nulls --object crm_project --apply`, then `os migrate stored-expressions --object crm_project --field unbilled_amount --apply`.
