---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Before you upgrade: scheduled work now runs by default.** On ObjectStack 19.1.0 a deployment runs HotCRM's scheduled flows whenever `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is unset. Before, unset meant off. A deployment that never set the variable starts running them after the upgrade: SLA sweeps, quote and contract expiry, renewal tasks, stalled-deal and account-approval reminders, task reminders, forecast snapshots and Campaign Auto-Completion, which write records and send notifications. If you want them to stay off, set `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=false` before you upgrade, in the server's environment or in a `.env` file in the directory the server starts from, and confirm with `os doctor`. Under the `isolated` tenancy posture these flows stay unarmed either way, because none of them names the organization it acts as.

A deployment that runs several servers also needs a cluster driver they share, or the variable set to `false` on every server but one; otherwise every sweep and notification runs once per server. Where a host composes its own kernel, as a hosted environment does, the host's scheduled-work policy outranks the variable and a tenant administrator has no server variable to set: ask your host. `os doctor` reads the variable alone, so there the startup summary says whether the flows are bound.

FROM: the README, the Administration › Automation page, the in-app admin guides, the product and getting-started pages that mention the renewal sweep, reminders, SLA escalation and scheduled alerts, and the `pnpm demo:staff` hint said scheduled work was off unless the variable was `true`.

TO: they say it runs unless the variable is `false`, how to keep it off, and what several servers or a hosted environment need; What's New warns about it under the next release. No flow, schedule or setting changed.
