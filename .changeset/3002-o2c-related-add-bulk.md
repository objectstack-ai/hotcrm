---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Order to Cash: invoices, payments and payment plan steps accept batch writes, so Add on their related tabs links what it picks (#3002).

The three objects now allow `bulk` among their API methods, as deals, quotes and project budgets already do. That one setting has three effects:

- **Add on the related tabs.** On an order's **Payment Plans**, **Invoices** and **Payments** tabs and on a payment plan step's **Payments** tab, **Add** links the picked records in one save. FROM: confirming a pick most likely failed with an English `bulk` message (not measured on these tabs), and on ObjectStack 19.0.0 the button would have been withheld. TO: the pick links, and the order's Invoiced and Received and the step's Received count it. An order under another contract is still refused, in the user's language.
- **Multi-select Delete on the same tabs.** Whoever may already delete these records one by one can now select several on the tab and delete them together. Each row is deleted as that person, with the same checks as a single delete: a sales rep, who only reads invoices and payments, still cannot delete them.
- **Batch routes for API callers.** The per-object batch routes (`/api/v1/data/OBJECT/batch`, `createMany`, `updateMany`, `deleteMany`) and the cross-object `/api/v1/batch` now accept these three objects. They create, update and delete rows by record id; a batch upsert matches on the record id only, not on the ERP reference, so an ERP that writes invoices and payments keyed on their ERP reference still goes through the invoice and payment imports. Every row is still written as the caller, through the same permission set, sharing rule, validation and hook as a single save; nobody gains access they did not have.
