---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Sales flow fixes from a walkthrough in a Chinese organization (#2946):

- **Lead Score counts Chinese, Japanese and Spanish job titles and the mobile number.** An IT director entered as 「IT 总监」 with a mobile number and a business email was scored 1 star, because only English titles and the Phone field counted. Such a lead now scores 3 stars, the same as "IT Director" with a phone. The Lead Score help text says the mobile counts and points to the manual. The manual page *Leads — Routing & Conversion* now shows how many stars each item adds. Scores already stored are not recalculated.
- **The New Lead dialog no longer shows an empty Duplicate Management heading.** The section appears only once one of its fields does: the reason is Duplicate, or the intake check has flagged the lead.
- **Accept says up front that it needs the signed copy.** In all four languages, the confirmation now begins by asking the rep to upload the customer's signed copy to Signed Copy first. Before, the rep learned this only from the refusal after confirming.
