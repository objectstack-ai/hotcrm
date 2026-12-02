---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Order to Cash: a cancelled order takes its payment plan off the books (#2829).** When an order becomes *Cancelled*, the new flow **Cancelled Order Trims Its Payment Plan** deletes its plan steps that have received nothing and lowers a partly received step's Planned Amount to what was received; a step received in full stays. So a cancelled order no longer shows in **Overdue Payment Plans** or **Planned This Month** with money open, and its contract's **Planned** stops counting it. The cancelled order's own **Unpaid** and **Uninvoiced** read 0. When part of a step was received, the trimmed plan adds up to less than the order's total, which is expected, so a cancelled order does not show **Payment Plan Differs** (#2881). The **Cancel Order** confirmation says the plan is trimmed, since a cancelled order is never reopened and nothing restores the deleted steps. The payments stay on the order and in the account's **Received**.

Orders cancelled before this release keep their steps: delete them by hand, or lower a partly received one to its Received. Their stored Unpaid and Uninvoiced read 0 from their next save. The in-app Collection Plan manual, the Collection Plan, Order to Cash, Orders and Automation pages say so, and also note that a step written by hand on a Draft order shows in Overdue Payment Plans once its date passes.

Metadata-impact: reviewer
