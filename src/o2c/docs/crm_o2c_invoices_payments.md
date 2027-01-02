---
title: Invoices and Payments — Who Writes Them and What Overdue Means
description: Finance's records on an account, how a due date is filled, what Unpaid and Uninvoiced count, what is overdue, and importing.
order: 2
# sources: the objects this doc documents. Build ignores unknown frontmatter keys.
sources:
  - object:crm_invoice
  - object:crm_billing_info
  - object:crm_payment
  - object:crm_sales_order
---

# Invoices and Payments — Who Writes Them and What Overdue Means

For sales, and for finance (the **Accounts Receivable** position). Invoices
and payments are finance's records of what it issued and received in its own
system. Finance enters or imports them; sales reads them and never writes one,
so every figure a rep sees is one finance wrote.

Invoices and payments belong to the **account**, and they run **in
parallel**: a payment names no invoice. An invoice names the order or the
contract it bills; a payment names the **payment plan** it collects, or the
order or the contract it pays. One invoice for several orders, or an advance
that matches nothing yet, names only the account.

The Accounts Receivable position enters and imports them on every account. It
reads every account and edits none: reading the account is enough to write its
invoices and payments. The Finance Controller enters, corrects and voids
invoices too. Nobody in finance deletes an invoice: a wrong one is voided or
red-reversed. A rep's invoice comes through an invoice request.

## Rules the screens do not show

