---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Local demo: the quick start says how to turn scheduled work on, and `pnpm demo:staff` gives the reps leads and a demo project its team (#3023).

FROM: on `pnpm dev`, no scheduled flow ran (the platform runs them only when `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is `true`), and neither README said so; a case past its SLA still read as not violated. `pnpm demo:staff` left every seeded lead with the sales manager, so a rep signed in to an empty Leads list, and no project had a member, so nobody could book time.

TO: both READMEs and the closing lines of `pnpm demo:staff` say how to turn scheduled work on and what stands still without it. `pnpm demo:staff` hands a lead to the rep whose territory holds the account its company matches (the account Convert Lead would use); the leads no account matches stay with the sales manager. It staffs the Wayne Operations Module Rollout project with the dev admin as project manager and the finance controller as finance partner, and books the dev admin's hours on it for this week and last, so My Week and the project's timesheets show real hours and cost. Nothing changes in the published app: the staffing runs only on a local demo box.
