---
title: Collection Plan — What Sales Sees After the Contract
description: The payment plans planned from an order or a contract, the one a confirmed order gets, what cancelling an order does to them, who may change them, and what Received, Open, Unpaid and Uninvoiced count.
order: 1
# sources: the objects this doc documents. Build ignores unknown frontmatter keys.
sources:
  - object:crm_billing_milestone
  - object:crm_sales_order
  - object:crm_contract
  - flow:sales_order_confirmed_plan_step
---

# Collection Plan — What Sales Sees After the Contract

For sales reps and managers. Order to Cash shows, on each order and contract,
whether it has been invoiced, whether it has been paid, and what is overdue.
Finance keeps the books elsewhere and records its invoices and payments here;
the one thing sales keeps is the **collection plan**: each record in it is a
**Payment Plan**, one milestone of the plan.

A milestone belongs to an **account** and names the **order** or the
**contract** it plans; a milestone with neither is refused. Choosing the order
or the contract fills in the account.

**One deal's plan hangs in one place: on the order when there is one, and on
the contract only when there is no order.** Nothing stops you from planning
the same deal twice, once on each, so do not: the account's figures would not
count it twice, but the two pages would each show a plan.

When the order sits under a contract (a framework agreement or a subscription contract),
a milestone of the order takes that contract too. The order's page then shows
its own plan, and the contract's page totals the plans of all its orders. A
milestone that names an order and a different contract is refused, and so is
one whose order and contract belong to different accounts. A milestone whose
order is under no contract cannot be put under a contract either, from the
contract's **Add** or the form: put the order under the contract first, and its
milestones follow (below). A contract's **Add** lists only its account's
milestones that are under no contract yet.

An order that gets its contract only after its milestones were saved (with
**Draft Contract**, or by choosing the order's **Contract**) passes it to the
milestones, invoices and payments that name no contract yet, so the
contract's page counts them at once. When the order moves to another
contract, the milestones that carried the old one move with it; when the
order's contract is cleared, they are cleared too, and the order's next
contract fills them. A milestone that names any other contract stays where it
is. Each milestone's history shows the change.

## The plan a confirmed order gets

When an order becomes **Confirmed** and has no payment plan yet, HotCRM adds
one: the order's **Total Price**, planned for today plus the number of days
the order's **Payment Terms** names, as the **Confirmed Order Gets a Payment
Plan** flow counts them (Due on Receipt, or no terms, today). An order that already has a plan gets none, and confirming it again
adds none. Instalments stay yours to plan: change the plan's amount and add
the other steps.

When the order's total changes later, a plan that is the order's only one and
has received nothing follows the new total. Otherwise the plan stays as it
is (an order with billing plans is the exception, below), and the order shows **Payment Plan Differs** while it has plans that add
up to anything other than its total: change, split or add plans until they
match. A plan made by a billing run for delivered work (its **Created From**
reads *Billing Run*) never follows the total: its amount is what was billed.
Once an order has billing plans, the plan its confirmation generated
(**Created From** *Order Confirmation*) holds the rest of the order: its total
less all its other plans. It is worked out again on each billing run, when a
billing plan is deleted, and when the order's total changes, and deleted when
nothing is left (a run that bills more than is left deletes it and keeps the
whole bill). So billing alone does not make the order show **Payment Plan
Differs**. The generated plan never goes below the larger of the money
received on it and the amount invoiced against it (the invoices naming it; a
cancelled invoice counts for nothing), and one with money received or an invoice naming it is never deleted: when that
floor holds it up, the order shows **Payment Plan Differs**. An order with more
than one generated plan is left as it is, and so is a cancelled order's
generated plan (Prepare Billing refuses a project whose order is **Cancelled**, so it adds
no billing plan to it: link the project to its current order, and the next run
bills onto that order).

## The plan of a contract whose value changes

When a change order takes effect and moves a contract's **Contract Value**,
the contract's own plan follows it as far as it safely can (Change on the
contract itself leaves the plan alone). The
contract's own plan is its steps that name no order; an order's steps follow
the order's total, above. When the contract has exactly one such step and
nothing has been received on it, that step takes the new value. Otherwise the
plan stays as it is, and the contract's owner is told in the inbox to adjust
it by hand: when there are several steps, money has been received, the step
was made by a billing run, or the new value is 0 (on a framework agreement, no
ceiling). A contract with no plan of its own is left alone.

## The plan of a cancelled order

When an order becomes **Cancelled**, HotCRM takes its plan off the books:
each milestone that has received nothing is deleted, and a milestone that
has received part of its amount is lowered to what was received, so its
**Open** reads zero. A milestone received in full stays as it is. The
payments stay on the order and in the account's **Received**. When part of
a milestone was received, the plan then adds up to less than the order's
total on purpose, so a cancelled order does not show **Payment Plan
Differs**. A cancelled order is
never reopened, so nothing brings the deleted milestones back; the
**Cancel Order** button says so before you confirm.

