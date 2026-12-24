---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: an issued invoice is red-reversed whole, through the same three-level approval as an invoice request (#3059, part of the invoicing design #3050).

FROM: an invoice was Issued or Cancelled. A fully digital e-invoice, which is never voided, had no way to be reversed in the CRM, and a reversed invoice kept counting as invoiced.

TO:
- **Request Red Reversal** (zh-CN 申请红冲) on an **Issued** invoice, by sales on its own accounts' invoices or by finance: a **Reason** (Wrong Invoice / Goods Returned / Service Stopped / Sales Allowance; zh-CN 开票有误 / 销货退回 / 服务中止 / 销售折让), a **Description** and an **Attachment**. It makes a **Red Reversal Request** (zh-CN 红冲申请, `RR-00001`), born In Approval; the account-approval check does not apply. Only the whole invoice is reversed: no partial reversal, no negative invoice.
- **Approval** (`invoice_reversal_approval`): the same three levels, skips and stamps as an invoice request's, with no wait for the buyer. While it runs the invoice is **Red Reversal In Progress** (zh-CN 红冲中): it still counts as invoiced, its number stays taken, it is not voided and takes no second request. Rejected or recalled, the invoice is **Issued** again.
- **Register Red Reversal** (zh-CN 登记红冲), finance's (Accounts Receivable, Finance Controller), once the request is approved: **Red Invoice Number**, **Red Reversal Date**, **Red Confirmation Form Number**, **Form Initiated By** (Us (Seller) / Buyer), **Form Initiated At** and **Confirmation Status** (Not Needed / Awaiting the Other Party / Confirmed / Expired, Voided), which must be Not Needed or Confirmed. The invoice is **Red Reversed** (zh-CN 已红冲) and the request Registered.
- A **Red Reversed** invoice no longer counts in the order's, contract's or account's Invoiced; their Uninvoiced is restored and a new invoice request fits it. The invoice request it was registered on stays Invoiced. Its number may be issued again.
- Nobody sets the two statuses by hand. An invoice reversed before it reached the CRM may be entered or imported as Red Reversed with its red invoice: the invoice import and its template take the six new columns and the status `Red Reversed` / `已红冲`.
- Permission sets: Sales Rep, Sales Manager, Accounts Receivable (all records) and Finance Controller create and read red reversal requests; Sales Leadership reads them; System Administrator has full access.
- Labels, help, refusals and the approval's steps in en, zh-CN, ja-JP and es-ES; the Order to Cash manual and the in-app guides describe red reversal.
