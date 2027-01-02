---
title: Billing Hand-off — When a Won Deal Goes to Billing
description: Where HotCRM's part ends, the two moments a deal is handed to your billing system, and what travels with it.
order: 3
# sources: the flows this doc documents. The two moments are pinned to the
# flows' start conditions by test/docs-drift.test.ts; build ignores unknown
# frontmatter keys.
sources:
  - flow:billing_handoff_closed_won
  - flow:billing_handoff_contract_activated
  - object:crm_opportunity
  - object:crm_contract
---

# Billing Hand-off — When a Won Deal Goes to Billing

For sales representatives, sales managers and the administrator who connects
HotCRM to billing. HotCRM runs the commercial side of a sale: finding the
customer, agreeing the price, signing the contract. It does not invoice: your
billing system issues invoices and takes payments, and HotCRM tells it when
there is something to bill. Where your company uses the Order to Cash module,
finance records those invoices and payments in HotCRM too, so sales can see
them; that module has its own manual under Help.

## The two moments

HotCRM tells your billing system twice, each time a record **crosses into** a
state:

| When | What it says |
| --- | --- |
| A deal's **Stage** becomes **Closed Won** | We won this deal. |
| A contract's **Status** becomes **Activated** | This agreement is in force, on these terms. |

Each moment is sent once. A won deal keeps being edited afterwards (a PO number
added, an owner changed), and none of those saves sends it again. A deal that is
moved out of **Closed Won** and later won again crosses a second time, and is
sent a second time.

Most billing teams act on one of the two. For subscriptions it is usually the
contract, because that is the message that carries the billing terms. Contracts
are described in [Contracts](./crm_sales_contracts.md), deals in
[Opportunities](./crm_sales_opportunities.md).

## What travels with it

Each message is one complete package, so billing never has to come back and ask:

- **The record itself.** For a won deal: its name, amount, close date, type and
  owner. For a contract: its number, type, dates and term, its value, and the
  two fields that are there for billing, **Billing Frequency** and
  **Payment Terms**, with whether it renews automatically and when it was
  signed.
- **Your company.** Both messages name the company the record belongs to: its
  name, legal name and tax number. A contract's message also names the
  **Seller Company**; a deal has no seller yet, so its message has none. With
  one company the message carries that company and an empty seller; with no
  company set up, both are empty, and the message is sent all the same.
- **The customer.** The account's name and account number, its billing address
  and country, phone and website: what billing needs to open the customer.
- **What was sold.** Every line item of the deal: product, description,
  quantity, list price, sales price, discount and line total. A contract sends
  the line items of the deal it came from; a contract made without a deal sends
  an empty list.

The package is a fixed list. A field your administrator adds to accounts or
deals is not sent until the hand-off itself is changed, so billing never
receives a surprise.

## What does not come back

Nothing flows back into HotCRM. No field here tells you whether an invoice was
raised or paid, and none pretends to. HotCRM keeps no stock figure either:
closing a deal reduces no inventory.

## For the administrator

- **Delivery is retried.** The message is queued, not sent from your save, and
  a receiver that is down receives it when it comes back. Every attempt is
  logged by the platform as an HTTP delivery; there is no *Billing* entry in
  HotCRM's own navigation.
- **Who can set it up.** Only a platform administrator, who holds the
  platform's *Manage Metadata* right. HotCRM's own **System Administrator** is
  refused, and cannot open Setup or App Studio.
- **It is off until an address is entered.** HotCRM installs with none, and an
  event with no address queues nothing. Go to **Setup → Apps & AI → Installed
  Apps**, click **HotCRM**, then **Customize in App Studio**. Under **Flow**,
  open **Billing Hand-off: Closed Won** or **Billing Hand-off: Contract
  Activated** and click **Customize**. Type the address into the default value
  of `billingEndpoint` on the **Variables** tab, and the shared secret into
  **Signing Secret** of the step **Enqueue Billing Hand-off** on the
  **Canvas** tab, then **Save**. The next event is delivered there, signed.
  Use an `https` address: plain `http` is accepted and sends the data
  unencrypted. Without a secret the event is sent unsigned.
- **Each event has its own address and secret.** Set the one your billing acts
  on, or both.
- **Check that it works.** Win a test deal, then open the **HTTP Deliveries**
  list. It has no menu entry: add
  `/_console/apps/com.objectstack.setup/sys_http_delivery` to your site's
  address. A mistyped address is not refused, and the automation's run still
  says *Completed*; only this list shows the failure.
- **To switch it off,** empty the address and save. A message already queued is
  still sent. Deals won and contracts activated while it is off are never sent
  later.
- **After an upgrade of HotCRM your copy keeps sending the old content.** A
  copy made before the companies were added goes on without them.
  Nothing warns you; the only sign is the version shown when you click
  **Overrides HotCRM**. Click **Restore package original** there and enter the
  values again to get the new version. What is won in between is not sent. On a
  copy of HotCRM built with an address of its own, restoring goes back to that
  address and does not switch the event off.
- **The secret is not shown again.** It shows while you type it; when you come
  back, **Signing Secret** reads empty. Leave it empty to keep the one you have.
- **The address is visible to every signed-in user.** Do not use an address
  that is itself a key.
