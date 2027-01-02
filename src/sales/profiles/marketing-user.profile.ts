// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { o2cAccountFiguresOverUnreadRows } from './_o2c-figures';
import { privateOpportunityPolicy } from './_private-opportunity';
import { EXPENSE_OWN, EXPENSE_REPORT_OWN, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_READ } from './_expense-grants';
import { PRE_DISCOUNT_AMOUNT_FIELDS } from './_pre-discount-amount';
import { READS_COMPANY } from './_company-scope';

export const MarketingUserProfile = {
  name: 'marketing_user',
  label: 'Marketing User',
  description:
    'Marketing staff: run campaigns and their members and read every lead, contact, account and opportunity for targeting, but see no cases and delete no CRM record.',
  // Which HotCRM apps the holder's launcher offers (#2417). Visibility, not
  // access: a hidden app still opens from its address, and records link
  // across apps. Sets merge most-visible-wins, and every member also holds
  // `crm_user`, which says nothing here, so silence never re-shows an app.
  // Marketing keeps Sales beside Marketing: the leads and deals it targets.
  tabPermissions: { crm_service: 'hidden' as const, crm_o2c: 'hidden' as const },
  objects: {
    // Their own expenses and travel requests, as every internal set (hotcrm#2556, hotcrm#2578, `_expense-grants.ts`).
    crm_expense: EXPENSE_OWN,
    crm_expense_report: EXPENSE_REPORT_OWN,
    crm_expense_request: EXPENSE_OWN,
    crm_expense_request_line: EXPENSE_REQUEST_LINE_EDIT,
    crm_expense_standard: EXPENSE_STANDARD_READ, // every standard, read (hotcrm#2616)
    // `allowExport` where an export surface exists — canonical note in
    // `src/sales/profiles/index.ts`. Lead and contact list exports are marketing's
    // core targeting workflow; account/opportunity back the campaign-ROI
    // reports. No `crm_case` grant here, so no export bit for it either.
    crm_lead:        { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, ...READS_COMPANY, allowExport: true },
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
    crm_contact:     { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, allowExport: true },
    // `allowTransfer` (#2697): marketing reassigns its campaigns (Change
    // Owner), on the campaigns this set may edit.
    crm_campaign:    { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, ...READS_COMPANY, allowTransfer: true },
    // Marketing attributes campaign → pipeline ROI, which needs every
    // opportunity of the company, not just self-owned (`_company-scope.ts`).
    // The row once had no reach beyond the holder's own — an oversight that hid
    // all pipeline from marketing (and tripped security-private-no-readscope).
    // Create/edit `false` is overridden by the `crm_user` floor for OWN opportunities (#2231).
    crm_opportunity: { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, ...READS_COMPANY, allowExport: true },
    // Campaign membership is THIS profile's core write surface: the
    // "Add to Campaign" action (`src/sales/actions/lead.actions.ts`) inserts
    // `crm_campaign_member` rows, and before #488 no permission set granted the
    // object — the action failed for the only persona meant to run it. Rows
    // derive from the campaign (controlled_by_parent), so there is no record
    // scope to author — and as of 17.0.0-rc.4 that derivation does follow the
    // campaign grant: MEASURED and pinned by
    // `test/parent-derived-reach.test.ts`, master accessibility resolves through
    // the same paths a direct read of the campaign takes, ownership and
    // `sys_record_share` grants included. For THIS profile the delta is small —
    // `crm_campaign` is `public_read` and this set holds org-wide campaign read,
    // so the rows are the same either way — but the grant is now scope that
    // follows the campaigns above, not org-wide read in fact as it was through
    // 17.0.0-rc.3 (objectstack-ai/objectstack#5386, #694).
    // Deleting membership history stays a manager/admin privilege, matching
    // every other object here.
    crm_campaign_member: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // Read-only reference: knowledge articles for campaign copy
    // (public_read catalog).
    // Reads the KB and may rate it; cannot author articles (#601).
    crm_article_feedback: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_knowledge_article: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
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
      'Marketing reads the account\'s invoiced, received and open totals, never its invoice or payment rows (hotcrm#2557, ruled 2026-11-17).',
    ),
    // Marketing reads pipeline for campaign ROI but never prices a deal, and
    // account health is the renewal team's call — read, never write (#488).
    'crm_opportunity.amount':   { readable: true, editable: false },
    'crm_account.health_score': { readable: true, editable: false },
    // Customer Since is a sales manager's or an administrator's to correct
    // (hotcrm#3281): without this row `crm_user` opens it on the holder's own accounts.
    'crm_account.customer_since': { readable: true, editable: false },
    // A deal's line total, which this set reads as Amount already (hotcrm#2952).
    ...PRE_DISCOUNT_AMOUNT_FIELDS,
  },
  // The same private-deal row filter the sales_manager set carries: this
  // profile also reads other people's opportunities, so it is one of the readers
  // `crm_opportunity.is_private` has to hold back. See sales-manager.profile.ts
  // for the full rationale.
  rowLevelSecurity: [
    privateOpportunityPolicy('opportunity_private_owner_only_marketing'),
    // The platform's `member_default` set carries a wildcard owner-only-writes
    // policy (`created_by == current_user.id` on update), and RLS policies are
    // OR-combined — so without a policy of its own, this set's allowEdit on
    // campaigns only reaches campaigns the user personally created. That also
    // silently broke "Add to Campaign": enrolling a member is a write DERIVED
    // from the campaign (controlled_by_parent), so it requires campaign edit at
    // the row level. This is the one direction in which the ADR-0055 derivation
    // really does narrow: a master RLS policy is exactly what it folds in, while
    // ownership and `sys_record_share` grants are not (which is why the READ
    // side of these member rows is org-wide — see the `crm_campaign_member`
    // grant above and objectstack-ai/objectstack#5386, #694). This policy widens
    // campaign updates to every holder of the set — exactly what the object
    // grant above already declares. `id != null`
    // is the pushdown-safe "all rows" predicate (verified: compiles to
    // `{id: {$null: false}}`).
    {
      name: 'marketing_campaign_updates',
      // Marketing users edit any campaign (and thereby enrol members into it),
      // not only campaigns they created.
      object: 'crm_campaign',
      operation: 'update' as const,
      using: 'id != null',
    },
    // Same widening for the member rows themselves: response tracking means
    // updating rows somebody else created — another marketer, since Enroll
    // Members and Add to Campaign insert as the person who runs them (#2167),
    // or the seed — which the default owner-only-writes policy would otherwise
    // deny.
    {
      name: 'marketing_campaign_member_updates',
      // Marketing users update member response state on rows they did not
      // personally create.
      object: 'crm_campaign_member',
      operation: 'update' as const,
      using: 'id != null',
    },
  ],
};
