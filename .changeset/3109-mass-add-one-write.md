---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Enroll Members** and **Add Products** add a whole list in one step, so a long list takes a fraction of the time (#3109). Adding 50 people to a campaign asks the database about 475 times instead of about 3,600, and 13 products to a price book 149 times instead of 375. Who is added stays the same: a person or product that is refused is left out alone, and the run still says how many were added, were already there or were refused, with each reason in the flow run log. Adding several campaign members any other way, such as an import, asks the database less often too.

The campaign's numbers, such as **Number Sent**, are now right as soon as members are added. They used to follow a moment later, in the background; adding one member by hand therefore takes slightly longer to answer.

Two people who run **Add Products** on the same price book at the same time no longer risk two prices for one product. A single request that names the same person or the same product twice is refused with a message that names them.
