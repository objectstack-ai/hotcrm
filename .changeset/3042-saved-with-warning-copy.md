---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

A move that was saved is no longer called invalid, and one Chinese report name says what the report counts (#3042).

- **The off-path warning on a deal, a lead and a case says the move was saved.** Moving a deal from Prospecting straight to Negotiation saves, and the console showed "Saved — with warnings" beside "Invalid opportunity stage transition". FROM: "Invalid opportunity stage transition". TO: "The new stage was saved, but this move is outside the usual path for a deal. Check that the stage is right." The lead and case status warnings change the same way, in all four languages. Which moves are allowed and what is refused are unchanged.
- **The Chinese label of Lead Engagement by Month is now 「每月已联系线索」** (was 「每月线索跟进」), the term its own description uses. The report counts leads by the month they were last contacted; its data, link and English name are unchanged.
- **The docs say who sees the warning.** The leads, cases, pipeline and state machine pages and the in-app lead and case manuals described it only as a log entry; they now say it comes back to the person who saves the record. The state machine page adds that a bulk edit, a save together with lines and an import show no notice and only write the log line. The opportunities page already said this and only quotes the new wording.
- **The state machine and quotes pages no longer say that printing presents a quote.** The first said printing takes a Draft quote straight to Presented, the second that an approved quote can be presented by printing it. Mark Presented presents a quote; a Draft quote goes to In Review or Expired.
