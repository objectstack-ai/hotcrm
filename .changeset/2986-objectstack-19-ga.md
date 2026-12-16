---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

HotCRM moves to ObjectStack 19.0.0, the GA release of the 19 line (#2986). Every `@objectstack/*` package moves from 19.0.0-next.6 to 19.0.0 together, and the published ObjectStack skills are re-synced from it.

**Upgrade the host first: this release needs ObjectStack 19.0.0 or later.** Every package manifest now declares the protocol range FROM `^19.0.0-next.6` TO `^19.0.0`, a range no 19.0.0-next prerelease satisfies, so move the host to ObjectStack 19.0.0 or later before you install it.

**An expense report's Expenses tab no longer offers Add.** ObjectStack 19.0.0 withholds a related tab's Add (link existing records) when the link could not be saved (objectstack#40378). An expense reaches a report only through **Submit for Reimbursement** on My Expenses, so the link was always refused (#2969).

- FROM: the **Expenses** tab of an expense report offered **Add**; picking expenses and confirming failed with the English message `API operation 'bulk' is not allowed on object 'crm_expense'`, in every language, and nothing was added.
- TO: the tab offers neither **Add** nor **New**. **Submit for Reimbursement** on My Expenses still puts expenses on a report, as before.

**Order to Cash: the four related tabs keep Add, and it now links.** The same platform change would have withheld Add on an order's **Payment Plans**, **Invoices** and **Payments** tabs and on a payment plan step's **Payments** tab, because invoices, payments and payment plan steps did not accept the batch write that Add links through. They accept it now (#3002), so these tabs keep **Add**, whose dialog also offers **New**.

- FROM: these tabs offered **Add**, and its picker listed the account's records not yet on the order or step; confirming a pick most likely failed with the same English `API operation 'bulk' is not allowed` message and linked nothing. That failure is inferred from the code path and from the Expenses tab's measurement; it was not measured on these four tabs.
- TO: **Add** lists the same records, and a pick links them: the record takes the order or step, and the order's or step's figures count it.

Nothing else changes for users. None of the breaking changes that 19.0.0-next.7 and 19.0.0 add after next.6 refuses HotCRM's metadata. `os validate`, `os lint --strict` and `os build` pass on 19.0.0, and no object, flow, page or permission set changes.