- **Account, order and contract.** Choosing an order or a contract fills in
  its account; on a payment, so does choosing a payment plan. An order or a
  contract of another account is refused, naming it. An order under a
  contract brings its contract: one that names a different contract is
  refused, and so is an order and a contract of two different accounts. A
  payment whose order is under no contract cannot be put under a contract
  (from the contract's **Add**, the form or an import): put the order under
  the contract first, and its payments follow. When a payment names a payment plan but no order or
  contract, they are filled in from the plan, so the order's and the
  contract's totals count the same payments the plan does.
- **The order's contract carries to its invoices and payments.** When an order
  gets its contract after its invoices and payments were saved (with **Draft
  Contract**, or by choosing the order's **Contract**), those that name no
  contract take it, and the contract's totals count them at once. When the
  order moves to another contract, those that carried the old one move with
  it; when the order's contract is cleared, they are cleared too, and the
  order's next contract fills them. One that names any other contract stays
  where it is. This happens whoever edits the order: a sales rep's order edit
  changes the **Contract** of finance's invoices and payments, and nothing
  else on them. Each record's history shows the change.
- **The seller, in a group of companies.** **Seller Company** is the company
  whose tax number issues the invoice. It is filled when the invoice is first
  saved: from its invoice request, else its order, else its contract, else with
  the company the invoice belongs to. Finance may change it. It is not taken
  again when the invoice moves to another order, contract or request. The list
  **Seller Is Not the Owning Company** shows the invoices to check.
- **Whose they are.** An invoice and a payment belong to the owner of their
  order; without an order, of their contract; with neither, of the account.
  So do an invoice request and a payment plan. Whoever enters or imports them
  makes no difference, and nobody changes the owner on the record itself. When
  the order or the contract gets a new owner, they follow; an invoice or a
  payment with neither follows a new owner of the account, which a request and
  a plan never do. One saved before HotCRM worked this way keeps its owner until then, and one
  restored from the recycle bin has the owner it was deleted with. The owner
  does not decide who opens the record: the account's sharing does.
- **Due Date.** Left empty, it is filled on save: the **Issue Date** plus the
  **Payment Terms** of the contract, or of the order when there is no contract
  or it has no terms: the number of days the chosen term names (Due on Receipt
  is the issue date). A date finance enters is kept. An invoice with neither has no terms to
  read: type its due date.
- **Invoiced** counts **Issued** and **Red Reversal In Progress** invoices.
  A **Cancelled** or **Red Reversed** invoice leaves every figure.
- **Red reversal.** A wrong invoice, returned goods, a stopped service or a
  sales allowance is corrected by red-reversing the whole invoice: there is no
  partial reversal and no negative invoice. **Request Red Reversal** on an
  **Issued** invoice (sales on its own accounts' invoices, or finance) takes a
  **Reason**, a **Description** and an **Attachment** (with the reason
  **Other**, the Description is required), and starts the same
  two-level approval as an invoice request (the direct manager, then
  Accounts Receivable), without the buyer's
  confirmation and without the account-approval check. While it runs the
  invoice is **Red Reversal In Progress**: still invoiced, its number still
  taken, not voided and not requested again; rejected or withdrawn, it is
  **Issued** again. Approved, the request waits in finance's **Reversals to
  Register** list, oldest approval first, until it is registered. Finance
  then clicks **Register Red Reversal** with
  the **Red Invoice Number**, the **Red Reversal Date**, the confirmation
  form's number, initiator and **Confirmation Status**, which must be **Not
  Needed** or **Confirmed** (a form unconfirmed for 72 hours is voided by the
  tax platform; start a new one). The invoice is then **Red Reversed**: the
  order's, contract's and account's **Uninvoiced** is restored and a new
  invoice request fits it, while the invoice request it was registered on
  stays **Invoiced**. Nobody sets the two statuses by hand; an invoice
  reversed before it reached the CRM may be imported as **Red Reversed** with
  its red invoice.
- **Who is told about a red reversal.** Approved, everyone in Accounts
  Receivable is told in the inbox, with the invoice and its amount; rejected
  at any step, the requester is told, with the approver's comment; the red
  invoice registered, the requester is told the original invoice is **Red
  Reversed**. The requester gets one notice per decision: approved, the
  approval's own **Request approved**; rejected, only the rejection notice.
  A request the requester recalls tells nobody.
- **Type and medium.** A new invoice needs its **Invoice Type** and
  **Invoice Medium**; **Invoice Name**, the official name of the two together,
  is filled in on save. An invoice saved before the two existed may stay
  without them, and counts as paper.
- **Voiding.** A fully digital e-invoice is never voided, only red-reversed:
  **Void** is not offered on one, and a save or an imported row that
  cancels one is refused ("A fully digital e-invoice cannot be voided.
  Request a red-letter reversal instead."). A paper invoice is voided only in
  the month it was issued: the save that cancels it needs a **Void Reason**, a
  **Void Date** in the issue month and **All Copies Recovered** ticked; a void
  date in a later month, before the issue date or after today is refused.
  **Void** (in the **⋯** menu of an Issued paper invoice, for Accounts
  Receivable and the Finance Controller, no approval) asks for them in one
  dialog.
- **When a void is registered.** In the issue month. The one exception is the
  month after: the Finance Controller may still register it, with a **Late
  Registration Reason** and **Voided for Tax in the Issue Month** ticked, the
  void date still in the issue month; Accounts Receivable is refused then.
  Later still, nobody voids it: it is red-reversed. An API write and an
  imported row are held to the same rule as the button. A voided invoice
  stays voided: only an administrator sets it back to **Issued**, through the
  API. An import matches an invoice on its **ERP Reference**, unless the
  import request names other match fields, such as the **Invoice Number**.
- **Billing Info.** An account keeps several on its **Billing Info** tab, one
  of them the **Default**: marking one clears the others, and a **Disabled**
  one is never the default (disabling the default clears it). Disabled billing
  info is not offered when an invoice is requested. Sales keeps the billing
  info of the accounts it edits; nobody ticks it as checked: Accounts
  Receivable confirms the details on each invoice request by approving it.
- **Checks on save.** A **Due Date** before the **Issue Date** is refused, and
  the message names both dates. An **Invoice Number** is issued once per
  account: a second **Issued** invoice with the same number on the same
  account is refused, naming the number and the account. A **Red Reversal In
  Progress** invoice still holds its number; the number of a **Cancelled** or
  **Red Reversed** invoice may be issued again, and another account may use the
  same number. A payment's **Amount** must be more than 0. An imported row is
  checked the same way and fails with the same message.
- **Unpaid and Uninvoiced.** On an order, **Unpaid** is the order's amount
  minus **Received**, and **Uninvoiced** its amount minus **Invoiced**; on a
  contract they read the same from its **Order Amount** (its **Confirmed** and
  **Completed** orders) when it has such an order, else from its **Contract
  Value**. A payment or an invoice above what is owed is accepted, typed or
  imported, and the figure goes below zero: **Over-received** and
  **Over-invoiced** then show beside it by how much. A **Cancelled** order
  reads zero in both, whatever was received or invoiced on it. The account's
  two figures add up each order's and contract's own, a negative one
  included, so an over-invoiced or overpaid deal offsets what the others
  still owe: see the collection plan guide.
- **Confirming never takes an order below its figures.** A **Draft** order
  whose **Total Price** is below its **Received** or its **Invoiced** cannot be
  confirmed, whether it was sent back to **Draft** or is confirmed for the
  first time with a payment or an invoice already recorded against it: the
  refusal names the total and the figure above it, with both amounts. Deal
  with the overpayment or the invoices first (cancel or correct an invoice, or
  raise the total), then confirm. Only the move from **Draft** to
  **Confirmed** is checked, a first confirm included: an order with nothing
  invoiced or received passes. Edits of an order already confirmed are not
  checked.
- **An order is not cancelled over an invoice that still counts.** While the
  order's **Invoiced** is above zero, **Cancel Order** is refused with that
  amount. An invoice whose red reversal is in progress counts until finance
  registers the red invoice. Red-reverse or void the invoice first. When a
  **Confirmed** order is cancelled, everyone in Accounts Receivable is told the
  reason, who cancelled it, what was received and which invoice requests are
  still open, so they can deal with the money and the requests.
- **A framework agreement's value never goes below its figures either.**
  **Change** on an activated framework agreement, or an edit of a draft one,
  that would set its **Contract Value** below its **Invoiced** or its
  **Received** is refused, naming the amount. A value equal to the figure is
  accepted, and an edit that leaves the value alone always saves. An order
  contract follows its order, which the check above covers; an **Other**
  contract is not checked.
- **Overdue** is a payment plan's, not an invoice's. **Follow-up → Overdue
  Payment Plans** in the **Order to Cash** app lists the payment plans whose
  **Planned Date** is before today and that still have an **Open** amount.
- **A payment names one payment plan at most.** A receipt that settles several
  plans is one payment row per plan; there is no allocation.
- **A payment's payment plan must belong to its account.** The payment form
  lists only the account's payment plans, but an import can name any; one of
  another account is refused on save, naming it.

## Importing

Finance imports with **Invoice Import (CSV)** and **Payment Import (CSV)**.
An invoice row names its **Invoice Type** and **Invoice Medium** (the English
names or the Chinese ones); a **Cancelled** paper row also names the **Void
Reason**, the **Void Date** and `true` under **All Copies Recovered**; the
Finance Controller's row in the month after the issue month also names the
**Late Registration Reason** and `true` under **Voided for Tax in the Issue
Month**.
The **ERP Reference** column is the key: a row whose reference is already on a
record updates that record instead of adding one. Every imported row reads
**Source: Import** and carries **Synced At**, the time of the import. Accounts
are named by their name, orders by their number (SO-0001), their record ID
or their **External Reference**, contracts by their number (CTR-0001) and
payment plans by their name. An order's **External Reference** is looked up
only in the company of the row: the one **Owning Company** names, else that
of the invoice request the row names (for a payment, the payment plan),
else that of the person who imports; a contract in the row does not decide
it. It never finds another company's order. Where that company is
unclear the row fails and nothing is written: name the company in **Owning
Company**, or use the order number. A row needs an account, an order or a contract: the
**Account** column may stay empty when the order or the contract (or, for a
payment, the payment plan) fills it. The payment file has no **Invoice**
column and the invoice file no **Billing Milestone** column. One receipt
split across two orders is two payment rows, each with its own **ERP
Reference**: agree the reference rule with whoever exports the file (for
example the receipt's key plus the order number).

**In a group with several companies, the ERP Reference is one per company.**
Two companies may each have an INV-001, and a row updates the one of its own
company: the company of the invoice request, the order or the contract it
names (for a payment, of the payment plan, the order or the contract), else
that of the person who imports. The optional **Owning Company** column names
another one, and only one that person may write for.

**Once the organization has a company, one is enough, an import does not find
a record of no company.** A payment is then entered a second time; an invoice
row fails, because its **Invoice Number** is already used. The other way round
is the same: the import of someone outside the company, such as an integration's
nightly file, does not find the company's record, unless the row names a
document of the company. Everyone who imports, and every owner of documents, belongs to a company, an integration's
own user too.

**A deposit imported with the account alone, and again with the order of another
company, is a second payment**, because the company is written when the record is
created. Before the second import, move the first payment to the order's company:
**Move to Another Company** in the **⋯** menu on its page, which the accountant
can use. The row with the order then updates that payment. For a payment that is
to stay with the first company, fill in **Owning Company** in both files with
that company instead: the payment then stays there, although the order belongs
to another one. An invoice row with the order of another company fails, because
its **Invoice Number** is already used: a system administrator moves the invoice
in the same way (the accountant cannot), then the row is imported again.

**With only one company, the menu does not show Move to Another Company.** There,
delete a payment of no company, then import the row with its order. For an
invoice of no company, fill in the order by hand, then the administrator who runs
the server writes the company with `os migrate owning-companies --apply`.

**A milestone name used on more than one contract fails the row** ("matches
more than one record"): the import looks the name up across every contract.
An account name used by more than one account fails the same way.
Put the milestone's record ID in that column instead, the end of the address
of its page.
