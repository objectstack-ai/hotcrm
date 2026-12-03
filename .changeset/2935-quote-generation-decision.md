---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**HotCRM loads again on hosts at ObjectStack after 19.0.0-next.3 (#2935).** The cloud's newer framework refuses a flow step that branches to two screens one after the other, and **Generate Quote from Opportunity** ended that way: after the notification it went to "Quote Created" or "Quote Created, Lines Missing" on two conditions side by side. The refusal applies to the whole release, so on the staging cloud every environment with HotCRM 7.0.1 installed started without HotCRM at all. The flow now picks the result screen through a decision step, which takes exactly one of the two. What the rep sees is unchanged: the same two screens, on the same condition.
