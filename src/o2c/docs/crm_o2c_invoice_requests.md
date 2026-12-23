---
title: Invoice Requests — Lines, Billing Details and Who Takes Each Step
description: What an invoice request computes, how its billing details are taken and frozen, the invoice quota it draws on, its statuses, and whose step each one is.
order: 3
# sources: the objects this doc documents. Build ignores unknown frontmatter keys.
sources:
  - object:crm_invoice_request
  - object:crm_invoice_request_line
  - object:crm_billing_info
---

# Invoice Requests — Lines, Billing Details and Who Takes Each Step

For sales, who ask for invoices, and for finance (the **Accounts Receivable**
and **Finance Controller** positions), who issue them. HotCRM issues no
invoice: finance issues it in the tax authority's platform or the ERP and
records it here afterwards.

## Rules the screens do not show

- **An order or a contract.** Every request names one of them. The order fills
  the account and its contract; another account's order or contract is
  refused.
- **Accounts in approval.** No request is created for an account that is
  Pending or Rejected in account approval.
- **Tax, line by line.** Amount = quantity × unit price (tax included), and
  Tax = amount ÷ (1 + rate) × rate, each rounded to the cent on its own line.
  The request's Amount and Tax add up the lines, so nothing is rounded twice.
  **Copy from Order Lines** takes item, quantity and unit price from the
  order; the rate you enter goes on every copied line (a discounted order line
  copies its total over its quantity).
- **Request Invoice on a payment plan step.** Creates a Draft request with
  the step's account, order and contract and one line — the order's name and
  the step's name (the contract's name when there is no order), quantity 1,
  the step's Planned Amount, at the rate you enter — and opens it for editing.
  It copies: the request does not remember the step, and the amount is not
  split across the order's lines. Shown to those who may create requests.
- **The Default Billing Info.** A request saved with no Billing Info takes
  the account's Default. Only enabled Billing Info of the same account may be
  chosen. Choosing one copies its details onto the request — the snapshot.
- **Snapshot and freeze.** The copied details may be edited while the request
  is a draft, rejected or withdrawn; submitting needs a Billing Info, a type,
  a medium and a title, and stamps **Snapshot Taken**. From In Approval the
  request and its lines are locked; once approved they never change again.
- **Billing Check.** Tells finance whether the request's details still match
  the chosen Billing Info and whether finance verified it. It is refreshed on
  every request that names a Billing Info whenever that Billing Info changes,
  so an approved request shows **Differs** when the details move after it was
  frozen.
- **Whose step.** Only the requester submits, withdraws and cancels a draft,
  rejected or withdrawn request. The approvers decide; nobody sets To Invoice
  or Rejected by hand, and Partly Invoiced comes from the invoices finance
  registers. Only finance cancels a request that is To Invoice, with a reason,
  and marks **Invoicing Complete**, which closes what is not invoiced yet.
  Finance creates no request, and no request is deleted.
- **The invoice quota.** A request that names an order draws on the order; one
  that names only a contract draws on the contract. **Requested** on the order
  and the contract adds up the requests In Approval, To Invoice and Partly
  Invoiced — each by the part not yet registered as invoices — and
  **Available to Request** is Uninvoiced less Requested, never below 0. A
  contract's Requested includes the requests on its orders.
- **Submitting above what is available is refused**, and the message names
  the amount available. Rejected, Withdrawn and Cancelled give the amount back
  at once; Invoicing Complete gives back what was not invoiced. A rejected or
  withdrawn request sent again takes its amount again and is checked again.
- **No automatic rejection in approval.** While a request is In Approval it
  shows **Available to Request** and **Quota Check**. If another request, a
  lowered order or an invoice registered directly has since taken part of
  the amount, Quota Check reads **Over Available** in red, also on Awaiting
  My Approval, and finance decides whether to reject it.
- **Order and contract amounts.** Confirming an order, or changing a
  multi-order contract's value, below what was invoiced plus what is
  Requested is refused; the message names both amounts.
- **Who sees a request.** Whoever can see its account; finance sees all.

```metadata
type: state_machine
object: crm_invoice_request
name: invoice_request_status_progression
```
