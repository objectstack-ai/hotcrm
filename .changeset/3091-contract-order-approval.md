---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Orders: an order under an order contract or a framework agreement is approved on **Confirm Order** by its contract's rules (#3091, Contracts 10 of #3084).

- **FROM → TO.** FROM: an order under a contract or a framework agreement was confirmed directly, and going over a framework agreement's quota only warned (#2807). TO: **Confirm Order** on such an order decides by the contract: it confirms the order, refuses with the reason, or submits it to the **Order Approval** of #3090 (Sales Manager; Sales Director too over 500,000). The toast says *Confirmed, or In Approval*, and the message under it says when the order was submitted. A new **Approval Reason** on the order (and its highlight strip) tells the approver why; a new **Approval Amount** is what the director's level reads.
- **Order contract.** Approved (Pending Signature or Activated) with its value equal to the order's Total Price: confirmed, without waiting for the signed copy. A Draft or In Approval contract: the order is refused until the contract is approved, and while the contract is In Approval the order's lines and amount are locked. Changed after activation: confirmed once a contract change for that amount is approved. Expired or Terminated: refused. An order approved first and given an order contract later: the contract is approved by a Sales Manager alone while its amount is not higher than the order's Approved Amount.
- **Framework agreement, within quota.** Every line's deal price (its Discount % and the order's) against the product's list price: more than 30% below on any line, a Sales Manager approves; a line without a list price, or an order with no lines, a Sales Manager approves (「没有标准价，无法判断折扣」); over 500,000, the manager then the director. A discount the order's quote had approved, at the quote's price, is not judged again. Judged again on every Confirm.
- **Over quota, or a total of 0.** Always approved; over quota the director is added when the agreement's orders with this one total over 500,000, at a total of 0 by the order's own amount. #2807's warning stays as the heads-up and now says so.
- **An agreement drafted from the order.** Draft Contract's screens remind that the agreement total starts at the order's amount; submitting it with the two still equal shows a warning and goes through. On submission the agreement stamps the order's amount and deepest discount (**Source Order Amount**, **Source Order Discount %**, on its highlight strip). The order waits for the agreement's approval, then confirms directly while it is unchanged; changed, it is judged as above.
- **Upgrade.** Draft orders under a contract or framework agreement follow these rules from their next Confirm. Confirmed orders are untouched. The Orders and Contracts pages and the in-app Orders and Contracts manuals are updated in every language.
