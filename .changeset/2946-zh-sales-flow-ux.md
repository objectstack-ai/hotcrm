---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Sales flow fixes from a walkthrough in a Chinese organization (#2946):

- **Lead Score counts Chinese, Japanese and Spanish job titles and the mobile number.** An IT director entered as 「IT 总监」 with a mobile number and a business email was scored 1 star, because only English titles and the Phone field counted. Such a lead now scores 3 stars, the same as "IT Director" with a phone. The Lead Score help text says the mobile counts and points to the manual. The manual page *Leads — Routing & Conversion* now shows how many stars each item adds. Scores already stored are not recalculated.
- **The New Lead dialog no longer shows an empty Duplicate Management heading.** The section appears only once one of its fields does: the reason is Duplicate, or the intake check has flagged the lead.
- **Accept says up front that it needs the signed copy.** In all four languages, the confirmation now begins by asking the rep to upload the customer's signed copy to Signed Copy first. Before, the rep learned this only from the refusal after confirming.
- **Submit for Review says who reviews.** The toast, in all four languages, now says that only a discount above the approval line goes to a sales manager. At or below that line nobody else reviews the quote, and the rep clicks Mark Presented when sending it. The quotes manual and help pages say the same; the In Review status keeps its name.
- **Admin manual: reps need the Sales Representative position.** That position is what opens the Sales app on My Deals. A rep given only the Sales Rep permission set opens on the Executive Overview, which shows zeros for someone who owns no records yet. Behaviour is unchanged.
