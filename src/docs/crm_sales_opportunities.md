---
title: Opportunities — Stages, Alerts & Approvals
description: Opportunity stages, the stalled-deal nudge, the won-deal alert and large-deal approvals — every automated rule, and where its threshold is set.
order: 2
# sources: flows/objects this doc documents. Its thresholds are not written
# here (#2706): the embeds draw the live flow and stage machine, and
# test/docs-drift.test.ts keeps the numbers out; build ignores unknown
# frontmatter keys.
sources:
  - flow:opportunity_approval
  - flow:opportunity_stagnation
  - flow:opportunity_won_alert
  - object:crm_opportunity
---

# Opportunities — Stages, Alerts & Approvals

For sales representatives and sales managers. This covers working a deal from
its first stage to a close, and — more importantly — the rules the system
applies automatically along the way.

## Stages

Opportunities advance through these stages. The view below is drawn from the
app's stage rules as they stand: for each stage it lists the stages a deal
normally moves on to. A move off them still saves, and the save comes back
with a warning. Any open stage can close straight to **Closed Won** or **Closed Lost**,
so a deal won early saves without one. **Closed Won** and **Closed Lost** are
where a deal ends.

```metadata
type: state_machine
object: crm_opportunity
name: opportunity_stage_progression
```

**Probability (%)** follows the stage. Each stage carries a fixed percentage,
kept with the stage list in the app's configuration, and every time a deal is
saved on its own its probability is set from its stage; a new deal takes the
value of the stage it is created at. The field is shown on the deal but cannot
be edited: to change it, move the deal to another stage. A write through the
API or an import that sends a different probability is refused.

Keep the **amount**, **stage**, and **close date** current — the automation
below keys off all three.

**What the amount means once a deal is won.** While a deal is open, its amount
is the sum of its product lines (or the figure typed on a deal with none). A
deal won by accepting a quote is won at the price agreed: its amount becomes the
quote's subtotal less the quote's discount. Tax and shipping are not counted.
**Pre-Discount Amount** keeps the sum of the lines before that discount, so the
discount given stays visible. A deal closed by hand keeps the amount it had.
Every won figure — dashboards, forecasts, campaign revenue — reads the amount.

**Win Reason** appears only on a deal closing as **Closed Won**, and **Loss
Reason** only on one closing as **Closed Lost**: pick the stage first and the
reason field shows up next to it. The same holds for imports and integrations,
which cannot put a reason on an open deal.

## Moving several deals at once

**Update Stage** on a list's selection bar moves each ticked deal on its own,
as an edit by you: a deal you may not edit, or one locked by a pending
approval, stays put and is listed with its reason. It offers the open stages
only; close a deal as **Closed Won** or **Closed Lost** on its own record,
where the reason is entered.

## Stalled-deal nudge (automatic)

Unless the deployment has turned scheduled work off (an administrator setting),
a daily sweep finds any open opportunity that has sat in its current stage
longer than the stalled-deal window. The time of day it runs and the length of
the window are set on the **Stalled Deal Alert** flow. The owner is notified — the owner alone, not
their manager — and a **high-priority follow-up task** is created. Advance the
stage or re-qualify the deal to clear it.

## Won-deal alert (automatic)

When a large deal is marked **Closed Won**, the owner is notified
automatically — the owner alone, not their manager. What counts as large is the
amount set on the **Large Deal Won Alert** flow, the same line that sends a
deal for approval below; a deal at exactly that amount counts. The alert reads
the amount the deal is won at, so a deal won through a discounted quote is judged
on the quote's net amount: one brought under the line by its discount sends no
alert. Approval, below, is judged before the deal is won, on the amount before
any quote discount.

## Customer Since (automatic)

When a deal is won, its account becomes a **Customer**, and the account's
**Customer Since** takes that day, in the organization's time zone. An activated
contract, or a person who sets the type by hand, does the same. It is filled
once: a second sale does not move it, and neither does **Former Customer** and
back.

An account that was already a customer before HotCRM kept this date stays empty,
also when it buys again. A sales manager or an administrator can fill it in or
correct it. Everyone else with a role reads it; a user with only the default
**CRM User** set and no role can change it on accounts they own.

If the type was set to **Customer** by mistake, set the type back first, then
have a sales manager or an administrator clear the date: the first real sale
then fills it in. To see the customers won this year, filter the **Accounts**
list on **Customer Since** from 1 January.

A deal that is created already **Closed Won**, by an import for instance, leaves
the account's type and **Customer Since** as they are.

## Large-deal approval — submitted when you are ready

A deal whose **amount** reaches the approval threshold an administrator sets
on the **Large Deal Approval** flow needs approval, but reaching it sends
nothing: the deal shows **Submit for Approval**, and you press it when the
deal is ready, at any open stage. Before it is sent you confirm the amount,
because the approval decides the amount at submission. A Sales Manager
reviews every such deal; a deal above the flow's second, higher amount also
needs a Sales Director's sign-off. The flow below is drawn from its live
definition, so it always shows the steps your deployment runs, and the
condition on each branch.

