---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Automation: five rules that were each written as two flows are one flow again (#2842).** Case escalation, Large Deal Approval, Timesheet Approval, Travel Request Approval and Project Travel Request Approval each shipped an afterUpdate flow plus an insert-time twin labelled **(on create)**, because a record-change flow once bound exactly one event. Each is now a single flow bound to `record-after-write`, which runs when the record is created and again when it is edited.

FROM → TO:

- **Flows.** FROM 55 built-in flows, five of them `case_escalation_on_create`, `opportunity_approval_on_create`, `timesheet_approval_on_create`, `expense_request_approval_on_create` and `expense_request_project_approval_on_create`. TO 50: those five are gone, and `case_escalation`, `opportunity_approval`, `timesheet_approval`, `expense_request_approval` and `expense_request_project_approval` run on insert as well as on update.
- **Flow Runs.** FROM a record created in the triggering state (a case created Critical, a deal created at or over $100K, a timesheet or travel request created already Submitted) recorded its run under the `(on create)` name. TO it records under the surviving name. Runs already recorded under a retired name stay in **Flow Runs** as history; nothing is moved or deleted.
- **Behaviour.** Unchanged for every record a person or a shipped flow can create or edit: each flow's start condition, approvers, tiers, notices and closing writes are what they were, and on the insert run each condition admits exactly what the retired twin admitted. The one shape that differs is a deal *inserted* by a system integration already at **Rejected** and at or over the large-deal line: it is now sent for approval, as the next save of a rejected deal always was. A person cannot create a deal at Rejected (the field is read-only to them), and seed data starts no flow.

Labels and translations name the surviving flow only, in all four language packs; the Automation admin page and the SLA and Escalation page say so in English, Simplified and Traditional Chinese. No setup is needed.
