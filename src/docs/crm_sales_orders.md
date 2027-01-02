---
title: Orders — What the Customer Bought
description: Recording an order and its lines, how the totals follow the lines, confirming an order, and the delivery fields.
order: 4
# sources: objects this doc documents (test/docs-drift.test.ts).
sources:
  - object:crm_sales_order
  - object:crm_sales_order_line
---

# Orders — What the Customer Bought

For sales representatives and sales managers. An order records what a customer
bought this time: the products or services, how many, and at what price. A
contract, when there is one, records what the two sides agreed; an order can
sit under a contract, and most orders have none.

Find orders under **Orders** in the Sales app, and on the account's page in the
**Orders** list. An order placed under a framework agreement also appears on
that contract's page, and counts against the contract's value: an order, or a
higher total on one, that takes the orders under a framework agreement over its
value is saved with a warning, and is approved when it is confirmed (see
[Contracts](./crm_sales_contracts.md) and *Orders under a contract* below).

An order's **Contract** is always one of the order's own account. The form
offers only that account's contracts and clears **Contract** when the account
changes; a save that names another account's contract anyway, through the API
for instance, is refused with the message on **Contract**. An order saved that
way before this rule existed is refused on its next edit until its contract
or its account is corrected.

Only an **Activated** framework agreement can be chosen for an order. The
**Contract** picker lists the account's framework agreements that are
Activated, and a save that names any other contract (a Draft, In Approval,
Pending Signature, Expired or Terminated one, an order contract, or an *Other* contract) is
refused with a message saying so. An order contract is linked only by
**Draft Contract** below. This is checked only when someone changes
**Contract**: clearing it is always allowed, and an order whose contract has
since expired or been terminated keeps it and still saves. Such a contract
takes no new orders; once a new contract is Activated, link the order to it,
and its payment plan, invoices and payments follow. Imports by the system and
the system's own updates are not checked.

An order whose **Order Date** falls outside the contract's **Start Date** to
**End Date** is saved with a warning, not refused: an order taken while a
renewal is still being signed is often dated before the new contract starts.

## Recording an order

**New** on the Orders list, or in the account's **Orders** list, opens the
order form. An order needs a name and an account; it starts as **Draft** and
its order date is today unless you change it. The **Customer PO Number** is
the number on the customer's own purchase order, so you can find the order
the way they will quote it. In a group of companies the order also shows
**Seller Company**, the company that sells: it is filled with the company the
order belongs to, you can change it in Edit while the order is a **Draft**, and
the order's invoice requests and invoices take it. It locks with the order's
lines and amount. It does not change who can see the order. The list **Seller
Is Not the Owning Company** shows the orders to check.

Add the lines in the order's **Order Lines** list. Choose a product and the line
takes its name and list price, and the sales price starts at the list price
until you type another. A line for something the catalogue does not sell needs
no product: type its **Product Title** and its **Sales Price**.

An account still **Pending** or **Rejected** in account approval gets no
new order, by hand or from an accepted quote: its quotes cannot be accepted
until the approver decides it, and the message says so without naming the
account. Orders the account already has are edited, confirmed and collected
as usual. Draft Contract on such an account's order is refused the same way.

## Orders from accepted quotes

Where the Quotes and Products module is on, accepting a quote creates its order
by itself: a **Draft** order with the quote's lines and totals, whose **Source
Quote** names the quote. One accepted quote gets one order. **Source Quote** is
filled in by the system and cannot be changed by hand.

Accepting a quote no longer drafts a contract. Until this release it did, for
every accepted quote. An administrator who wants that back switches the flow
**Accepted Quote Drafts a Contract** on: **Setup → Installed Apps**, expand the 6 modules of **HotCRM**, then **HotCRM Revenue** → **Customize in App Studio** → **Flow** → **Accepted Quote Drafts a Contract**, then the switch beside *Switched off for this deployment*. The
quote's order then names the drafted contract. The flow **Accepted Quote Creates
an Order** can be switched off where orders are not used. Both choices are kept
across restarts and upgrades.

## Drafting the contract

A subscription or a project usually needs a contract; a product sale usually
does not. **Draft Contract** on the order first asks which form the contract
takes, then drafts it: a **Draft** contract typed
*Subscription*, on a 12-month term starting today, at the order's total, named
as the order is, with the order's account, contact, opportunity, owner and
payment terms. The type, the term and the dates are placeholders, not what
was sold, and **Billing Frequency** is left empty: complete them on the
contract and submit it for approval. The order then names the
contract under **Contract**, and you get a **Contract drafted** notice with a
link to it.

The question offers two forms:

