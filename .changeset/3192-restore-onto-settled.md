---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

A deleted contact or opportunity can be restored from the recycle bin again when a settled quote, a closed opportunity or a converted lead named it (#3192).

Before, the restore was refused with "only its … can still be edited", for administrators too, and the record stayed deleted: deleting it had emptied the link on the frozen record, and the freeze refused the restore that fills it again. Now the restore puts the link back, also for a contact that was deleted together with its account.

A frozen record still takes no other link, and filling an empty one by hand is still refused.

On a converted lead that named the deleted contact or lead as its duplicate, only the link comes back: **Duplicate Of Type**, which the delete had emptied or marked as erased, stays as the delete left it.
