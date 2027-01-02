---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

An invoice, a payment, an invoice request and a payment plan step are opened by the people of the order they belong to, not by whoever can open the customer (#3069). A rep sees the invoices and payments of their own orders, also on a colleague's account.

FROM: everyone who could open an account opened all its invoices, payments, invoice requests and payment plan steps, as far as their role reads those records.

TO:
- **Sales reps** read the invoices and payments of the orders and contracts they own, and read and change their payment plans and invoice requests. Those of a colleague on the rep's account are no longer shown.
- **Sales Managers** read the invoices, payments, invoice requests and payment plans of their own company, and change its payment plans and its invoice requests.
- **Finance Controller** and **Accounts Receivable** read those of their own company, and write there what they write today. **Sales Director**, **Executive** and **Service Director** read there what they read today. Administrators are unchanged.
- **Sharing an account** opens its contacts and its billing info. It no longer opens its payment plans, invoice requests, invoices and payments. Sharing an order does not open them either: share the record, or change the order's owner.
- **Sharing one record.** The owner of an invoice, a payment, an invoice request or a payment plan step can share that one record, to read or to edit. Before, the platform refused.
- **Lines and red reversal requests** still follow their invoice or request.
- **An invoice or a payment with the account alone** belongs to the company of the person who enters it. Entered by someone in no company, such as the head office, it now takes the account's company. It stays there when it gets its order later. An import that is to update it names that company under **Owning Company**. Accounts Receivable of one company can no longer move a payment to another company; one held at the top unit, or an administrator, does.
- **Naming a record.** An invoice or an invoice request that names an order, a contract, an account or a request the writer cannot open is refused, with the same message as a record that does not exist. An invoice number used in another company on the same account is still refused, without naming the other invoice.

With one company: managers, finance, leadership and the service director open everything they open today. What changes is the above for reps and for anyone who received an account through sharing, and one thing for everybody: **a record without an owner is read only**, for as long as it has none. Finance can no longer correct an invoice or a payment nobody owns, nor a manager change a payment plan step or an invoice request, and no rep sees it. Two kinds have no owner: a record whose order, contract and account have none and that no person entered (an integration wrote it, for example), and a payment plan step that HotCRM 7.2 or earlier created when an order was confirmed, even if the order has an owner. A step created by this version has the order's owner.

**Missing owners are filled in, every hour.** The new flow **Fill In Missing Owners on Billing Records** gives each payment plan step, invoice request, invoice and payment without an owner the owner of its order, else of its contract, else of its account. It is on when you update, and its first run after the update fills the old payment plan steps. An invoice without a due date also gets the one its payment terms give. Nothing else changes, and a record that has an owner is never touched. Going back to the earlier version leaves both. Nobody gets a notice, also when the due date has passed. A record whose order, contract and account have no owner waits until one of them gets one. A record that breaks a rule of today is refused and stays as it is; the flow's run names it. Nothing is filled where scheduled work is off (`OS_AUTOMATION_SCHEDULED_WORK_ENABLED=false`), on a Free hosted environment, or under the `isolated` tenancy.

**A rule changes: who submits, recalls and cancels an invoice request.**

FROM: only the person in **Requested By**.

TO:
- The **owner** of the request, who is the owner of its order or contract, submits and cancels it beside that person, and copies the order's lines. So when an order changes hands, the new owner carries its open requests on; the earlier owner no longer opens them.
- The owner who submits becomes **Requested By**, and the approval starts with their own manager. An administrator who submits for somebody does not.
- **Recall** of a request In Approval is open to whoever may change the request: besides those two, the sales managers, finance, and anyone the request is shared with to edit. Sales managers and finance could only reject it at their own step before. A request submitted before this update can still be recalled only by the person who submitted it, or an administrator.
- A request handed over while In Approval stays with the approvers it has. The new owner can recall it and submit it again. If the order goes to the very person whose decision the request waits for, that person still decides it: have it decided or recall it first.
- The notices of a rejection and of a registered invoice go to the owner too, when that is not the person in Requested By. The approval's own notices, Request approved and Approval request recalled, go to the person who submitted the request, not to the new owner.
- Cancelling a request that is To Invoice stays with finance.

The totals on the account itself, such as Invoiced and Unpaid, still count the documents of every company that sells to it.

**Upgrading**

- A self-run 7.1.0 first runs `os migrate protocol --to 19 --apply`.
- An organization with several companies runs `os migrate owning-companies` to preview, then with `--apply`, straight after the update and before people work in the app: a record that has no company yet is reached only from the top unit and by its owner. Done for 7.2.0 already? Then it is not needed again, unless that run listed records it could not place: give those an owner in a company and run it again.
- With one company, this change needs no such run. Coming from a version before 7.2.0, run it all the same: it is step 3 of the 7.2.0 upgrade, for printed documents and imports, with one company too.
- In a group of companies, give every order without an owner one **before** the update: when neither the order nor the contract of a record has an owner, the record goes to the account's owner, who may be of another company and then sees it.

To do after the update: look for orders, contracts and accounts without an owner and give them one; their invoices, payments, invoice requests and payment plan steps without an owner get the same one within the hour. Where scheduled work is off, on a Free hosted environment, or under the `isolated` tenancy, use **Change Owner** on the order, to a colleague and back: the order's records follow both times. Records keep the owner they have: an invoice, a payment or a step saved before its owner followed the order may still belong to the finance person who entered it. The rep does not see such a record until the order, the contract or the account gets a new owner; list the old ones with **Invoices** and **Payments**, filtered by owner. A permission set or sharing rule you added that relied on the account opening these records needs its own grant on them.