- **Order Contract** (the default) covers this order only. Its value is the
  order's total and is never typed: while the contract is a draft, a change to
  the order's amount changes the contract's value too. Once the contract is
  activated it keeps the signed value.
- **Framework Agreement** is for a first order when more orders will follow
  under the same agreement. Its total starts at this order's amount: enter the
  total agreed for the whole framework agreement before you submit it. When you
  submit it with the total still equal to the order's amount, you are reminded
  to check it; the submission goes through. This order is approved with the
  agreement, not on its own (see below).
  Once the contract is activated, later orders of the same account can be
  linked to it under **Contract**; before that, a link chosen by a person is
  refused. This order is placed under it straight away.

Either way the contract names this order as its **Source Order**, and the
order's **Contracts** tab lists it; see [Contracts](./crm_sales_contracts.md).

Cancel at the question drafts nothing. Once you choose a form and continue, the
contract exists: the window that follows says which form was drafted, links to
it under **Open Contract**, and closing that window does not undo the
contract.

**Draft Contract** is offered only while the order names no contract: an order
placed under a framework agreement names that one. A **Cancelled** order is not
offered it, and nothing is drafted for one. The order needs a **Contact**,
because a contract names its primary contact; without one nothing is drafted.
A sales rep may run it. An order contract is never created by hand, by anyone;
a framework agreement or another contract a rep may also create by hand, on an
account they own.

## The totals follow the lines

The order's **Subtotal** is the sum of its lines, recalculated every time a
line is added, changed or removed. The **Discount Amount** and the **Total
Price** are calculated from the subtotal, the order's **Discount %**, the
**Tax** and the **Shipping & Handling**, so they always agree with each other.
On an order with lines the subtotal cannot be typed: a save that changes it to
anything other than the sum of the lines is refused, and you change the lines
instead. An order with no lines keeps the subtotal you type.

## Order status

An order moves through these statuses, and only along these arrows: any other
status change is refused. **Completed** and **Cancelled** are final.

Move an order with the buttons on its page: **Confirm Order** on a Draft
order (on an order with no contract it submits the order for approval, below), **Complete Order** on a Confirmed one, **Cancel Order** on either, and
**Back to Draft** on a Confirmed one. Only the moves the order can make are
offered, and each button asks first. The buttons are the only way to change
the status in the app: **Status** is read-only on the form, the page, the list
and the **Order Board**, whose cards cannot be dragged between status columns.
Imports and the API can still set it, along the same arrows.

**Cancelling needs a reason.** **Cancel Order**, the API and an import all ask
for the **Cancellation Reason**; blank spaces are not one, and neither is a
reason written on the order earlier. It shows on the cancelled order and stays
in its history. After the cancel only an administrator can correct it, through
an import or the API, and nobody can empty it. An order cancelled before this
rule needs none and can still be edited, or given one the same way. With the Order to Cash module on, an order
with an invoice that still counts cannot be cancelled: one that is issued, or
whose red reversal finance has not registered yet, even when you cannot open
it. An invoice of 0.00 does not hold the order, and finance can still enter an
invoice on a cancelled one. The message names the amount. Request the red reversal, or have finance
void the invoice, then cancel. When a **Confirmed** order is cancelled,
everyone in Accounts Receivable is told the reason, who cancelled it, the
amount received and the invoice requests still open; neither stops the cancel.
Cancelling a Draft tells nobody, a Confirmed order sent **Back to Draft** first
included.

```metadata
type: state_machine
object: crm_sales_order
name: sales_order_status_progression
```

**The lines and the amount of a confirmed order cannot change.** Once an
order leaves **Draft**, adding, changing or removing a line is refused, and the
**New** button leaves its **Order Lines** list, as do **Edit** and **Delete** in
each line's menu. A change to its **Subtotal**,
**Discount %**, **Tax** or **Shipping & Handling** is refused too, so its
**Total Price** stays what was confirmed. To change a confirmed order's lines or
amount, click **Back to Draft**, change them, and click **Confirm Order**
again; the contract and the payment plan then follow the new total as they do
for any change while the order is a draft. Back to Draft keeps the payment
plan as it is, and a Draft order does not count towards the account's
**Unpaid** and **Uninvoiced** or a framework agreement's Order Amount until
it is confirmed again. The lines and the amount of a completed or cancelled order stay as they
are: a difference goes on a new order. The order's other fields, such as the
delivery fields below, can still be edited. An import is held to this
rule as a person is; the system's own updates are not.

**A confirmed or completed order cannot be deleted**, by anyone,
administrators included: its amount would leave the account's **Unpaid** and
**Uninvoiced** and a framework agreement's Order Amount with no change of
status. To remove a confirmed order, click **Back to Draft** or **Cancel
Order**, then delete it; a completed order stays on record. A
Draft or Cancelled order is deleted with its lines and payment plan, as before.
An order deleted together with its account, and the system's own deletes, are
not held by this rule.

