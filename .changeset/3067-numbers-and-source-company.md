---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Group of companies: each document takes its company from the document it is made from, and ERP numbers are unique within a company, so two companies of a group can each have an INV-001 (#3067). An organization without a company keeps one set of numbers, as before. With one company, an import by a member of it no longer finds a record of no company: see **Who belongs to the company** below. The import's Order column changes for everyone.

FROM: a document's company was that of its owner. **ERP Reference** on an invoice and on a payment, and **External Reference** on an order, were unique in the whole organization, so a second company's INV-001 updated the first company's record.

TO:
- **Company of a document.** Decided once, when the record is created, by the first of these that is filled and has a company: a quote takes its opportunity's; an order its quote's, contract's or opportunity's; a contract its order's or opportunity's; a payment plan step and an invoice request their order's or contract's; an invoice its invoice request's, order's or contract's; a payment its invoice's, plan step's, order's or contract's; a project its order's, contract's or opportunity's. With none of them, the owner's company, as before. The company is recorded; permission sets and sharing decide who sees a record, as before.
- **Numbers.** **ERP Reference** (invoice, payment) and **External Reference** (order) are unique within a company. Account names, contact emails and **Invoice Number** keep their rules.
- **Imports.** The invoice and payment imports match **ERP Reference** within the company of the row: that of the document it names, else that of the person who imports. A new optional column **Owning Company** names another company, only one that person may write for. Saved templates without it keep working.
- **The import's Order column takes the order number only** (SO-0001). FROM: it also took the order's **External Reference**, which can now stand on one order per company. A row that carries an external reference there fails and says so; nothing is written. Put the order number, or the order's record ID, in the file.
- **The REST batch upsert cannot match by ERP Reference.** ObjectStack 19.1 lets a batch upsert on `/api/v1/data/crm_invoice/batch` and `/api/v1/data/crm_payment/batch` match rows by a field that is unique in the organization. A number that is unique within a company does not say which record is meant, so `matchFields: ["erp_ref"]` answers 400, for an organization without a company too. An ERP sends its rows to the import endpoint, `POST /api/v1/data/crm_invoice/import`, with the import mapping, as before.
- **Who belongs to the company.** Records of no company are a number group of their own, also with one company. FROM: a second import of a number updated the record, whoever imported it. TO: when a member of the company and a person outside it (often an integration's user) import the same number, a payment is entered twice, and an invoice row fails if its Invoice Number is the same and is entered twice if not, whichever of the two came first. Make everyone who imports, and every owner of documents, a member of the company.
- **A deposit that gets its order later.** FROM: importing it again with its order updated it. TO: when the order belongs to another company than the first row got, it is a second payment, and an invoice row fails because its Invoice Number is already used. First move the record to the order's company with **Move to Another Company** in the **⋯** menu on its page, then import the row with its order. The accountant can move a payment; among HotCRM's own permission sets only the System Administrator's can move an invoice. For a payment that is to stay with the first company, fill in **Owning Company** in both files with that company: it then stays there. With only one company the menu does not show the entry: delete a payment of no company, then import the row with its order; for an invoice of no company, fill in the order by hand, then run `os migrate owning-companies --apply`.

Upgrading a database that already has records:
1. If the organization has a business unit of kind Company, run `os migrate owning-companies` to preview, then with `--apply` to write the company on existing records. A record whose company cannot be decided, because neither its documents nor its owner has one, stays unmarked, and an import by a member of the company enters it a second time: put the owners in the company and run it again. Until then an import of a company does not find a record without one: the row fails as a duplicate, and nothing is doubled.
2. Run `os migrate apply`. It replaces the three organization-wide unique indexes; until then a second company cannot reuse a number.

Keep this order: with step 2 first, an import could add a second record beside one that has no company yet. An organization without a company needs only step 2.
