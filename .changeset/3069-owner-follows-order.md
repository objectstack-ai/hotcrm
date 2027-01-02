---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

An invoice, a payment, an invoice request and a payment plan step belong to the person whose order it is (#3069). Who can open, edit or delete them does not change: they still follow their account.

FROM: these records belonged to whoever created them: an invoice and a payment to the finance person who entered or imported it, a request to its requester, a plan step to the person who planned it, or to nobody when the order's approval created it. They kept that owner when the order went to a colleague.

TO:
- **Owner.** The owner of the order; with no order, of the contract; with neither, of the account. The same however the record is made: on a form, with a button, by an import, by an automation or through the API. Leave the owner out of a file or a call: naming someone else needs the right to change owners on that object, and without it the record, or that row of the import, is refused (`403 PERMISSION_DENIED`, as before); with it, the name is replaced by the owner above.
- **It follows.** When the order, the contract or the account gets a new owner, with **Change Owner** or by an edit, the records it decides for get the same owner, whether or not the person handing over may edit invoices. A record moved to another order, contract or account takes that one's owner.
- **Change Owner** is not offered on the four, and the owner is read only on them.
- **Company.** Unchanged by a new owner. An invoice or a payment that names no document belongs to the company of the person who enters it, as before; its owner is the account's.
- Three new automations do the following: **Update Owner from Order**, **Update Owner from Contract** and **Update Owner from Account**. Switched off, the records keep their owner when the document gets a new one.

Records saved before this version keep their owner until their order or contract gets a new one, or, for an invoice or a payment that names neither, their account; nothing rewrites them.
