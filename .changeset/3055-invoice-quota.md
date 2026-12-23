---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: invoice requests draw on an invoice quota. The order and the contract show Requested and Available to Request, a request above what is available cannot be submitted, and an order or a multi-order contract cannot be lowered below what was invoiced plus what is requested (#3055, part of the invoicing design #3050).

FROM: an invoice request could be submitted for any amount, whatever its order or contract had already invoiced or had requested on other requests. Confirming an order, or changing a multi-order contract's value, was checked against Invoiced and Received only.

TO:
- **Requested** (zh-CN 申请中) on the order and the contract: the requests In Approval, To Invoice or Partly Invoiced, each by the part not yet registered as invoices (**Not Yet Registered** on the request, zh-CN 未登记金额). A contract's Requested includes its orders' requests. **Available to Request** (zh-CN 可申请额) = Uninvoiced − Requested, never below 0.
- Submitting (or resubmitting) a request above Available to Request is refused, naming the amount available: against the order when the request names one, else against the contract. Rejected, Withdrawn and Cancelled release the hold at once; Invoicing Complete releases the rest.
- No automatic rejection in approval: a request In Approval shows **Available to Request** and **Quota Check** (zh-CN 额度检查). When another request or an invoice registered directly has since taken part of the amount, Quota Check reads **Over Available** in red, and the row is red on Awaiting My Approval; the approver decides.
- Confirming an order whose Total Price is below Invoiced + Requested, or changing a multi-order contract's value below Invoiced + Requested, is refused; the message now names both amounts. The Received check is unchanged.
- Who reads the new figures: whoever reads the order; on the contract the roles that read its Uninvoiced. Project managers read the order's and the contract's Requested without reading the invoice requests themselves.

The invoice does not yet link to its request (that comes with invoice registration, #3057), so Not Yet Registered is a request's whole Amount until then, and the per-registration cap arrives with that link.
