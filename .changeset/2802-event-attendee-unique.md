---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Meetings and calls: a person is on a meeting once (#2802).** Before, the same contact, lead or colleague could be added to one meeting twice, with **New** on the meeting's attendee tab, an import or the API: the attendee list showed the person twice, its count read one more, and the two rows could carry different responses, so "meetings this contact attended" counted the meeting twice. Now a second attendee row for the same contact, lead or user on the same meeting is refused with a message that names the person and the meeting, in English, Simplified Chinese, Japanese and Spanish, and nothing is saved; changing an attendee to a person already on the meeting is refused the same way. **Log a Call** and **Log a Meeting** already skipped a person named twice and are unchanged. A person added once as a lead and once as a contact still holds two rows. *External* attendees, a free-text name, are not checked for duplicates: two same-name guests on one meeting both save. A meeting that already held a duplicate keeps it, and its rows can still be edited; remove the extra row to set its count right. The meetings and calls page (English, Simplified and Traditional Chinese) states the rule.
