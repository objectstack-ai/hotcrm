---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Invoicing (#3145, part of #3050): invoice requests and invoices name their fields as the invoice face does, and show the amount before tax.

- **Amount before tax.** The total that was called **Amount** is now **Total (Tax Incl.)** (价税合计), and **Tax** on the request and the invoice is **Total Tax** (税额合计). New: **Total Amount (Tax Excl.)** (金额合计（不含税）) on the request and the invoice, and **Amount (Tax Excl.)** (金额（不含税）) on each request line and invoice line, worked out as the total less the tax. A line of 113 at 13 % reads 100 before tax, 13 tax, 113 in total; the request's three totals are each the sum of its lines. They are worked out whenever a record is shown, so requests and invoices made before this release show them too. An invoice with no lines (typed or imported with its total alone) shows no amount before tax, since its tax is not known.
- **The request is grouped as the invoice face:** General, Buyer, Invoice, Lines, Recipient, Approval. Renamed: Notes → **Request Notes**, Registered → **Registered Invoice Amount**, Approver → **Current Approver**, Invoice Title / Taxpayer ID / Address / Phone / Bank / Bank Account → **Buyer Name / Buyer Taxpayer ID / Buyer Address / Buyer Phone / Buyer Bank / Buyer Bank Account** (on the billing info too), Receiving Email → **Recipient Email**; in Chinese 收件人 → 收票人 on the billing info. New on the request: **Invoice Remarks** (发票备注), what is printed in the invoice's remark box, and **Recipient Mobile** (收票手机), carried from the billing info like the other details.
- **Lines:** Item → **Item Name** (项目名称), Specification → **Specification / Model** (规格型号), Tax Rate % → **Tax Rate / Levy Rate** (税率/征收率), Amount (Tax Incl.) → **Total (Tax Incl.)** (价税合计); new optional **Unit** (单位). Entry is unchanged: the unit price tax included, and the tax per line as before.
- **Invoice:** Invoice Kind → **Invoice Name** (发票名称). The red reversal request's Amount → **Total (Tax Incl.)**.
- **Owner** no longer shows on invoice requests, their lines, invoices, invoice lines, red reversal requests and billing info, so the **Other** section is gone. The owner is kept and still drives access exactly as before.
- **Import:** the invoice template's **Amount** column is now **Total (Tax Incl.)**. A file made before, with an **Amount** column, imports exactly as it did.
- Only labels and computed display fields change: no field is renamed underneath, no data moves, and nobody gains or loses access. Totals on orders, contracts and accounts (Invoiced, Uninvoiced, Available to Request) are not renamed.
