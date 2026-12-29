---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Group of companies: each document takes its company from the document it is made from, and ERP numbers are unique within a company, so two companies of a group can each have an INV-001 (#3067). With one company, or none, documents and imports work as before, except for the import's Order column (below).

FROM: a document's company was that of its owner. **ERP Reference** on an invoice and on a payment, and **External Reference** on an order, were unique in the whole organization, so a second company's INV-001 updated the first company's record.

TO:
- **Company of a document.** Decided once, when the record is created, by the first of these that is filled and has a company: a quote takes its opportunity's; an order its quote's, contract's or opportunity's; a contract its order's or opportunity's; a payment plan step and an invoice request their order's or contract's; an invoice its invoice request's, order's or contract's; a payment its invoice's, plan step's, order's or contract's; a project its order's, contract's or opportunity's. With none of them, the owner's company, as before. The company is recorded; permission sets and sharing decide who sees a record, as before.
- **Numbers.** **ERP Reference** (invoice, payment) and **External Reference** (order) are unique within a company. Account names, contact emails and **Invoice Number** keep their rules.
- **Imports.** The invoice and payment imports match **ERP Reference** within the company of the row: that of the document it names, else that of the person who imports. A new optional column **Owning Company** names another company, only one that person may write for. Saved templates without it keep working.
- **The import's Order column takes the order number only** (SO-0001). FROM: it also took the order's **External Reference**, which can now stand on one order per company. A row that carries an external reference there fails and says so; nothing is written. Put the order number in the file.

Upgrading a database that already has records:
1. If the organization has a business unit of kind Company, run `os migrate owning-companies` to preview, then with `--apply` to write the company on existing records. Until then an import of a company does not find a record without one: the row fails as a duplicate, and nothing is doubled.
2. Run `os migrate apply`. It replaces the three organization-wide unique indexes; until then a second company cannot reuse a number.

Keep this order: with step 2 first, an import could add a second record beside one that has no company yet. An organization without a company needs only step 2.