```metadata
type: flow
name: opportunity_approval
```

**The deal is not locked while it is pending.** You keep working it: add
products, change the amount, move it between Prospecting, Qualification and
Needs Analysis, and prepare quote drafts. The approver reads the amount you
submitted, as **Approval Amount**, beside the deal's live amount, its product
lines, its account and its close date. Its **Approval Status** shows the live
state. At the top of the page the approver has **Approve** and **Reject**, and
the person who submitted it has **Recall** and **Send reminder**. Both also
have an **Approvals** tab, which names the step (for example **Sales Manager
Review**), who submitted it and who it is waiting on. On full approval it is
stamped **Approved** (with date), and its **Approved Amount** is the amount it
was submitted at, not the amount at the moment of approval. On rejection it
is stamped **Rejected**. Either way you hear the outcome once in the app —
**Request approved** or **Request rejected**, with the approver's comment —
and once by email. If someone else submitted your deal, that notice goes to
them, and you get **Deal approved** or **Deal rejected** in the app instead.
After a rejection or a recall, revise the deal and press **Submit for
Approval** again: saving never sends it. Approvers act from
**Approvals** on the home page.

**Until it is approved**, a large deal cannot move to **Proposal** or
**Negotiation** and cannot be **Closed Won**, and its quotes stay drafts:
Generate Quote leaves the deal's stage as it is, and a quote cannot be
submitted for review. A deal already at Proposal or Negotiation keeps its
stage. **Closed Lost** needs no approval. When the approval lands, a deal that
already has a quote moves to **Proposal** by itself.

**Who approves.** A Sales Manager approves; when a Sales Manager submits, their
own manager does. Over the second amount a Sales Director signs off too,
unless the person who approved the first level is a Sales Director: nobody
approves twice in a row. The Submit for Approval button is refused, with a
sentence, on a deal under the threshold, on a closed deal, on one already
pending, on one already approved for at least its amount, and while a
Qualification or Status Change approval of the deal is pending (a deal has
one pending approval at a time).

**Nobody approves their own deal.** The person who submitted the deal is never
one of its approvers, even when they hold the Sales Manager or Sales Director
position. When nobody else holds the position (they are its only holder, or
nobody holds it), the step goes to the organization's administrators, the
submitter left out, and an administrator cannot reassign it back to them. In
an organization whose only administrator is the submitter, nobody can approve
it: the request waits until the submitter recalls it, or a colleague is added
and the request is reassigned to them; if nobody holds the position, the
request waits on it, and the first person given it can decide it. The deal
qualification, status-change, account and lead-conversion approvals follow the
same rule.

**An approval covers the amount it was granted for.** If the amount later
rises above the **Approved Amount**, nothing is sent again and you keep
working the deal. A quote above it is judged when the quote is approved. A
deal closed won without a quote is refused above its Approved Amount: submit
it for approval again first. A lower amount needs nothing, and the Approved
Amount stays as the ceiling. A deal approved before the Approved Amount
existed takes its amount as it stands the next time it is saved; until then a
bulk update cannot raise its amount.

**A large deal is won only once it is approved.** Moving it to **Closed Won**
is refused unless its **Approval Status** is **Approved** — whether the
request is pending, was rejected, was recalled, or was never sent. Accepting
a quote closes its deal as won, so the same rule holds a quote's acceptance.

**Only an administrator can create a large deal already won.** An
administrator (the organization's owner, an organization admin or a platform
administrator) can create such a deal directly at **Closed Won**, for instance
to import historical won deals. Anyone else's create is refused, from the New
form and from an import alike: create the deal at an open stage, submit it for
approval, and close it once approved. Moving an existing deal to **Closed
Won** still needs the approval, for an administrator too. As with every record
a person links to, the deal's account must be one its creator can open: an
organization admin who holds no other permission set opens only the accounts
they own, so the person who loads historical won deals across every account
holds **System Administrator**.

> **Known limit.** The rule does not know whether the Large Deal Approval flow
> is switched on. If an administrator switches that flow off, no large deal
> can be closed won by hand, because nothing can approve it.

---

## Private deals

Tick **Private** on a deal and only its owner can see it. That includes the
people who otherwise read every deal in the organisation, such as a Sales
Manager or a Marketing User: the deal drops out of their lists and reports, and
a link to it opens a page saying the record does not exist or may have been
deleted. Nothing is wrong with the deal; it is hidden from them. To share it
again, the owner clears **Private**.

One exception: while the deal's approval waits on someone (a sales manager, or
the director on a large deal's second step), that person can open the deal to
decide it. They lose it again as soon as the request is approved, rejected or
recalled, and they cannot edit it.

**Related:** a deal starts life as a lead — see [Leads](./crm_sales_leads.md);
once it is won, the relationship continues as a contract — see
[Contracts](./crm_sales_contracts.md); the tasks, calls and meetings that move
it along — see [Activities](./crm_sales_activities.md).
