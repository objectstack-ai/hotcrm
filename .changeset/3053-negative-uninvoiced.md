---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Order to Cash: Unpaid and Uninvoiced may go below zero, and lowering an order's or a multi-order contract's amount below what was invoiced or received is refused, naming the amounts (#3053, part of the invoicing design #3050).

FROM: on the order, the contract and the account, Unpaid and Uninvoiced stopped at zero, so an order paid or invoiced above its amount read 0 and hid by how much; on the account it counted 0 and offset nothing. Confirming an order below its figures was refused with a message that named the fields but not the amounts, and a multi-order contract's value could be changed to below what was already invoiced or received under it.

TO:
- Unpaid and Uninvoiced are the amount less Received, and less Invoiced, with no floor: an order of 1,000 with 1,250 invoiced reads Uninvoiced −250. Two new read-only figures beside them, **Over-received** and **Over-invoiced** (zh-CN 多收 / 多开), show the amount over, and only while there is one, on the order, the contract and the account. The account sums each deal's own figure, a negative one included, so an over-invoiced or overpaid deal offsets the others. A cancelled order still reads 0 in both. The account's two new figures are read by the same roles as its Unpaid and Uninvoiced.
- Confirming an order whose Total Price is below its Invoiced or Received is refused as before; the message now names the total and the figure, with both amounts.
- Change on an activated multi-order contract, or an edit of a draft one, that would set its Contract Value below its Invoiced or Received is refused, naming the amount. Order contracts follow their order; Other contracts are not checked. A contract already below its figures keeps saving edits that leave its value alone.
- Overdue still follows the payment plan, unchanged. Order amounts are tax-inclusive (Total Price = Subtotal − discount + Tax + Shipping), as is an invoice's Amount.

A negative figure is not drawn in red: at the pinned `@objectstack/*` 19.0.0 a field's own `conditionalFormatting` has no renderer, so the Over-received and Over-invoiced figures carry the hint.
