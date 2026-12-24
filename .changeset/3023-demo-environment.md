---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Local demo: the quick start says how to turn scheduled work on. `pnpm demo:staff` gives the reps leads and adds a consultant, so Project Delivery shows real figures (#3023, ruling 7903867312 on #3028).

FROM: on `pnpm dev`, no scheduled flow ran (the platform runs them only when `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is `true`), and neither README said so. A case past its SLA still read as not violated. `pnpm demo:staff` left every seeded lead with the sales manager, so a rep signed in to an empty Leads list. No project had a member, so nobody could book time, and the Project Delivery dashboard read zero.

TO: both READMEs and the closing lines of `pnpm demo:staff` say how to turn scheduled work on and what stands still without it. `pnpm demo:staff` hands a lead to the rep whose territory holds the account its company matches (the account Convert Lead would use). It deals the rest in seeded-email order to the rep with fewer leads, and every third stays with the sales manager. On a fresh database that is 8, 7 and 6 of 21.

A new demo user, `consultant@objectos.ai` (Project Team Member), is staffed on the Wayne Operations Module Rollout project with the dev admin as its project manager and the finance controller as finance partner. She books her hours for last week and this week. Last week's timesheet is submitted as her and approved by the dev admin, so the project's Actual Cost, Approved Hours and Budget Used read above zero. A second run changes nothing.

A database staffed by an earlier version keeps its old lead owners: run `pnpm demo:reset` and start again to see the new split. Nothing changes in the published app: the staffing runs only on a local demo box.
