---
title: Billing Time and Expenses — From Approval to Payment
description: How approved billable time and expenses become a payment plan, what Billed and Not Yet Billed count, and where the invoice and the payment are recorded.
order: 5
# sources: the objects this doc documents. Build ignores unknown frontmatter keys.
sources:
  - object:crm_project
  - object:crm_time_entry
  - object:crm_expense
---

# Billing Time and Expenses — From Approval to Payment

For project managers, the project directors and the PMO, and finance. A
time-and-materials project bills the work as it is done: the hours and the
expenses the customer pays for go on the project's order, a run at a time, and
finance invoices and collects them there.

## From the approved hour to the payment

1. **The work is approved.** A consultant's billable hours count once their
   timesheet is approved; a billable expense once it is approved. From then on
   they are in the project's **Approved to Bill**, at the bill rates.
2. **The project manager prepares billing.** On the project's page,
   **Prepare Billing** takes the approved billable hours and expenses dated up
   to the **Bill Up To** day and not billed yet, and puts their total on one
   new **Payment Plan** under the project's order, or its contract when it has
   no order.
3. **Finance invoices and collects.** The payment plan lists on the project's
   page and on the order's. Finance records the invoice and the payment against
   it as for any payment plan, in Order to Cash.

## What each figure counts

- **Approved to Bill**: approved billable hours at their bill rate, plus
  approved billable expenses.
- **Billed**: the part of it Prepare Billing has taken, at the amounts it
  billed (**Billed Labor** and **Billed Expenses**). It is not what the payment
  plans hold now: a payment plan lowered or edited later does not change it.
- **Not Yet Billed**: Approved to Bill minus Billed, which is what the next run
  can take. The two always add up to Approved to Bill.
- **Billed is not invoiced.** Billed says the work is on a payment plan; finance raises the invoice on the payment plan, and the order's and the account's **Invoiced** and **Uninvoiced** count invoices.
- **New work moves Not Yet Billed only.** Time approved after a run raises
  Approved to Bill and Not Yet Billed; Billed moves when the next run takes it.
- **Invoices and payments are read on each payment plan**: its invoices on its
  own page, and **Received** and **Open** in the project's list of payment
  plans. The project carries no invoiced or received total.

The list to bill from is the **Billing by Project** table of the **Projects
Overview** dashboard: every project with something not yet billed, the most
first, with its three figures; the row above it adds them up across the
portfolio. There is no project list filtered on Not Yet Billed, because team
members may not read that figure and a list filtered on it would break for
them.

## Prepare Billing

- **What marks a row as billed.** Each hour and expense taken shows its
  payment plan in **Billed On**, so the next run takes only what is new. Nobody
  types it.
- **Who runs it.** The project's Project Manager, a Project Director, the PMO
  and administrators. Team members see neither the action, nor Billed On, nor
  the project's billing figures; a Project Manager still cannot create or
  change a payment plan by hand.
- **When it refuses.** A project with neither an order nor a contract (link
  one first); nothing new to bill up to that day; a **Non-billable** project;
  Order to Cash turned off. A refused run writes nothing.
- **A Cancelled order.** A project whose order is **Cancelled** is refused:
  link the project to its current order, and the next run bills onto that
  order. Only a cancelled order is refused; a **Completed** order and a
  contract are billed as before. When part of a payment plan was received
  before the order was cancelled, that payment plan is lowered to what was
  received while the project's **Billed** keeps the whole run, so Billed can
  read more than what is left on the order's plan.
- **A run is all or nothing.** If a run fails or runs out of time, no payment
  plan is created and nothing is marked as billed, so trying again bills each
  hour and expense once. Two people running it at the same moment cannot bill
  the same hour twice: one run bills it, and the other is refused. A very large
  backlog (roughly a thousand unbilled timesheets) can reach the 30-second
  limit a run has; nothing is left behind, and choosing an earlier **Bill Up
  To** date bills it in parts.
- **Beside the order's own plan.** A billing payment plan reads *Billing Run*
  in **Created From** and keeps its amount when the order's total changes. On
  an order that was confirmed with an automatic full-amount payment plan
  (**Created From** *Order Confirmation*), that payment plan holds the rest of
  the order: the order's total less all its other payment plans. Each run
  sets it again, so the plan still adds up to the order and the order does not
  show **Payment Plan Differs**; when nothing is left it is deleted. A run that
  bills more than is left deletes it and keeps the whole bill; the plan then
  adds up to more than the order, and the order shows **Payment Plan Differs**.
  The automatic payment plan never goes below the larger of the money already
  received on it and the amount invoiced against it (the invoices naming it; a
  cancelled invoice counts for nothing): when the rest of the order is less
  than that, it stays there, and the order shows **Payment Plan Differs**, so
  an invoice already issued for the whole order is not hidden by billing. One with money received or an
  invoice naming it is never deleted. An order with more than one automatic
  payment plan is left as it is: there is no single one to hold the rest.
  The same happens when the order's total changes on an order that has billing
  payment plans. On a cancelled order the automatic payment plan is left as
  the cancellation left it, and nothing works it out again. Prepare Billing
  adds nothing to a cancelled order: it refuses the project (**A Cancelled
  order**, above).
- **Undoing a run.** An administrator deletes its payment plan: the order's
  automatic payment plan, while it is still there, again holds the rest of the
  order, and the run's hours and expenses are no longer billed, so they return
  to Not Yet Billed and the next run takes them again. A sales rep or manager
  cannot delete a payment plan that billed time.

## When Order to Cash is turned off

The project, its time and its expenses keep working, and Billed and Not Yet
Billed keep counting from the hours and expenses themselves. Prepare Billing
refuses until Order to Cash is turned on again, and the payment plans, the
invoices and the payments come back with it.
