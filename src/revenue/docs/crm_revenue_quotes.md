---
title: Quotes — Generation & Expiration
description: Generating a quote from an opportunity, how its totals are computed, its status, and automatic expiration.
order: 1
# sources: flows/objects this doc documents. Defaults and schedules here are
# guarded by test/docs-drift.test.ts; build ignores unknown frontmatter keys.
sources:
  - flow:quote_generation
  - flow:quote_expiration
  - flow:quote_discount_approval
  - object:crm_quote
---

# Quotes — Generation & Expiration

For sales representatives and sales managers. A quote prices a deal for the
customer; this guide covers what the system fills in for you and what it does
on its own.

## Generating a quote

Generate a quote from an opportunity. The quote screen asks for:

- **Quote name**
- **Valid for (days)** — default **30**
- **Discount %** — default **0**

The opportunity's product lines are copied onto the quote, one line item each
(product, quantity, sales price, line discount, description). A copied line is
priced like one you add yourself: its list price comes from the quote's price
book. Afterwards the two sides are separate: editing a quote line does not
change the opportunity, and the other way round. The quote's subtotal stays on
the quote too: until a quote is accepted, the opportunity's **Amount** is the
figure typed on it, or the sum of its own product lines once it has them.

The system computes the math for you: subtotal = the sum of the copied lines
(the opportunity amount when it has no product lines), discount amount =
subtotal × discount %, and **total = subtotal × (1 − discount%)**.

When you submit, the dialog shows **Quote Created**: the quote is saved as a
**Draft**, and its name is a link that opens it. **Done** on that screen just
closes the dialog; the quote is already there either way. If a line could not
be copied (its product has no active price in the quote's price book, or its
discount is above the line ceiling), the dialog says how many are missing; the
other lines are copied, and you add the missing ones on the quote.

## Quote status

A quote usually moves along these arrows. A move off them still saves, and the
save comes back with a warning that spells out the usual path. **Accepted** and **Expired** are where a quote ends; a
rejected quote can go back to **Draft** to be reworked.

```metadata
type: state_machine
object: crm_quote
name: quote_status_progression
```

### Moving a quote along

Each arrow you take by hand has a button on the quote, shown only on the
statuses it leaves from: **Submit for Review** on a Draft, **Mark Presented** on
a quote In Review, **Accept** on a Presented quote, **Reject** on a quote In
Review or Presented, and **Revise** (back to Draft) on a quote In Review or
Rejected. **Accept** needs the quote's signed copy and its opportunity's approvals (below); it asks first and names them, because it cannot be walked back from the
quote: it freezes the quote, closes its opportunity as won and creates its
order. The buttons are offered to whoever may edit the quote. The move to
**Expired** has no button; the daily job below makes it. A quote is presented
with **Mark Presented** only, so a **Draft** goes through **Submit for Review**
first; printing never changes the status. **In Review** names a step, not a
reviewer: only a quote discounted above the approval line goes to a sales
manager (see the discount approval below). At or below it nobody else reviews
the quote, and the rep clicks **Mark Presented** when sending it.

A new quote starts as **Draft**, **In Review** or **Presented**. The New form
does not offer Accepted, Rejected or Expired, and a save that creates a quote at
one of them is refused.

### Discount approval

**A quote discounted above the approval line needs a sales manager's approval
before it is presented.** The line is set by an administrator on the **Quote
Discount Approval** flow. Above it counts on the quote's own **Discount %** or
on any one line's; a discount exactly at the line needs no approval. The
drawing below is made from the flow's live definition, so it always shows the
steps your deployment runs.

```metadata
type: flow
name: quote_discount_approval
```

- **Submit for Review** sends it to the **Sales Managers**, in their approvals
  Inbox, and **Discount Approval** reads **Pending**. The submitter never
  approves their own quote.
- **While it waits, the quote and its lines are locked**: its discount, prices,
  lines and status cannot change, and **Mark Presented**, **Reject** and
  **Revise** are not shown, and are refused if called, through the API for
  instance. The submitter takes it back with **Recall** on the approval, which
  returns it to **Draft**.
- **Approved**: **Approved Discount %** records the discount the manager
  approved, and the quote can be presented. **Rejected**: it goes back to
  **Draft**.

The check is on the move to **Presented**, however it is made: **Mark
Presented**, **Edit** or the API. A discount deepened after the
approval needs a new one: **Revise** the quote and submit it again.

