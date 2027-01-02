---
title: Contracts — Renewals & Expiration
description: The contract lifecycle after a win, printing and the signed copy, renewal reminders, auto-renewal deals and automatic expiration.
order: 3
# sources: flows/objects this doc documents. Schedules here are guarded by
# test/docs-drift.test.ts; build ignores unknown frontmatter keys.
sources:
  - flow:contract_renewal
  - flow:contract_expiration
  - flow:contract_approval
  - flow:contract_change_approval
  - flow:contract_change_applied_notice
  - object:crm_contract_change
  - object:crm_contract
---

# Contracts — Renewals & Expiration

For sales representatives and sales managers. Closing a deal isn't the end of
the relationship — it's the start of a contract you'll eventually renew.

## Contract status

A contract moves through these statuses, and only along these arrows: any
other status change is refused when you save. **Expired** and **Terminated**
are final — a renewal is a new contract.

```metadata
type: state_machine
object: crm_contract
name: contract_status_progression
```

## Contract approval

**Nobody sets a contract's status by hand.** The buttons on the contract and
the approval move it. **Submit for Approval** is the button at the top of a
**Draft** contract; the others are in its **⋯** menu:

- **Submit for Approval**, on a **Draft**, sends it to the **Contract
  Approval** flow and moves it to **In Approval**. Choose the **Billing
  Frequency** first: a submission without one is refused.
- While it is **In Approval** the contract is locked. The person who
  submitted it can **Recall** the request with the button at the top of the
  contract (at the bottom on a phone) or from **Approvals** on the home page.
- **Rejected** or **recalled**, it goes back to **Draft**: change it and
  submit it again.
- **Approved**, it moves to **Pending Signature**, and its terms are locked:
  the value, the dates and term, the payment terms, the billing frequency, the
  special terms, the contract type, the account, the contact and, in a group of
  companies, the seller company. To change them, use **Back to Draft** and
  submit it for approval again.
- **Uploading the signed copy** on a **Pending Signature** contract and saving
  activates it. Nothing else activates a contract, through the form or the API.
- **Terminate** ends a Draft or Pending Signature contract at once. It asks for
  a reason, which stays on the contract. On an **Activated** contract it makes a
  change order, and the contract ends once that is approved: see *Terminating
  an activated contract* below.

Who approves is drawn below from the flow's live definition, with the
condition on each branch. A Sales Manager approves every contract, and a Sales
Director also approves a contract over the amount the flow sets, and a
framework agreement whose value is 0. The amount is the contract's
**Approval Amount**, written when it is submitted: the order's amount for an
order contract, the contract value otherwise. It is the amount **Approvals** shows
beside the request.

```metadata
type: flow
name: contract_approval
```

- **Nobody approves their own contract.** When a Sales Manager submits, their
  own manager approves; a Sales Manager with no manager goes to another Sales
  Manager, and with no other one to an administrator. A position with nobody
  in it also goes to an administrator.
- **Nobody approves twice in a row.** When the person who approved the first
  level is a Sales Director, the second level is skipped.
- The approval page shows the contract as submitted: its amount, term, payment
  terms, account and order. Its attachments are on the contract: click **Open
  record**.

