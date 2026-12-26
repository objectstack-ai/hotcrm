---
"hotcrm": minor
---

Invoicing and red reversal small fixes (#3142).

- **Red reversal requests.** **Other** is the last reason; with it the **Description** is required, in the Request Red Reversal dialog and on every other door. The New form no longer shows **Status**, and no list of red reversal requests (the invoice's tab included) offers **New**: a request starts only from **Request Red Reversal** on the invoice. **My Red Reversal Requests** lists the reader's own, under **My Work** in the Sales app.
- **Invoice requests.** The New and Edit forms no longer show **Status**; the steps move it. The requester's cancel reads **Cancel Request**, and its confirm dialog's buttons read **Cancel Request** and **Back** (FROM Cancel / Cancel). A cancelled request no longer offers **Edit**. The **Contract** picker lists the chosen account's contracts, on the invoice request and on the invoice.
- **Invoice lines** are named by their rate, `13%`: the save toast read “13” updated. Lines saved before this release take the name on their next save.
