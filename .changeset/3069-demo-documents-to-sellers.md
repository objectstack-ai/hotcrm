---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Local demo: `pnpm demo:staff` hands the sample quotes, contracts and orders to the sales rep (#3069).

FROM: they stayed on the administrator, and so did their payment plan steps, invoices and payments. The rep could open them, because she can open their accounts, but every one of them named the administrator as its owner.

TO: each goes to the owner of its opportunity, or, without one, to the rep whose territory holds its account. Its billing records follow by the app's own rule. In the sample data all of them are on North American accounts, so they are the North America rep's, and the **Owner** column of the quote, contract and order lists shows her. Who can open what does not change: these documents follow their account. Running the script again on a database staffed earlier hands them over too. A document waiting for approval stays until the approval is decided; one the server refuses stays and the script ends with an error that names it.

Nothing changes in the published app: the script runs only against a local demo server.
