---
title: Automation — Where Every Threshold Lives
description: Every automated threshold and schedule, the flow that defines it, the scheduled-work switch, and the AI skills.
order: 2
# sources: the automation metadata this doc documents. The knobs table is
# guarded by test/docs-drift.test.ts; build ignores unknown frontmatter keys.
sources:
  - flow:opportunity_approval
  - flow:contract_approval
  - flow:sales_order_approval
  - flow:account_approval_reminder
  - flow:lead_assignment
  - flow:opportunity_stagnation
  - flow:opportunity_won_alert
  - flow:quote_generation
  - flow:quote_expiration
  - flow:case_sla_monitor
  - flow:case_escalation
  - flow:billing_owner_fill
  - flow:contract_renewal
  - flow:contract_expiration
---

# Automation — Where Every Threshold Lives

For administrators and implementers. The user guides tell people what the system
does on its own; this page tells you **where each of those rules is defined**,
so you can tune it.

## Automation knobs

The business rules are defined in the **flows**, and each package keeps its own
flows in its `flows/` directory. To change a threshold, edit the flow and
redeploy. These are the values an admin most often revisits:

| Behavior | Current setting | Defined in |
|---|---|---|
| Large-deal approval (manager) | amount **$100,000 or more** | `opportunity-approval.flow.ts` |
| Large-deal approval (+ director) | amount **> $500,000** | `opportunity-approval.flow.ts` |
| Contract approval (+ director) | Approval Amount **> 500,000**, or a framework agreement of 0 | `contract-approval.flow.ts` |
| Order approval (+ director), an order with no contract or under a framework agreement | Approval Amount **> 500,000** | `sales-order-approval.flow.ts` |
| Quote approval (+ director) | Approval Amount (the quote's subtotal) **> 500,000** | `quote-discount-approval.flow.ts` |
| Hot-lead follow-up SLA | **1 day** (Lead Score ≥ 4★) | `lead-assignment.flow.ts` |
| Standard-lead follow-up SLA | **3 days** | `lead-assignment.flow.ts` |
| Account approval reminder | approvers reminded from **2 working days** pending, the organization's owners and admins told too from **5 working days**, once per working day, swept weekdays **01:00** (scheduled work only) | `account-approval-reminder.flow.ts` |
| Stalled-deal nudge | **> 14 days** in stage, swept daily **07:30** (scheduled work only) | `opportunity-stagnation.flow.ts` |
| Won-deal alert | **Closed Won** at **$100,000** or more | `opportunity-won-alert.flow.ts` |
| Quote default validity | **30 days** | `quote-generation.flow.ts` |
| Quote auto-expiration sweep | daily **01:00** (scheduled work only) | `quote-expiration.flow.ts` |
| Case SLA breach sweep | **hourly** (scheduled work only) | `case-sla-monitor.flow.ts` |
| Missing owners on payment plans, invoice requests, invoices and payments | **hourly**, the owner of the order, else of the contract, else of the account; an invoice without a due date also gets the one its payment terms give (scheduled work only) | `billing-owner-fill.flow.ts` |
| Critical-case auto-escalation | priority = **Critical** | `case-escalation.flow.ts` |
| Contract renewal reminder | each contract's **Renewal Notice Days** (at most **120 days**), swept daily **08:00** (scheduled work only) | `contract-renewal.flow.ts` |
| Contract auto-expiration | past **end date**, swept daily **00:00** (scheduled work only) | `contract-expiration.flow.ts` |

## Scheduled work runs unless you switch it off

The seven rows marked *scheduled work only* are scheduled flows. Since ObjectStack
19.1.0 a deployment runs them whenever `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` is
unset; before 19.1.0, unset meant off. It is set on the server by whoever runs
it, not in **Setup**. Setting it to `false` (`0`, `off` and `no` also count)
turns them all off, and any other value, an empty one included, also reads as
off and is reported as mistyped; `os doctor` prints the effective value. With
it off, each flow logs at start that it declares a `schedule` trigger but is
NOT bound, and nothing sweeps: no quote or contract expires on its own, no SLA
breach is flagged, no billing record gets its missing owner, and no stalled-deal, renewal or account-approval reminder
goes out. If you are upgrading a deployment that never set the variable, these
sweeps start after the upgrade and write records and send notifications: set it
to `false` before upgrading to keep them off. The times above are what runs
while the switch is on.

A deployment that runs several servers also needs a cluster driver they share,
or the variable set to `false` on every server but one; otherwise every sweep
and notification runs once per server. Where a host
composes its own kernel, as a hosted environment does, the host's
scheduled-work policy outranks the variable, and a tenant administrator has no
server variable to set: ask your host whether scheduled work is on. `os doctor`
reads the variable alone, so there the startup summary is what says whether
these flows are bound.

> Object names, fields, and relationships are visible directly in **Studio**,
> which opens for the platform administrator, and on each record's detail page,
> which opens for anyone who can see the record — they are intentionally **not** duplicated here.
> This guide documents only what those screens can't tell you.

## Text the automation writes is in the organization's language

Some of these rules write words into a record: the title of each task they open
(a won deal's activation, a qualified lead's follow-up, an escalated case's
follow-up, a stalled deal, a renewal reminder), a case's escalation reason, a
drafted contract's description, and a renewal deal's name and next step. They
are written in the organization's language: its Localization setting when one
is set, otherwise the app's default language. They are never in the language of
the person whose save set the rule off, because everyone in the organization
reads them. A language the app has no translation for gets the English text.
The wording is picked when the record is written: changing the language later
does not rewrite records that already exist. The opportunity name proposed in
the lead conversion wizard is the exception: it follows the language of the
person converting, who can edit it before submitting.

## AI skills

HotCRM ships **skills**, not assistants of its own. The platform provides the
assistant (ObjectStack ADR-0063: the runtime owns exactly two agents and the
surface you are in binds one); an app extends it by authoring skills that
attach by surface affinity. There is nothing to switch on per skill: which
skills exist is decided by the app. What each one does, and the buttons it may
press, is in [Using the Assistant](./crm_ai_skills.md).

---

**Related:** who can see whose records — see [Access](./crm_admin_access.md).
What each rule looks like to the people it affects — see
[Opportunities](./crm_sales_opportunities.md) and
[Cases & SLAs](./crm_service_cases.md).
