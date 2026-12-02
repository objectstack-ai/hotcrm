---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Record pages: the tab order of Accounts, Contacts, Opportunities, Quotes and Orders is now declared (#2742).** Each of the five objects now lists its record-page tabs in `relatedLists`, built-in tabs (Attachments, Approvals, Activity) included, and the Order to Cash, Revenue and Project Delivery modules place the tabs they bring with their object extensions' `place`. The order is the one these pages showed before, so nothing moves for users today: it no longer depends on the order in which the platform finds the related objects, and it stays put when a module is turned off or another package adds a list. A new related list on one of these objects now shows only once it is added to that object's `relatedLists`.

Metadata-impact: reviewer
