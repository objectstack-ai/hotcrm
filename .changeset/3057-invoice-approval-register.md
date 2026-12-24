---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: invoice requests are approved in three levels by reporting line, and finance registers the issued invoices against them with per-rate lines (#3057, part of the invoicing design #3050).

FROM: a submitted invoice request waited In Approval with no approval behind it; only an administrator could move it on. Invoices named no request, so a request's Not Yet Registered was its whole Amount, and nothing set Partly Invoiced or Invoiced from the invoices finance entered. The requester withdrew a request by setting its status.

TO:
- **Approval** (`invoice_request_approval`): the requester's manager (**Manager Review**, zh-CN 直属上级审批), then that manager's own manager (**Senior Manager Review**, zh-CN 上级主管审批), then Accounts Receivable (**Accounts Receivable Review**, zh-CN 应收会计审批). A level with no manager, or whose manager is the requester, is skipped; with neither, Accounts Receivable decides alone; with nobody in Accounts Receivable, an administrator. Every step excludes the submitter. **Approver** names who decides now and **Senior Approver** (zh-CN 上级主管) the second level. A rejection makes the request Rejected; the request is locked while In Approval, and the requester takes it back with the approval's **Recall**, which makes it Withdrawn. The separate **Withdraw** button is gone.
- **Register Invoice** (zh-CN 登记发票), finance's, on a request To Invoice or Partly Invoiced: invoice number, issue date, type, medium and file. The invoice takes the request's account, order and contract, and one **Invoice Line** (zh-CN 发票明细) per tax rate filled from the request (what its lines ask at that rate, less what its registered invoices carry). Finance adjusts the lines; an empty Tax is worked out from the amount and the rate. The invoice's **Amount** is its lines' sum and its new **Tax** (zh-CN 税额) their tax.
- An invoice names its **Invoice Request** (zh-CN 开票申请); the invoice import takes an optional **Invoice Request** column (the request number). Only a request To Invoice or Partly Invoiced takes a new invoice, and one invoice, or a line of it, may not take the request above its **Not Yet Registered**; the refusal names the amount.
- The request's **Registered** (zh-CN 已登记) sums its issued invoices, Not Yet Registered is the rest, and the status follows: Partly Invoiced, then Invoiced once all of it is registered, and back when a registered paper invoice is voided. A request closed by Invoicing Complete stays Invoiced. Registered invoices count in the order's, the contract's and the account's Invoiced and leave Requested by the same amount.
- Permission sets: the new Invoice Line object is granted exactly as the invoice is in each set that names the invoice.
