---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Invoicing (#3052, part of #3050): accounts keep their billing details, and invoices carry their type and medium.

- **Billing Info** — a new tab on the account: invoice title, taxpayer ID, billing address and phone, bank and account, the default invoice type and medium, and where the invoice goes (recipient, mailing address, receiving email). An account keeps several; marking one **Default** clears the others, a **Disabled** one is never the default, and only finance (Accounts Receivable, Finance Controller) ticks **Verified**. Sales keeps the billing info of the accounts it edits.
- **Invoice Type** (VAT special / VAT ordinary) and **Invoice Medium** (fully digital e-invoice / paper) on the invoice, shown together as the official name (**Invoice Kind**, e.g. 「电子发票（增值税专用发票）」). Required on a new invoice; an existing invoice may stay without them and counts as paper.
- **E-invoices cannot be voided**: Cancelled is not offered on one, and a save or import that cancels one is refused with 「数电发票不能作废，请申请红冲」. A paper invoice is voided only in its issue month, with a Void Reason, a Void Date and All Copies Recovered.
- The invoice import and its template carry Invoice Type, Invoice Medium, Void Reason, Void Date and All Copies Recovered. **FROM → TO** for an import file: a row that creates an invoice now needs the two new columns.
