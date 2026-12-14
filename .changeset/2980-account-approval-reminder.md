---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Account approval: an approval nobody handles now reminds its approvers, then tells the administrators (#2980).

- **New: Account Approval Reminder** (客户审批提醒), a scheduled flow that runs Monday to Friday at 01:00 UTC. FROM: an account approval nobody decided waited in the approval inbox with no reminder, for as long as nobody looked. TO: once it has waited 2 working days, its approvers get an inbox reminder each working day naming the account, how many working days it has waited and the date it was submitted; from 5 working days the organization's owners and admins get an overdue notice too. A request reopened with **Resubmit for Approval** after a rejection is reminded the same way. Approved, rejected and recalled requests send nothing.
- Working days are Monday to Friday; public holidays are not skipped. The two thresholds, the schedule and who counts as an administrator are set in `src/sales/flows/account-approval-reminder.flow.ts`.
- Like every scheduled flow, it runs only where the deployment switches scheduled work on (`OS_AUTOMATION_SCHEDULED_WORK_ENABLED`).
- Notification texts in English, Simplified Chinese, Japanese and Spanish. The account guide, the automation administration page and the in-app administrator manual describe the reminders.
