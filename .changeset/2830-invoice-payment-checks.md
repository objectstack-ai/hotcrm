---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Order to Cash: three input checks on invoices and payments (#2830).** An invoice whose **Due Date** is before its **Issue Date** is refused, with a message naming both dates. A second **Issued** invoice with the same **Invoice Number** on the same account is refused (409), naming the number and the account; the number of a **Cancelled** invoice may be issued again, and another account may use the same number. A payment of 0 is refused. The form, the API and the CSV import give the same answer; each message ships in English, Chinese, Spanish and Japanese. An invoice of 0 is accepted as before. An invoice stored before this change with its dates the wrong way round, or a payment stored with an amount of 0, is refused on its next save until it is corrected, including by the system flow `sales_order_contract_fill`, which then skips that row when the order's contract changes and moves the others; invoices already sharing a number stay editable. The product pages and the in-app Order to Cash manual say so.

Metadata-impact: maintainer — validation rules tightened and a hook added (the class AGENTS.md assigns to a tightened rule until the reviewer says otherwise)
