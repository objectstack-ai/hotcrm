---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Order-to-cash and contract wording says what is true (#2831).**

- **Payment Terms in Chinese.** `Due on Receipt` read 「货到付款」 (cash on delivery) in the Chinese interface. It now reads 「见票即付」, the same meaning as the English, Japanese and Spanish labels, and the Chinese Contracts page lists it under that name.
- **Framework contract quota warning.** The warning said the order counts against the contract now, also on a draft order, while Remaining Quota counts only confirmed and completed orders. It now says Remaining Quota goes below zero when this order is confirmed, or already has if it is.
- **End Date before Start Date.** A contract (or a Change) whose End Date is before its Start Date was refused with the term-mismatch sentence and a negative month count. It is now refused saying just that: "The End Date (…) is before the Start Date (…)." The same writes are refused as before; only the sentence changed.
- **Change on a contract that is not activated.** The refusal said "A draft contract is edited directly" also for a contract in approval. It now says only that Change applies to an activated contract and this one is not activated.

Metadata-impact: reviewer — text and translations; one hook refusal reworded, the same writes refused
