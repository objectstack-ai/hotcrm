---
"hotcrm": minor
---

Order to Cash: who is told about invoice requests, finance's billing-info queue, the account's invoice quota, and who may enter invoices (#3060, part of the invoicing design #3050).

- **Notices** (inbox, four locales). A request approved to **To Invoice** tells everyone holding Accounts Receivable (`crm.invoice_request_to_invoice`); a rejection at any level tells the requester (`crm.invoice_request_rejected`); each issued invoice registered against a request tells the requester (`crm.invoice_registered`, new flow `invoice_registered_notice`). The requester's own recall, and an invoice entered with no request, tell nobody.
- **Billing Info to Verify** (zh-CN 待核实开票信息): finance's queue in the Order to Cash app's Invoice Requests group — enabled billing info not yet Verified.
- **The account** now shows **Requested** and **Available to Request** beside Invoiced, Uninvoiced and Unpaid, for all its deals together; each request is still checked against its own order or contract. Same audience as the account's Uninvoiced: hidden from the default member set and from project members.
- **Permissions.** The Finance Controller gains create and edit on invoices (so also voiding one) and create, edit and delete on their lines, and create on billing info; ⛔ still no delete on invoices or billing info. Sales still cannot enter an invoice directly: a rep's invoice comes through a request.
- Red-letter reversal notices and the Reversals to Register queue follow the reversal (#3059) once it lands.
