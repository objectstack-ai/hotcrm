# REQ-0017: Cancel an order with a reason, after its invoices are reversed

- **Status**: Triaged
- **Source**: Maintainer (internal). The task list handed over on 2027-01-01, and the roadmap hotlong approved on 2027-01-02.
- **Raised**: 2027-01-01
- **Disposition**: **B standard-enhancement**
- **Traceability**: card hotcrm#3278

## Raw requirement (verbatim)

> 取消订单写原因，有有效发票时先红冲：已开票 40,000 的订单取消被拒绝，红冲后可以取消，应收会计收到通知

## Standard product analysis

Cancel Order is one click on a Draft or Confirmed order. Issued invoices stay, while the order's Uninvoiced and Unpaid read 0. Finance is not told.

## Disposition & rationale

**B, standard.** An order that is cancelled under a valid invoice leaves the books wrong for any customer that invoices.

## Product response

A reason is required on the move to Cancelled. The move is refused while an invoice of the order still counts. The receivables accountants of the order's company are told. The card holds the full design and its acceptance.

## Acceptance

The example in the raw requirement.
