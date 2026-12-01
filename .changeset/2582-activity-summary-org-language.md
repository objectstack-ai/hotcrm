---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Activities: the timeline summary that Log a Call, Log a Meeting and Schedule a Meeting write is in the organization's language (#2582).** In a zh-CN organization, scheduling a meeting used to add an English line to the record's activity timeline, *Meeting scheduled: 需求讨论 (111 min)*. The three actions now declare that sentence under `texts` and write it with `ctx.text` (objectstack#35085, carried by the pinned 19.0.0-next.3), so it reads *已安排会议：需求讨论（111 分钟）* there, and likewise in Japanese and Spanish; the language is the organization's (its Localization setting, else the app's default language), never the clicking rep's, and a language with no translation keeps the English sentence. Entries already on a timeline are not rewritten. The Meetings & Calls page and the in-app Activities page say so.

Metadata-impact: reviewer
