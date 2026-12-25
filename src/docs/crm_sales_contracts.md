---
title: Contracts — Renewals & Expiration
description: The contract lifecycle after a win, printing and the signed copy, renewal reminders, auto-renewal deals and automatic expiration.
order: 3
# sources: flows/objects this doc documents. Schedules here are guarded by
# test/docs-drift.test.ts; build ignores unknown frontmatter keys.
sources:
  - flow:contract_renewal
  - flow:contract_expiration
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

**Internal Review is not an approval.** Setting it opens no approval request
and names no approver: it marks a contract the business is checking before it
is signed. Whoever can edit the contract — a sales manager or an
administrator — moves it on to **Activated** once the signed copy is there.

**An activated or expired contract cannot be deleted**, by anyone,
administrators included: it is the record of what was signed, and a framework
agreement's orders would lose their contract with it. To remove an activated
contract, set its **Status** to **Terminated** first, then delete it; an
expired contract stays on record. A Draft, Internal Review or Terminated contract
can still be deleted by an administrator. A contract deleted together with its
account, and the system's own deletes, are not held by this rule.

## A contract's name

Every contract has a **Contract Name**, and it is the contract's title in
lists, pickers, approvals and notices; its **Contract Number** stands beside
it, and a picker shows the number under each name. A contract drafted from an
order is named as the order is, so one drafted from an accepted quote's order
carries the quote's name. Change it to whatever the customer calls the
agreement.

## Printing a contract and filing the signed copy

**Print Contract**, on the contract and in the contract list's row menu, prints
the contract as a document — the parties, the term, the value and billing,
**Auto Renewal** and a signature block for each side — and your browser downloads
the PDF; nothing is filed on the contract. Anyone who can open the contract can
print it. Printing changes nothing else on the contract,
so print it as often as you need.

The document carries only what the customer signs. What was planned, invoiced
and received under the contract, its **Status**, its **Description** and its
**Renewal Notice (Days)**, which is your own reminder, are not printed. If you agreed a notice period with
the customer, write it in **Special Terms**, which is printed.

When the customer sends the contract back signed, upload it to the contract's
**Signed Copy**. If **Signed Date** is empty, it is filled with today's date on
that save; a date that is already there is kept, so type the real signing date
when it was another day.

**A contract is activated only with its signed copy.** The save that moves a
contract to **Activated** is refused, naming **Signed Copy**, until the file is
there, and the file cannot be removed from an activated contract. A contract
that was already activated before this rule still expires or is terminated as
before, and an import or an integration still saves its other changes. The
**Edit** form asks for the **Signed Copy** before it saves any change to such a
contract, so upload the copy first.

**A contract is activated with its Billing Frequency.** A contract starts with
none chosen, and the save that moves it to **Activated** is refused until one
is. A contract that was already activated without one keeps saving its other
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
Quota counts from it.

A framework agreement with a value of 0 has no ceiling, for an agreement signed
before its total is agreed. No order under it warns, Order Amount still adds
up its orders, and Remaining Quota stays empty: there is no total to count down
from. Once a total is agreed, set it through Change; Remaining Quota then
counts down from it, and orders that take the contract over warn as above.

## Changing an activated contract

An activated contract's **Contract Value**, **End Date** and **Payment Terms**
change only through **Change**: give the reason and upload the signed
amendment, or nothing is saved. On an order contract, **Update from Order**
takes the order's current amount; no value is typed. The contract stays
activated, and its history keeps every value before and after, with who
changed it and when.

## Renewals and expiration are watched for you

Two automatic jobs make sure a contract never lapses unnoticed, on a deployment
that has switched scheduled work on. A default install boots both unbound: no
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

---

**Related:** the deal a contract comes from — see
[Opportunities](./crm_sales_opportunities.md).
