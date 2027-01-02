// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { o2cAccountFiguresOverUnreadRows } from './_o2c-figures';
import { EXPENSE_OWN, EXPENSE_REPORT_OWN, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_READ } from './_expense-grants';
import { READS_COMPANY } from './_company-scope';

/**
 * Two positions distribute this set: `service_agent` (the intake pool) and
 * `service_manager` (the escalation pool, the #1779 ruling), each declaring it
 * in its `permissionSets` in `src/sales/sharing/positions.ts`. An edit here
 * changes what BOTH personas may do.
 */
export const ServiceAgentProfile = {
  name: 'service_agent',
  label: 'Service Agent',
  description:
    'Service agents and managers: work their own cases, read the accounts, contacts and leads behind them and write knowledge articles, but see no opportunities.',
  // Which HotCRM apps the holder's launcher offers (#2417). Visibility, not
  // access: a hidden app still opens from its address, and records link
  // across apps. Sets merge most-visible-wins, and every member also holds
  // `crm_user`, which says nothing here, so silence never re-shows an app.
  // Service agents and managers work in the Service app, which carries the
  // customers and their own tasks.
  tabPermissions: { crm_enterprise: 'hidden' as const, crm_marketing: 'hidden' as const, crm_o2c: 'hidden' as const },
  objects: {
    // Their own expenses and travel requests, as every internal set (hotcrm#2556, hotcrm#2578, `_expense-grants.ts`).
    crm_expense: EXPENSE_OWN,
    crm_expense_report: EXPENSE_REPORT_OWN,
    crm_expense_request: EXPENSE_OWN,
    crm_expense_request_line: EXPENSE_REQUEST_LINE_EDIT,
    crm_expense_standard: EXPENSE_STANDARD_READ, // every standard, read (hotcrm#2616)
    // Reference context an agent needs to work ANY ticket — a customer's cases
    // are meaningless without seeing the account/contact behind them, so these
    // read the company's (`_company-scope.ts`), NOT own-only. This was the
    // security-private-no-readscope warning's real signal: allowRead on a
    // private object with no scope had silently locked agents out of every
    // account they didn't personally own.
    // `allowExport` where an export surface exists — canonical note in
    // `src/sales/profiles/index.ts`. `crm_opportunity` carries no export bit: this
    // set has no read on it at all, and the axis never widens read.
    // Create/edit `false` is overridden by the `crm_user` floor for OWN leads (#2231).
    crm_lead:        { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, ...READS_COMPANY, allowExport: true },
    // Create/edit `false` is overridden by the `crm_user` floor for OWN accounts (#2231).
    crm_account:     { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, ...READS_COMPANY, allowExport: true },
    // Order to Cash: NO read on invoices and payments. Since hotcrm#2557 both
    // are `controlled_by_parent` under the ACCOUNT, so a read grant here would
    // open the rows of every account this set reads. Irene ruled 2026-11-17
    // 05:08Z 「保持现在的范围」: sales (own accounts) and finance read the rows;
    // this set reads the account's totals only. The totals then sum a child
    // the set cannot read, which `os lint --strict` reports as
    // `security-rollup-source-unreadable`; the meant pair is acknowledged on
    // the three account figures in `fields` below, so lint reports it as a
    // note quoting the reason (`o2cAccountFiguresOverUnreadRows`).
    // Create `false` is overridden by the `crm_user` floor under OWN accounts (#2231).
    crm_contact:     { allowCreate: false, allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, allowExport: true },
    // Create/read/edit `false` is overridden by the `crm_user` floor for OWN opportunities (#2231).
    crm_opportunity: { allowCreate: false, allowRead: false, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // Cases + tasks: an agent's own queue by default (readScope: 'own').
    // Cross-agent visibility exists for CASES only — the escalation rules widen
    // open critical cases to service_manager / service_director. `crm_task` has
    // no sharing rule at all, so an agent reading every account still
    // sees only their own tasks on it (#549).
    crm_case:        { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const, allowExport: true },
    // `allowTransfer` on `crm_task` ONLY — canonical note in
    // `src/sales/profiles/index.ts`. Narrow and load-bearing: escalating a case fires
    // `case_status_side_effects`, which opens the follow-up task OWNED BY the
    // account owner (`case.hook.ts`). That insert runs on `ctx.api` with the
    // agent's own context, so planting it under another user is a transfer and
    // is denied without this bit — the case update would fail with it. This is
    // "assign work to a colleague", not "reassign the ticket": the agent holds
    // no transfer grant on `crm_case` or any customer record.
    //
    // ⚠️ Escalation DOES now move a case to the `crm_service_manager` pool (#1070),
    // and it does so with no `crm_case` grant here — deliberately. That
    // hand-off runs on the `beforeUpdate` seam, which the #3004 guard cannot
    // see (measured, three readings, in `_case-assignment.ts`'s header and
    // pinned in `test/case-assignment.test.ts`), so the case moves as part of
    // the escalation write the automation is already performing rather than as
    // an agent-initiated transfer. Doing it the other way — a `ctx.api` write
    // from `afterUpdate` — WOULD need `crm_case.allowTransfer` here, which
    // would let an agent reassign any case they can edit. That is a
    // permission-model decision and is not being taken as a side effect of a
    // hook: this line stays `crm_task` only.
    crm_task:        { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const, allowTransfer: true },
    // #592 — `log_call` / `log_meeting` are scoped to `crm_case` too, and an
    // agent who cannot INSERT a `crm_event` gets a button that 403s. Same
    // own-scoped shape as their tasks.
    crm_event:       { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const },
    crm_event_attendee: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    crm_product:     { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    // The knowledge base is this team's own surface: agents draft and revise
    // articles (draft → in_review → published is enforced by the KB flow, not by
    // CRUD), and read every published article regardless of author. Archiving
    // is destructive-by-policy, so deletion stays with admins. Before #488 the
    // object had no grant at all — the "Knowledge" nav item was denied for
    // everyone, including the agents it was built for.
    // Agents rate the articles they use to close cases (#601). Create + edit
    // their OWN row (`modifyAllRecords: false` keeps them off everyone else's
    // vote); no delete — a withdrawn opinion is a changed verdict, not an
    // erased one.
    crm_article_feedback: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_knowledge_article: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    // The record Attachments panel: canonical note on `enable.files` in
    // `src/sales/objects/index.ts` (#2029, #2038). Which attachments it lists,
    // and where an upload or a delete is taken, derives from the parent record.
    sys_attachment: { allowCreate: true,  allowRead: true, allowEdit: false, allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    // The record Discussion panel, comments and activity: canonical note on
    // `enable.feeds` in `src/sales/objects/index.ts` (#2029, #2038). Which
    // threads it reaches, and whose comments a delete takes, derives from the
    // parent record.
    sys_comment:  { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_activity: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
  },
  fields: {
    // The Order to Cash figures on the account (#2416); this set reads no
    // contracts, so the contract's figures are not authored here. It reads
    // the totals and not the invoice and payment rows they sum (hotcrm#2557).
    ...o2cAccountFiguresOverUnreadRows(
      'Service reads the account\'s invoiced, received and open totals, never its invoice or payment rows (hotcrm#2557, ruled 2026-11-17).',
    ),
    'crm_case.is_sla_violated':        { readable: true, editable: false },
    'crm_case.resolution_time_hours':  { readable: true, editable: false },
    // Internal notes are the agent's working memory on a ticket — full access
    // here, read-only for sales_manager, masked for sales_rep (#488).
    'crm_case.internal_notes':         { readable: true, editable: true },
    // Account health is renewal-team data an agent reads for context only.
    'crm_account.health_score':        { readable: true, editable: false },
    // Customer Since is a sales manager's or an administrator's to correct
    // (hotcrm#3281): without this row `crm_user` opens it on the holder's own accounts.
    'crm_account.customer_since': { readable: true, editable: false },
  },
};
