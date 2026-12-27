// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { BILLING_INFO_VERIFIED_LOCKED } from './_billing-info-grants';
import { O2C_ACCOUNT_FIGURE_FIELDS } from './_o2c-figures';
import { PSA_BILLED_ON_FIELDS, PSA_BILLING_FIELDS, PSA_COST_FIELDS } from './_psa-grants';

/**
 * System Administrator Profile
 *
 * The admin set must cover EVERY business object this app ships. Permission
 * sets are explicit-allow only (see `guest-portal.profile.ts`), so an object
 * missing from this map is permission-denied for admins too: the object-level
 * CRUD gate rejects the call before OWD, sharing or `view_all_data` is ever
 * consulted. `test/authorization-coverage.test.ts` pins that coverage so a new
 * object cannot ship without landing here.
 *
 * FIELD ROWS. Until protocol 19 Modify All voted read and edit on every field
 * another set names, so the admin read through any set's hiding row. Since 19
 * it casts no field vote, and ⛔ no `viewAllFields` stands in for it here
 * (hotcrm#2820, ruling 1 A): the admin carries a row for each field another
 * set hides — the account's Order to Cash totals (`crm_user`), the project's
 * cost (`project_member`) and the case's internal notes (`sales_rep`) — and
 * the row edits wherever the admin edited the field on 18.6.
 */
export const SystemAdminProfile = {
  name: 'system_admin',
  label: 'System Administrator',
  description:
    'Full control of every business record, and export of the lead, account, contact, opportunity and case lists. Does not open Setup: make the person an Admin of the organization as well.',
  objects: {
    // `allowTransfer` on every object — canonical note in `src/sales/profiles/index.ts`.
    // The admin is the persona that reassigns ownership when someone leaves.
    // `allowExport` on the five objects with an export surface — see the
    // canonical note in `src/sales/profiles/index.ts`. It is authored even here:
    // 17.0 gates export on the explicit bit, and `modifyAllRecords` does not
    // stand in for it, so without these an admin cannot export either.
    crm_lead:        { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true, allowExport: true },
    crm_account:     { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true, allowExport: true },
    crm_contact:     { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true, allowExport: true },
    crm_opportunity: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true, allowExport: true },
    crm_quote:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_sales_order: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_contract:    { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // Full, as on every object here; the change order's API offers no delete.
    crm_contract_change: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_product:     { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_price_book:  { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_campaign:    { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_case:        { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true, allowExport: true },
    crm_task:        { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_event:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_event_attendee: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // The objects below shipped with navigation, views, hooks and seed data
    // but no grant in ANY permission set (#488): "Knowledge" and "Forecasts"
    // were permission-denied nav items for every user, admins included.
    crm_forecast:              { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_article_feedback:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_knowledge_article:     { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // Detail rows. Their RECORD-level access derives from the master
    // (ADR-0055 `controlled_by_parent`), but object-level CRUD is a separate
    // gate that is never derived — it has to be granted explicitly here.
    crm_opportunity_line_item: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_quote_line_item:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_sales_order_line:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_campaign_member:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_price_book_entry:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // Order to Cash (#2315): the collection plan, invoices and payments, all
    // `controlled_by_parent` under the contract.
    crm_billing_milestone:     { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_invoice:               { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice.
    crm_invoice_line:          { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_payment:               { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // The account's billing info (hotcrm#3052, `_billing-info-grants.ts`).
    crm_billing_info:          { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // The invoice request and its lines (hotcrm#3054).
    crm_invoice_request:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_invoice_request_line:  { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_invoice_reversal:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    // Project Delivery (#2316 phase 1a).
    crm_project:               { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_project_member:        { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_project_task:          { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_project_budget:        { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_project_budget_line:   { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_rate_card:             { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_timesheet:             { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_time_entry:            { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_expense:               { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_expense_report:        { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_expense_request:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_expense_request_line:  { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
    crm_expense_standard:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: true, modifyAllRecords: true, allowTransfer: true },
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
    ...BILLING_INFO_VERIFIED_LOCKED,
    ...O2C_ACCOUNT_FIGURE_FIELDS,
    ...PSA_COST_FIELDS,
    // The project's billing block, under the same two-role rule (hotcrm#2622).
    ...PSA_BILLING_FIELDS,
    // Billed On on the time entry and the expense, the same rule (hotcrm#2941).
    ...PSA_BILLED_ON_FIELDS,
    'crm_case.internal_notes': { readable: true, editable: true },
  },
  systemPermissions: [
    'view_setup', 'manage_users', 'customize_application',
    'view_all_data', 'modify_all_data', 'manage_profiles',
    'manage_roles', 'manage_sharing',
  ],
};