## Orders with no contract are approved

An order that names no contract (neither an order contract nor a framework
agreement) is confirmed through approval. **Confirm Order** on it asks first,
then submits it: the order is **In Approval**, and the approval confirms it.

- **A Sales Manager approves.** Anyone holding the *Sales Manager* position;
  the first to decide decides. When a Sales Manager submits, their own manager
  approves instead; one with no manager goes to another Sales Manager.
- **A Sales Director too, for the largest orders**, by the order's Total
  Price: the line is the **Order Approval** flow's, below, and an order at
  exactly the line stays with the manager. When the manager who approved is a
  Sales Director, this level is skipped: nobody approves twice in a row.
- **Nobody approves their own order**, and a position with nobody in it goes to
  an administrator.
- **Approved**, the order is **Confirmed**, exactly as Confirm Order confirmed
  it before: its payment plan's first step appears and it counts in the
  account's **Unpaid** and **Uninvoiced**. **Rejected** at either level, or
  **recalled** by the person who submitted it, it goes back to **Draft**.
- **While it is In Approval** the order is locked: its lines, its amount and
  its status do not change by hand and it cannot be deleted. It has no payment
  plan and counts in neither Unpaid nor Uninvoiced. To change it now, recall
  the approval.
- **Changing an approved order.** Back to Draft, change it, and click Confirm
  Order. While its Total Price is not higher than the **Approved Amount** (what
  the approval approved) it is confirmed directly; higher, it is approved again.

The approver is told when the order is submitted, and the person
who submitted it when it is approved or rejected, with the approver's comment;
each in their own language.

```metadata
type: flow
name: sales_order_approval
```

Nobody confirms such an order without its approval, through the API either,
administrators included; and an order a person creates, by hand or through the
API, is a **Draft**. Imports and the system's own writes are not held by
these rules.

## Orders under a contract or a framework agreement

**Confirm Order** on an order under a contract decides by the contract. The
order is confirmed straight away, refused with the reason, or submitted to the
same **Order Approval** as above, and the message under the confirmation says
when it was submitted. The order's **Approval Reason** tells the approver why.

**Under an order contract**, the contract's approval covers the order:

- The contract approved (**Pending Signature** or **Activated**) and its value
  equal to the order's Total Price: the order is confirmed. It does not wait
  for the signed copy.
- The contract still a **Draft** or **In Approval**: the order cannot be
  confirmed until the contract is approved. While the contract is In Approval,
  the order's lines and amount are locked too.
- The order changed after the contract was activated: submit a change to the
  contract for the new amount; the order can be confirmed again once that
  change is approved. The order is not approved separately.
- An order approved first and given a contract later: the contract is still
  approved, by a Sales Manager alone while its amount is not higher than the
  order's **Approved Amount**.

**Under a framework agreement**, within its quota (the agreement's ordered
amount with this order is not over its total):

- Every line's deal price, after the line's and the order's Discount %, is
  compared with the product's standard price. Not more than 30% below:
  confirmed. Any line more than 30% below: a Sales Manager approves.
- A line without a standard price (no product), or an order with only an
  amount: a Sales Manager approves, and the order shows *No standard price, the
  discount cannot be judged*.
- Over the director's line (the **Order Approval** flow's, above; exactly the
  line does not count): the manager and then a Sales Director, whatever the
  discount.
- A discount already approved on the order's quote, with the order's Total
  Price equal to the quote's, is not approved again.

**Over the agreement's quota**, the order is always approved, with a Sales
Director too when the ordered amount with this order is over that line (this
replaces the earlier warning, which now says so). An agreement with a **total
of 0** has no ceiling; its orders are always approved, by this order's amount.

**An agreement drafted from this order** (Draft Contract, Framework Agreement)
is approved together with it: the agreement's approval shows the order's
amount and discount, and once the agreement is approved the order is
confirmed without an approval of its own. Until then it cannot be confirmed.
Changed after the agreement was submitted, the order is decided again by the
rules above. The decision is made again on every Confirm Order.

## Delivery

**Fulfillment Status** (Not Shipped, Partially Shipped, Shipped) and
**Shipped Date** say how far the order has been delivered. Type them, or let
an import fill them; nothing else in HotCRM changes them. The **To Ship** list
shows the confirmed orders that have not fully shipped, oldest first.

**External Reference**, under **System**, is the order's number in another
system, such as the order system it came from. No two orders of one company
share one.

---

**Related:** the agreement an order may sit under — see
[Contracts](./crm_sales_contracts.md).