**Who is told**, in the Inbox and in each reader's language: every approver
when their level opens, and the submitter when the contract is rejected (with
the approver's comment), by the approval's own notices. Once it is approved,
the submitter is also asked to upload the copy signed by both sides, with a
link to the contract. When it is activated, the submitter and everyone in
Accounts Receivable are told. A recall tells nobody.

**An administrator's one entry.** **Set Status**, for administrators only, sets
the status by hand with a reason, for importing historical contracts and fixing
data. The status and the reason keep their history, so every use is recorded,
with who and when. Expired and Terminated stay final. It is also the one way to
end an Activated contract without an approval.

> **For administrators.** A manager who approves for a Sales Manager may not be
> able to open the contract they must approve when they hold neither the Sales
> Manager nor the Sales Director position (objectstack#44501). Until the platform
> fixes it, give that person one of the two positions.

**An activated or expired contract cannot be deleted**, by anyone,
administrators included: it is the record of what was signed, and a framework
agreement's orders would lose their contract with it. An expired contract
stays on record. Its menu offers no Delete, on the record and in a list row.

**A sales rep or a sales manager deletes only a Draft never submitted for
approval.** Once a contract has been submitted, even if it was rejected or
recalled back to Draft, it is terminated, not deleted, and the delete says
why. An administrator can still delete a Draft, In Approval, Pending
Signature or Terminated contract, to fix data.

**What a sales rep edits.** A rep creates a framework agreement or another
contract on an account they own and edits it while it is a Draft. In
Approval is held by the approval; on Pending Signature the rep uploads the
signed copy or sends it back to Draft; an Activated contract that the
rep owns is changed with **Change** or ended with **Terminate**, and each makes
a change order for approval. A contract deleted together with its
account, and the system's own deletes, are not held by this rule.

## Contract Term and the dates

A contract is saved only when its **Contract Term (Months)** is within one
month of the months its dates span. The **End Date** is the term's last day
and counts in it: a 12-month term from 2026-12-24 ends on 2027-12-23, the day
before the anniversary. When the start falls on a day the end's month does not
have, that month's last day completes it: one month from 2026-01-31 ends on
2026-02-27. Only a save that changes the term or a date is checked: Back to
Draft, Terminate or an edit of another field is not, so a term stored under an
older count is corrected on the next edit that changes the term or the
dates. On an Activated contract the term and the dates are locked, so there
the term is corrected only through a change order. The edit form sends every field again, and a field sent with the value
it already has is not a change. When a change order moves the End Date and
the term no longer fits it, the term is counted again from the dates the same
way.

## A contract's name

Every contract has a **Contract Name**, and it is the contract's title in
lists, pickers, approvals and notices; its **Contract Number** is the
first field of **Contract Information** (on a phone, in the **Details** tab), and
a picker shows it beside the name if there is room. A contract drafted from an
order is named as the order is, so one drafted from an accepted quote's order
carries the quote's name. Change it to whatever the customer calls the
agreement.

## Printing a contract and filing the signed copy

**Print Contract**, on the contract and in the contract list's row menu, prints
the contract as a document — the parties, the term, the value and billing,
and a signature block for each side — and your browser downloads
the PDF; nothing is filed on the contract. Anyone who can open the contract can
print it. Printing changes nothing else on the contract,
so print it as often as you need. It is the button at the top of the contract
once the contract is approved; on a **Draft** or **In Approval** contract it is
in the **⋯** menu.

The header names the company that sells: its **Legal Name** and **Tax Number**
from **Setup → Users & Organization → Business Units**, or the unit's name when
it has no legal name. In a group of companies the contract also shows **Seller
Company**: the company the contract belongs to, which you can change in Edit
while the contract is a **Draft**. It does not change who can see the contract.
A contract of somebody at the head office, not made from a company's order or
opportunity, belongs to no company: it shows no Seller Company and prints the
organization's name, without a tax number. **Move to Another Company** on the
contract gives it one; save it once more and the seller is filled. A
contract that already has a seller keeps it when it is moved: change it too.
When the contract becomes **Activated**, the seller's legal name and tax number
are copied onto it (the organization's name, for a contract of no company), so
a company renamed later still prints its old name there.

To find a seller chosen by mistake, open the list **Seller Is Not the Owning
Company**, in the view menu of quotes, orders, contracts, invoice requests and
invoices. It shows the documents whose Seller Company is not the company they
belong to, and those that name a seller and belong to no company. A document in
it is not wrong by itself: check it, and change the seller while it can still
be changed. With one company the list is empty.

The document carries only what the customer signs. What was planned, invoiced
and received under the contract, its **Status**, its **Description**, and
**Auto Renewal** and **Renewal Notice (Days)**, which are your own renewal settings, are not printed. If you agreed
renewal terms or a notice period with the customer, write them in **Special Terms**, which is printed.

A **Contract Value** of 0 is not printed as an amount on two forms. An
**Other** contract without a value, such as an NDA, prints no value and billing
at all; if you did agree a payment term on one, write it in **Special Terms**. A
**Framework Agreement** without a ceiling prints its **Billing Frequency**,
**Payment Terms** and **Billing Address** under **Billing**, without a value.

When the customer sends the contract back signed, upload it to the contract's
**Signed Copy**. If **Signed Date** is empty, it is filled with today's date on
that save; a date that is already there is kept, so type the real signing date
when it was another day.

**A contract is activated only with its signed copy.** On a **Pending
Signature** contract, the save that uploads the signed copy is the save that
activates it, and the file cannot be removed from an activated contract. A contract
that was already activated before this rule still expires or is terminated as
before, and an import or an integration still saves its other changes. The
**Edit** form asks for the **Signed Copy** before it saves any change to such a
contract, so upload the copy first.

**A contract is activated with its Billing Frequency.** A contract starts with
none chosen, and the save that moves it to **Activated** is refused until one
is. That is why a contract is submitted for approval only with one. A
contract that was already activated without one keeps saving its other
changes.

## Order contracts, framework agreements and other

A contract's **Contract Form** says where its value comes from. **Draft
Contract** on an order asks which form to draft. An **order contract**: its
value is the order's total, tax included, and while the contract is a draft it
follows the order — change the order and the contract's value changes with it.
Nobody types an order contract's value. A **framework agreement** (several
orders can go under one agreement, for long-term cooperation, delivery in
batches or ordering in phases; its value, typed by hand, is the ceiling):
drafted from an order, its value starts at that order's total, the order is
placed under it, and the order is its **Source Order**. A contract you create
by hand is a framework agreement or **Other** (no amount, such as an NDA); you
choose while it is a draft.

Once an order contract is activated, its value stays as signed. If the order
changes afterwards, the contract shows **Differs from the Order Amount**.

No new contract is created for an account still **Pending** or **Rejected**
in account approval, by hand or with Draft Contract on an order; the message
says why without naming the account. Its existing contracts are edited and
activated as usual.

## A framework agreement's quota

A framework agreement's value is a ceiling for the orders placed under it. Its
**Order Totals** show how far the orders have gone: **Order Amount** is the
total of the **Confirmed** and **Completed** orders linked to the contract,
tax included, and **Remaining Quota** is the contract value less that
amount. A Draft or a Cancelled order counts in neither, nor in the contract's
Unpaid and Uninvoiced; confirming a Draft adds it. Remaining Quota below zero
means the orders have gone over. On an order contract, **Order Amount** is its
order's total whatever the order's status but Cancelled.

Linking an order to a framework agreement, or raising a linked order's total,
so that the orders go over the contract value saves the order and shows a
warning. A Draft order is checked as if it were confirmed, so the warning
comes in time to change it, and confirming an order that takes the contract
over warns again. An edit that does not add to the order's total, or lowers
it, gives no warning. An order line that takes its order over saves without the
warning; the contract's Remaining Quota shows it. The quota is the contract's
current value: once Change gives an activated contract a new value, Remaining
Quota counts from it. Since Contracts 10, an order that goes over is approved
when **Confirm Order** is clicked, and orders within the quota are judged by
their discount and amount: see [Orders](./crm_sales_orders.md).

A framework agreement with a value of 0 has no ceiling, for an agreement signed
before its total is agreed. No order under it warns, Order Amount still adds
up its orders, and Remaining Quota stays empty: there is no total to count down
from. Once a total is agreed, set it through Change; Remaining Quota then
counts down from it, and orders that take the contract over warn as above.
Every order under an agreement of 0 is approved when it is confirmed.

## Changing an activated contract

An activated contract's **Contract Value**, **End Date** and **Payment Terms**
change only through a change order (below). **Change** on the contract makes
one: give the reason and the new terms, and **Submit for Approval**. The
contract keeps its values until the change order is approved and the
supplementary agreement is uploaded on it. On an order contract, **Take Order
Amount** takes the order's current amount; no value is typed. Change is
offered to the contract's owner, a sales manager and an administrator; a
change saved any other way, the API included, is refused. The contract stays
activated, and its **Activity** tab shows every value before and after, with who
changed it and when.

The terms lock on activation: from then on the **Account**, **Start Date**,
**Contract Term (Months)**, **Billing Frequency**, **Contract Type**, **Special
Terms**, **Signed Date**, **Signed By** and **Signed Copy** are read-only too,
and a direct change to one is refused by name. A supplementary agreement goes on
the change order. The fields for running the contract (name, description,
document, primary contact, opportunity, billing address, owner and renewal
settings) stay editable. An **Expired** contract keeps the same locks: it stays
on record as it was signed, and a renewal is a new contract. A **Terminated**
contract is not locked, because a draft can be terminated too.

## Change orders

A **Change Order** changes an activated contract's **Contract Value**, **End
Date** or **Payment Terms**, and only after it is approved and the
supplementary agreement is signed. The contract's owner, a sales manager or an
administrator makes one with **Change** or from the contract's **Change
Orders** tab, with a
reason and at least one new term; an order contract takes its order's amount
with **Take Order Amount**. A contract has one open change order at a time.

```metadata
type: flow
name: contract_change_approval
```

- **Who approves** is the contract approval's two levels, drawn above from the
  flow: a sales manager, and a Sales Director too when the **Value After
  Change** is over the amount the flow sets, or a framework agreement is set to
  0. There is no finance level.
- **While it is decided** the contract keeps its old values; the submitter can
  recall it.
- **Approved**, the submitter is told to upload the supplementary agreement
  signed by both sides on the change order. **That upload applies it**: the
  contract takes the new values and its **Version** goes up by one, and
  Accounts Receivable is told. Until then the contract shows its old values.
- **Rejected, recalled, or voided** (an approved change order never signed,
  voided by its submitter or a sales manager with **Void** in its **⋯** menu):
  the contract is unchanged, and the change order stays on record.
- **A framework agreement's value** may not go below what is invoiced plus
  requested, or below what is received: checked when the change order is made
  and again when the agreement is uploaded.
- **A framework agreement's quota** stands beside the change: the change order
  shows the **Ordered Amount** under the agreement now and the **Remaining
  Quota After Change**. A new value below what is ordered warns and still
  saves; the orders already placed stand. A value after the change of 0 means
  no ceiling, so the remaining quota is empty.
- **The payment plan** follows the change when it applies, if the contract's
  own plan (steps on the contract, not on its orders) is a single step with
  nothing received: that step takes the new value. Otherwise the contract's
  owner is told to adjust the plan by hand. An order's plan follows the
  order's amount, not the contract's value.

## Terminating an activated contract

**Terminate** on an Activated contract makes a change order of the kind
**Termination** with your reason, and submits it. The same people make it, the
same two levels approve it, on the contract's value, and it counts as the
contract's one open change order.

- **While it is decided** the contract stays Activated and everything on it goes
  on. The change order shows the approvers what is still open: **Unpaid on the
  Contract**, **Uninvoiced on the Contract**, and, on a framework agreement, the
  **Confirmed Orders** not yet completed. They inform and block nothing.
- **Approved**, the contract is Terminated at once, with the **Termination
  Reason** and the day in the organization's time zone (**Terminated On**). It
  waits for no supplementary agreement; you can attach a signed one to the
  change order afterwards, once. Only an administrator can correct the reason.
  Accounts Receivable gets no notice of it.
- **Rejected or recalled**, the contract stays Activated.
- **If the contract expires first**, it stays Expired. Approving the termination
  then changes nothing: the change order is Voided, and **Why Nothing Changed**
  says so.
- **Any other way is refused for everyone but an administrator**, through the
  API or an import too. If you do not see **Terminate**, ask the contract's
  owner or a sales manager. An administrator can end the contract with **Set
  Status** and its reason.
- A Terminated contract gets no renewal task and no renewal deal. What they had
  already created stays. A contract terminated before this rule needs no reason.

## Renewals and expiration are watched for you

Two automatic jobs make sure a contract never lapses unnoticed, on a deployment
that runs scheduled work, the default since ObjectStack 19.1.0. A deployment
that switches scheduled work off boots both unbound: no
renewal task, notification or deal is created, and an activated contract past
its end date stays activated until someone changes it.

### Renewal reminders (automatic)

Each contract carries its own **Renewal Notice Days** — how far ahead to start
the renewal conversation. It cannot be longer than the renewal sweep looks
ahead, because a longer window could not fire on time, so a save asking for one
is refused. A daily sweep finds **activated** contracts whose
**end date** has entered that notice window and:

- creates a **high-priority renewal task** for the owner (due on the contract's
  end date), and
- notifies the owner to start the renewal conversation.

### Auto-renewal → a deal already in your pipeline (automatic)

If a contract has **Auto-Renewal** switched on, the same sweep also opens a
renewal **opportunity** (type *Existing Customer — Renewal*), pre-filled from
the contract value — so the renewal is already sitting in your pipeline to work,
not something you have to remember to create.

### Expiration (automatic)

A contract that passes its **end date** without being renewed is automatically
marked **Expired**, and the owner is notified. Renew before the end date to
avoid the lapse.

### Ended, to follow up

The **Ended, to follow up** list of Contracts holds the contracts that ended
in the **last 90 days** — **Activated** or **Expired**, since the nightly sweep
above marks an ended contract Expired — so a renewal or a close-out is not
missed. **Terminated** contracts are not on it. Nothing marks a contract as
handled: it leaves the list 90 days after its end date, or when its end date
changes.

---

**Related:** the deal a contract comes from — see
[Opportunities](./crm_sales_opportunities.md).
