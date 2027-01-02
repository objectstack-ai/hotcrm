---
title: Invoice Requests — Lines, Billing Details and Who Takes Each Step
description: What an invoice request computes, how its billing details are taken and frozen, the invoice quota it draws on, who approves it, how issued invoices are registered against it, its statuses, and whose step each one is.
order: 3
# sources: the objects this doc documents. Build ignores unknown frontmatter keys.
sources:
  - object:crm_invoice_request
  - object:crm_invoice_request_line
  - object:crm_billing_info
  - object:crm_invoice
  - object:crm_invoice_line
---

# Invoice Requests — Lines, Billing Details and Who Takes Each Step

For sales, who ask for invoices, and for finance (the **Accounts Receivable**
and **Finance Controller** positions), who issue them. HotCRM issues no
invoice: finance issues it in the tax authority's platform or the ERP and
records it here afterwards.

## Rules the screens do not show

- **An order or a contract.** Every request names one of them. The order fills
  the account and its contract; another account's order or contract is
  refused. The Order picker lists only the account's Confirmed and Completed
  orders, the ones a request can be submitted on; a request whose order later
  goes back to draft or is cancelled keeps it. The Contract picker lists only
  the account's Activated, Expired and Terminated contracts, for the same
  reason; the contract an order fills in is kept whatever its status.
- **The seller, in a group of companies.** Seller Company is taken from the
  order, or without an order from the contract, and taken again when the
  request moves to another one. It can be changed until the request is
  submitted. The invoice registered from the request takes the request's. The list
  **Seller Is Not the Owning Company** shows the requests to check first.
- **Accounts in approval.** No request is created for an account that is
  Pending or Rejected in account approval.
- **Tax, line by line.** Total (Tax Incl.) = quantity × unit price (tax
  included), and Tax = total ÷ (1 + rate) × rate, each rounded to the cent on
  its own line; Amount (Tax Excl.) = total less tax, the amount the invoice
  face prints. The request's Total (Tax Incl.), Total Tax and Total Amount
  (Tax Excl.) add up the lines, so nothing is rounded twice, and the request
  carries no rate. The amounts before tax are worked out on every read, so
  requests and invoices made before they existed show them too; an invoice
  with no lines shows none. **Copy from Order Lines** takes item name, quantity and unit price from the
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
  is a draft, rejected or withdrawn. From In Approval the request and its
  lines are locked; once approved the invoice is issued from those details,
  whatever the Billing Info later becomes.
- **What a submit needs, by invoice type.** Every request: a Billing Info, a
  type, a medium and the Buyer Name. A fully digital
  VAT special invoice also needs the taxpayer ID; a missing address, phone,
  bank or account only reminds. A paper VAT special invoice needs the
  taxpayer ID, address, phone, bank and account, and the refusal names each
  one missing. An ordinary invoice needs nothing more.
- **Accounts Receivable confirms the billing details by approving.** Nobody
  ticks the Billing Info as checked. A detail that is wrong is rejected,
  corrected by the requester or the owner, and submitted again.
- **Billing Details Reminder.** Shown only when there is something to check,
  on the request and on Awaiting My Approval and To Invoice; it never blocks.
  **First Use**: this Billing Info has no request Accounts Receivable
  approved yet. **Differs from the Last Invoice**: the buyer's name, taxpayer ID,
  address, phone, bank or account is not what the last approved request on
  this Billing Info carried; **Changed Since the Last Invoice** lists which.
  **Billing Info Changed After Submit**: the account's Billing Info changed
  after the submit and before the request was fully invoiced; the request
  keeps its details. **Details Incomplete**: a fully digital special invoice
  sent without the address, phone, bank or account; **Missing Details** lists
  which.
- **Two approval levels.** The requester's direct manager (the Manager on
  their user record), then Accounts Receivable; once Accounts Receivable
  approves, the request is To Invoice. **Current Approver** names who decides now
  (empty while Accounts Receivable does). With no manager, or a manager who
  is the requester, Accounts Receivable decides alone. Nobody approves a
  request they submitted; with nobody in Accounts Receivable, an
  administrator decides. A rejection at any level makes it Rejected; the
  person who submitted it, or an administrator, takes it back with the
  approval's **Recall** (Withdrawn), and a request sent again starts over from the first level.
