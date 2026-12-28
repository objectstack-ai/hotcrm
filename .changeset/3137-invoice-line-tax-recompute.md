---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

An invoice line's Tax now follows a change of its amount or tax rate (#3137).

- FROM: once a line had a Tax, editing its Amount or Tax Rate % kept the old Tax, so the line and the invoice's Tax were wrong until finance cleared the Tax and saved again. TO: a Tax the system worked out (what the old amount and the old rate give) is worked out again from the new ones, and the invoice's Tax follows.
- A Tax finance typed by hand is kept, as before, and the save now comes back with a warning asking finance to check it. A Tax typed in the same save as the new amount is the one kept.
- The field help in all four languages, the Invoice Requests page of the docs site and the in-app manual say so.
