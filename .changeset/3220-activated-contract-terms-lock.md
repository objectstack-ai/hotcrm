---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The terms of a contract lock when it is activated (#3220, the maintainer's rule of 2026-12-31). On an **Activated** contract the **Account**, **Start Date**, **Contract Term (Months)**, **Billing Frequency**, **Contract Type**, **Special Terms**, **Signed Date**, **Signed By** and **Signed Copy** are now read-only on the Edit form, beside the Contract Value, End Date and Payment Terms that already were. A person's direct change to one through the API or an import is refused with 409 `RECORD_LOCKED`, naming the field and pointing to **Change** (en, zh-CN, ja-JP, es-ES). Contract Name, Description, Contract Document, Primary Contact, Related Opportunity, Billing Address, the owner and the renewal settings stay editable. Draft, In Approval and Pending Signature contracts are unchanged: the upload of the signed copy still activates the contract and keeps a Signed Date and Signed By typed on the same save, and an applied change order still moves the end date and re-counts the term. An **Expired** contract keeps the same locks, on the form and on the server: a person's direct change is refused with 409 `RECORD_LOCKED`, saying the expired contract stays on record as it was signed and a renewal is a new contract; the expiry sweep still moves an Activated contract to Expired. A **Terminated** contract is not locked, because a Draft can be terminated too.
