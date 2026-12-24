---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Project Delivery: the project's **Billed** help and the billed measures' descriptions say what Billed counts (#2949).

- **Billed is the work a billing run took, not what the payment plans hold now.** The figure is unchanged; only its wording on screen and in data questions changes. FROM: the help of **Billed** and the descriptions of the **Billed Labor**, **Billed Expenses** and **Billed** measures of Project Financials said the amount "put on payment plan steps", which read as if that amount still stood on the order's plan. TO: they say Billed counts the billable time and expenses a Prepare Billing run took, at the amounts it billed them, and that a payment plan lowered or edited later does not change it. Example: a run bills 900, 400 of it is received, then the order is cancelled; the cancel lowers the billing payment plan to the 400 received, and the project still reads Billed 900 with nothing left to bill. In en, zh-CN, ja-JP and es-ES.
- **The Projects Overview Billed tile and the manuals say the same.** FROM: the **Billed** tile's subtitle read "Put on payment plan steps by Prepare Billing", and the Project Delivery manuals and the Projects docs (en, zh-Hans, zh-Hant) described Billed as the amount put on payment plans. TO: the tile reads "Work taken by Prepare Billing; not what the payment plans hold now" (in en, zh-CN, ja-JP and es-ES), and each manual sentence says Billed is the work a run took, not what the payment plans hold now.
- No data changes and nothing to run on upgrade.