- **Requests from the three-level approval.** A request already in approval
  when the approval became two levels is not stuck: one waiting for a senior
  manager (the manager's manager) stays with them, and one waiting for the
  manager still passes the senior manager it was sent with; then Accounts
  Receivable. Sent again, it takes the two levels.
- **Whose step.** The requester and the owner of the request submit it, and
  cancel a draft, rejected or withdrawn one. Only they, or an administrator,
  change the order, the contract or the account of a saved request; a colleague
  who can open the account still edits everything else on it. The person who
  submitted it, or an administrator, recalls it. The approvers decide; nobody sets To Invoice
  or Rejected by hand, and Partly Invoiced comes from the invoices finance
  registers. Only finance cancels a request that is To Invoice, with a reason,
  and marks **Invoicing Complete**, which closes what is not invoiced yet.
  Finance creates no request, and no request is deleted. A cancelled request
  is closed: nobody changes or deletes it, an administrator included. Its
  header shows Cancelled with a Locked mark beside it, and no Rejected badge,
  even after a rejection; the approval history stays on the Approvals tab.
- **When an order changes hands.** Its requests go to the new owner, who takes
  their steps beside the person in **Requested By**. The owner who submits
  becomes **Requested By**, so the approval starts with their own manager. The
  new owner needs to be able to open the account. A request In Approval at that
  moment stays with the approvers it has: they decide it. To take it back, the
  new owner asks the approver to reject it, or an administrator to recall it.
  Rejected, both people are told, and the new owner corrects it and submits it
  as their own. Recalled, the new owner submits or cancels it. An order handed
  to the very person whose decision the request waits for leaves that decision
  with them.
- **The invoice quota.** A request that names an order draws on the order; one
  that names only a contract draws on the contract. **Requested** on the order
  and the contract adds up the requests In Approval, To Invoice and Partly
  Invoiced — each by the part not yet registered as invoices — and
  **Available to Request** is Uninvoiced less Requested, never below 0. A
  contract's Requested includes the requests on its orders.
- **Submitting needs a deal that stands.** With an order, only a Confirmed or
  Completed order submits: a draft order (or one in its own approval) is
  refused, asking to confirm it first, and a cancelled one is refused; the
  contract's status does not count then. With only a contract, it must be
  Activated, Expired or Terminated. Drafts are created and edited as usual;
  the rule is the same for everyone, administrators included.
- **Submitting above what is available is refused**, and the message names
  the amount available. Rejected, Withdrawn and Cancelled give the amount back
  at once; Invoicing Complete gives back what was not invoiced. A rejected or
  withdrawn request sent again takes its amount again and is checked again.
- **No automatic rejection in approval.** While a request is In Approval it
  shows **Available to Request** and **Quota Check**. If another request, a
  lowered order or an invoice registered directly has since taken part of
  the amount, Quota Check reads **Over Available** in red, also on Awaiting
  My Approval, and finance decides whether to reject it.
  If the order goes back to draft or is cancelled after the submit, **Order
  Check** reads Order Not Confirmed or Order Cancelled; the request stays In
  Approval and the approver decides.
- **Order and contract amounts.** Confirming an order, or changing a
  framework agreement's value, below what was invoiced plus what is
  Requested is refused; the message names both amounts.
- **Register Invoice.** Finance records each issued invoice on a request To
  Invoice or Partly Invoiced. The invoice takes the request's account, order
  and contract, and one line per tax rate filled from the request: what the
  request's lines ask for at that rate, less what its registered invoices
  already carry. Finance adjusts the lines to what was issued; an empty Tax is
  worked out from the amount and the rate, and the invoice's Total (Tax Incl.) and
  Total Tax are the lines' sums. A worked-out Tax is worked out again when the line's
  amount or rate changes; a Tax typed by hand is kept, and the save warns you
  to check it. A Tax typed in the same save wins.
- **One invoice at most what is left.** An invoice registered against a
  request, or a line of it, may not take it above the request's **Not Yet
  Registered**; the message names that amount. Several invoices may be
  registered on one request.
- **The status follows the registrations.** **Registered Invoice Amount**
  adds up the request's issued invoices; Partly Invoiced while part of the
  Total (Tax Incl.) is
  registered, Invoiced once all of it is, and back when a registered paper
  invoice is voided. A red-reversed invoice stays in **Registered Invoice Amount**, so its
  request stays Invoiced: the order's Uninvoiced it restores is requested on
  a new request. A request closed by Invoicing Complete stays Invoiced.
  A registered invoice counts in the order's, the contract's and the
  account's Invoiced and leaves Requested by the same amount.
- **The account's quota.** The account shows Requested (its requests in
  flight) and Available to Request (its Uninvoiced less that, never below 0)
  for all its deals together. Each request is still checked against its own
  order or contract.
- **Who is told.** In the app's inbox, with a link: a request approved to To
  Invoice tells everyone in Accounts Receivable; a rejection at any level
  tells the requester, with the approver's comment; each invoice registered against a request tells the
  requester. The owner is told of both too, if that is somebody else. The requester gets one notice per decision: approved, the
  approval's own **Request approved**; rejected, only the rejection notice.
  A recall tells the approver the request was waiting for, and also the person
  who submitted it, when an administrator recalls it. **Request approved** and
  **Approval request recalled** go to the person who submitted the request, not
  to an owner who got it since. An invoice entered with no request tells nobody.
- **Invoices come through a request.** Sales cannot enter an invoice
  directly. Accounts Receivable and the Finance Controller enter, correct and
  void invoices (import, catch-up), and neither deletes one.
- **Who sees a request.** Whoever can see its account; finance sees all. An
  approver who cannot see the account sees the request only under
  Approvals on the home page, where they decide it.

```metadata
type: state_machine
object: crm_invoice_request
name: invoice_request_status_progression
```
