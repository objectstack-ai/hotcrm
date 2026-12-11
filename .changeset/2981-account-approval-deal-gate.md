---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Accounts: an account that is still **Pending** or **Rejected** in account approval can be followed up but not closed (REQ-0003, #2981).

- **What waits for approval.** FROM: account approval was only a status, so a pending account could already have accepted quotes, orders and contracts. TO: while the account is Pending or Rejected, a quote on it cannot be accepted, and no new order, contract (made by hand, or with Draft Contract on an order) or Delivery project can be created for it. Imports and automations are held the same way, so the order an accepted quote would create is not created either.
- **What carries on.** Leads, opportunities (a manual win included), creating and presenting quotes, activities, presales and internal projects, invoices, payments and payment plans work as before, and the orders, contracts and projects an account already has can still be edited, confirmed and collected. An account whose Approval Status is blank (an older account, or one Convert Lead created) or Approved is never held.
- **The message** says why without naming the account, in all four languages: a Pending account (「该客户尚未通过客户审批，暂不能接受报价 / 创建订单 / 创建合同 / 创建交付项目。请联系审批人在审批中心处理后再试。」, one sentence per step) asks for the approver's decision; a Rejected one (「该客户的审批已被驳回，请修改客户信息后重新提交审批。」) asks you to correct the account and click Resubmit for Approval. Draft Contract on such an account's order says so before it asks for the contract form, and drafts nothing.
- **Before upgrading**, have the approvers clear long-waiting account approvals: from this release those accounts cannot take new orders or contracts until they are decided. To switch account approval off altogether, give Approval Status a default of Approved, as before.
- REQ-0003 records the decision, which intentionally loosens its original 「审批通过后客户正式生效，可关联商机、项目」; the account, order, contract and quote docs and the in-app manuals say the same.
