---
"hotcrm": minor
---

Orders: an order with no contract is confirmed through approval (#3090).

- **New status.** FROM: Draft → Confirmed, set by anyone who could edit the order with **Confirm Order**. TO: an order that names no contract (neither an order contract nor a framework agreement) goes Draft → **In Approval** (审批中 · En aprobación · 承認中) → Confirmed. Orders under a contract or a framework agreement confirm as before.
- **Confirm Order submits it.** On such an order the button asks first and submits it to the new **Order Approval** flow. A Sales Manager approves; when a Sales Manager submits, their own manager does; with no manager, another Sales Manager; with no other one, an administrator. A Sales Director also approves when the Total Price is over 500,000 (exactly 500,000 does not count). Nobody approves their own order or approves twice in a row. Approved, the order is Confirmed and its payment plan and Unpaid / Uninvoiced follow as before; rejected or recalled, it returns to Draft.
- **Locked while it waits.** An order In Approval cannot have its lines, amount or status changed by hand, cannot be deleted, has no payment plan and counts in neither Unpaid, Uninvoiced nor a framework agreement's Order Amount. Draft Contract is not offered on it.
- **Changing an approved order.** The new **Approved Amount** keeps what was approved. Back in Draft, an order whose Total Price is not higher confirms directly; higher, it is approved again.
- **No way around it.** The REST API refuses a person's Draft → Confirmed on an order with no contract that is not covered by its Approved Amount (`403`), administrators included, and a person's new order in any status other than Draft (`403`). Imports and system writes are not judged.
- **Notices.** The platform's approval notices: the approvers when it is submitted, the submitter when it is approved or rejected (with the comment), each in their own language.
- **Upgrade.** An order already Draft with no contract needs approval from now on, including one sent back to Draft before this release (it has no Approved Amount). Confirmed orders are untouched. The Orders, automation pages and the in-app Orders and Automation manuals are updated in all languages.