## Who may change the plan

Reps, sales managers and administrators add, change and remove the milestones
of any account they can read; editing the account or the contract is not
needed. Everyone who can read an account and its contracts reads its
milestones. Finance reads them and never changes them.

**Record Payment** on a milestone is finance's shortcut: it is shown only to
those who may record payments (the Accounts Receivable position and
administrators), and opens a new payment with the milestone, its order and its
contract filled in and the Open amount suggested. It records a payment; it
changes nothing on the milestone and names no invoice, because invoices and
payments are not linked. It refuses, recording nothing,
a milestone whose order is cancelled and a milestone already received in full
(its Received has reached its Planned Amount), and says which.

**Request Invoice** on a milestone is the rep's: it is shown to those who may
create invoice requests, asks for a tax rate and creates a draft invoice
request with the milestone's account, order and contract and one line for its
Planned Amount, then opens it for editing. The request is copied from the
milestone, not linked to it: the milestone shows no invoiced figure, and
changing it later changes nothing on the request.

## What the figures count

| Figure | What it counts |
| --- | --- |
| **Received** | The payments that name the milestone. |
| **Open** | **Planned Amount** minus **Received**. Below zero means more was received than planned. |

Neither is typed in: they move when finance saves a payment. Invoices run
beside the plan and name the order or the contract, not a milestone.

**Accepted Date** is the day the customer signed a milestone off. A person
records it; nothing sets it for you.

## Planned This Month and Overdue Payment Plans

**Follow-up → Planned This Month** in the **Order to Cash** app, also a view of
**Collection Plan → Payment Plans** in **Sales**, lists the
milestones whose **Planned Date** falls in the current calendar month. It
changes on the first of each month.

**Follow-up → Overdue Payment Plans** lists the milestones whose **Planned
Date** is before today and that still have an **Open** amount, the oldest
first. **Open** can be filtered on in any list of payment plans. A cancelled
order leaves nothing here (its plan is trimmed, above). A milestone written
by hand on a **Draft** order is listed like any other once its date passes:
the draft may still be confirmed, so its plan is kept.

## Totals on the order

The order carries **Planned**, **Invoiced**, **Received**, **Unpaid** and
**Uninvoiced**, in its **Pricing** section, over the milestones, invoices and
payments that name the order. **Invoiced** counts issued invoices only.
**Unpaid** is the order's **Total Price** minus **Received**, and
**Uninvoiced** its total minus **Invoiced**. Either goes below zero when more
was received, or invoiced, than the total, and **Over-received** or
**Over-invoiced** then shows beside it by how much. A **Cancelled** order owes
nothing and reads zero in both, whatever was received or invoiced on it. They leave
the order when the module is disabled. Deal results count the order's own
total, never these figures.

## Totals on the contract and the account

The contract carries **Planned**, **Invoiced**, **Received**, **Unpaid** and
**Uninvoiced** over the records that name it. An invoice or a payment entered
on an order takes the order's contract, so the contract counts what was
recorded on its orders, each record once. A contract with orders owes what
was ordered: Unpaid and Uninvoiced read from its **Order Amount**, the total
of its **Confirmed** and **Completed** orders. A contract with no such order
(none at all, or only Draft and Cancelled ones) reads them from its
**Contract Value**. So a framework agreement worth 1,000,000 with 600,000
ordered and 100,000 invoiced reads Uninvoiced 500,000; a Draft order under it
adds nothing until it is confirmed. The account carries **Invoiced** and **Received** over all its
invoices and payments, including those with no order or contract.

The account's **Unpaid** and **Uninvoiced** add up the figures of the deals it
has signed, each deal once:

- every **Confirmed** or **Completed** order of the account, and
- every **Activated** or **Expired** contract that has no order.

A contract with orders counts through its orders, not its value, so a
framework agreement's ceiling is never owed. A payment, or an issued invoice,
that names such a contract and no order sits on none of its orders, so the
account subtracts it through the contract instead: each is subtracted once,
and naming its order later moves it there without counting it twice. Draft and cancelled orders, and
contracts not yet signed, count nothing. A deal paid or invoiced above its
amount counts below zero and offsets what the others still owe; when the
account's total is below zero, **Over-received** or **Over-invoiced** shows
by how much. An advance that names only the
account counts in **Received** and lowers no deal's Unpaid until finance
names the order, the contract or the plan it pays.

On the contract the totals sit in the **Contract Value** section, and on the
account in **Financials**. They move whenever a milestone, an invoice, a
payment, an order or a contract is saved, and nobody edits them. Everyone who
reads a contract reads its totals; the account's take a role that works with
the customer's money (sales, finance, marketing, service, project managers,
administrators). Someone who holds only CRM User, the set every member gets,
or a consultant reads the account without them.
