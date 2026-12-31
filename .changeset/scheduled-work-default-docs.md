---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Before you upgrade: scheduled work now runs by default.** On ObjectStack 19.1.0 a deployment runs HotCRM's scheduled flows whenever `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is unset. Before, unset meant off. A deployment that never set the variable starts running them after the upgrade: SLA sweeps, quote and contract expiry, renewal tasks, stalled-deal and account-approval reminders, task reminders and forecast snapshots, which write records and send notifications. If you want SLA sweeps, quote expiry, renewal tasks and reminders to stay off, set `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=false` on the server before you upgrade.

FROM: the README, the Administration › Automation page, the in-app admin guides and the `pnpm demo:staff` hint said scheduled work was off unless the variable was `true`.

TO: they say it runs unless the variable is `false`, and how to keep it off. No flow, schedule or setting changed.