### Settled quotes

An **Accepted**, **Rejected** or **Expired** quote is settled. It shows no
**Edit**, and its line items show no **New**. Only its **Internal Notes** can
still be changed. A **Rejected** quote is reworked by clicking **Revise**: it goes
back to **Draft**, where its fields and lines can be edited again.

## Printing a quote

**Print Quote**, on the quote and in the quote list's row menu, prints the quote
as a document, and your browser downloads the PDF, named after the quote.
Nothing is filed on the quote. Anyone who can open the quote can print it.

The header names the company that sells, with its tax number. In a group of
companies that is the quote's **Seller Company**, which you can change in Edit;
it does not change who can see the quote. A quote of somebody at the head office,
not made from a company's opportunity, belongs to no company and prints the
organization's name, without a tax number. When the quote is **Accepted**, the
seller's legal name and tax number are copied onto it and no longer change.

The document carries only what the customer should read. The discount approval,
the **Price Book**, the quote's **Status** and its **Internal Notes** are not
printed.

Printing does not present the quote and changes nothing on it, so print it as
often as you need. Once you have sent it, click **Mark Presented** (a
**Draft** goes through **Submit for Review** first). That is the one way a
quote is presented: it is refused for a quote with no **Contact**, for a quote
above the discount line that no manager approved, and for one whose approval
is still pending (see Discount approval above).

## Filing the signed copy

When the customer signs the quote, upload what they sent back to the quote's
**Signed Copy** while it is **Presented**. **A quote is accepted only with its
signed copy:** **Accept**, like any save that moves the quote to **Accepted**,
is refused and names **Signed Copy** until the file is there. A quote accepted
before this rule stays accepted as it was.

## When a quote is accepted

Accepting a quote wins its opportunity and creates its **order**: a **Draft**
order with the quote's lines and totals, whose **Source Quote** is this quote.
It is listed on the quote's page. Each accepted quote gets one order.

The opportunity is won at the quote's net amount: its **Amount** becomes the
quote's **Subtotal** less its **Discount Amount**. Tax and shipping are not
revenue and are left out, so it is not the quote's **Total Price**. The
opportunity's **Pre-Discount Amount** keeps the sum of its lines before the
quote's discount. An opportunity that was already closed keeps its amount.

**A quote priced as a large deal needs its opportunity approved as one.**
Accepting is judged on the larger of the opportunity's **Amount** and the
quote's **Subtotal**, both before the quote's discount. When that reaches the
large-deal line (the amount set on the **Large Deal Approval** flow) and the
opportunity is not approved for it (not approved, or approved for an amount
below the quote's Subtotal), **Accept** is refused: bring the opportunity's
amount up to the quote's and save it, which sends it for approval, then accept
the quote once it is approved.

**No contract is drafted by itself any more.** Until this release, accepting a
quote also drafted a contract. When the sale needs one, open the order and
click **Draft Contract**: it drafts the same contract, at the order's total,
and names it on the order (see [Orders](./crm_sales_orders.md)). A
moment later you get a notice, **Contract drafted**, with the contract number
and a **View** link to it. The contract's term and contract type are starting
values, so check them before you activate it.

An administrator who wants every accepted quote to draft its contract, as before
this release, switches the **Accepted Quote Drafts a Contract** flow on, and the
quote's order then names that contract. **Accepted Quote Creates an Order** can
be switched off where orders are not used. The way there: **Setup → Installed Apps**, expand the 6 modules of **HotCRM**, then **HotCRM Revenue** → **Customize in App Studio** → **Flow** → the flow, then the switch beside *Switched off for this deployment* (or *on*). Both choices are kept across restarts and upgrades.

A quote cannot be accepted while its account is still **Pending** or
**Rejected** in account approval, and so the order it would create is not
created either. Creating, revising and presenting the quote stay open; accept
it once the approver has decided the account. The message names no account.

## Quote auto-expiration (automatic)

Where the deployment has switched scheduled work on, a daily job marks any
still-open quote past its expiration date as **Expired**. The time of day it
runs is set on the **Quote Auto-Expiration** flow. A default install
boots that job unbound, and a lapsed quote keeps its status until someone
changes it. Re-issue a fresh quote if the deal is still live.

---

**Related:** the deal a quote prices — see
[Opportunities](./crm_sales_opportunities.md).
