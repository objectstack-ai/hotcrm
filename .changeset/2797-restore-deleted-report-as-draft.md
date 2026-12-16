---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Expense reports: a report an administrator deletes while it waits for approval, or after it was rejected, comes back from the recycle bin as a Draft (#2797).

- FROM: the report went to the recycle bin reading Submitted (or Rejected), and its expenses were unlinked by the app. Restored, it read Submitted, totalled 0, held no expenses, and its approval did not come back: nobody was asked to decide it, and it could not be sent again.
- TO: the report goes back to **Draft** before it is deleted, its expenses with it, so the recycle bin holds a Draft. Restored, it comes back as a Draft with every expense nobody has put on another report linked back and its total recomputed; an expense sent on another report in the meantime stays there. Its old approval does not come back, and **Submit** sends the report again.
- A Draft report its owner deletes also restores with its expenses linked back: the expenses are now unlinked by the platform's own clear in every state, so a restore re-links each one nobody has put on another report. Before, a restored Draft came back empty.
- Unchanged: who may delete a report, the expenses going back to Draft at the delete, and an approved or paid report staying on record. Reports deleted before this release still restore as they were binned.
