---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Revenue: a quote's Approved Discount % now reads as the discount the manager approved (#2920).** Before, the field was read as a fraction, so an approved 35% discount showed as `3,500.00%` on the quote's record page, beside its Discount % of `35.00%`. Now it shows `35.00%`. The stored number, the API, exports and the discount approval itself are unchanged: an approval still covers the discount it was given for and no deeper one. No setup is needed.
