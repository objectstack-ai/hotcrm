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

**Order to Cash: four more related tabs no longer offer Add.** The same platform change applies wherever linking existing records would be refused: invoices, payments and payment plan steps do not accept the batch write that Add links through.

- FROM: on an order's **Payment Plans**, **Invoices** and **Payments** tabs, and on a payment plan step's **Payments** tab, **Add** was offered next to **New**.
- TO: these tabs offer **New** only. A record is still attached to an order or a plan step by choosing the order or the step on the record itself, or by **New** from the tab.

Nothing else changes for users. None of the breaking changes that 19.0.0-next.7 and 19.0.0 add after next.6 refuses HotCRM's metadata. `os validate`, `os lint --strict` and `os build` pass on 19.0.0, and no object, flow, page or permission set changes.
