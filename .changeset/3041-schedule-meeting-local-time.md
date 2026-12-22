---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

**Schedule a Meeting** takes the time in your own time zone (#3041).

- FROM: the dialog asked for **Start Date (UTC)** and **Start Time (UTC)**, so a 15:00 meeting in UTC+8 had to be entered as 07:00. TO: one **Starts At** field, read in the time zone your computer is set to: type 15:00 for a 15:00 meeting. This holds on leads, contacts, accounts, opportunities and cases, in all four languages. The date and time pair was a stand-in until the platform's datetime input could be submitted from an action dialog (objectstack#5061).
- **Breaking for a caller that runs `schedule_meeting` itself**, through the API or an MCP client: FROM the params `start_date` (`YYYY-MM-DD`) and `start_time` (`HH:MM`, read as UTC). TO one required param `start`, an ISO-8601 instant with an explicit zone, such as `2026-08-10T07:00:00.000Z` or `2026-08-10T15:00:00+08:00`. The old pair, or a `start` with no zone, is refused with `VALIDATION_ERROR` (400) and nothing is written. Nothing inside HotCRM called it with the old params.

Meetings already booked are unchanged. Record pages show times in the organization's time zone (Setup → Localization, UTC until it is set), so a person whose computer is set to another zone sees the event at the organization's hour there.
