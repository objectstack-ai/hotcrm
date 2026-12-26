// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { INVOICE_REQUEST_LINE_REQUESTER, INVOICE_REQUEST_REQUESTER, INVOICE_REVERSAL_REQUESTER } from './_invoice-request-grants';
import { BILLING_INFO_VERIFIED_LOCKED } from './_billing-info-grants';
import { O2C_FIGURE_FIELDS } from './_o2c-figures';
import { PSA_READ_OWN_OBJECTS } from './_psa-grants';
import { EXPENSE_OWN, EXPENSE_REPORT_OWN, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_READ } from './_expense-grants';
import { CONTRACT_CHANGE_REQUESTER } from './_contract-change-grants';

export const SalesRepProfile = {
  name: 'sales_rep',
  label: 'Sales Representative',
  description:
    'Sales reps: work their own book of leads, accounts, opportunities, quotes and activities and read the catalogues, but delete no customer record.',
  // Which HotCRM apps the holder's launcher offers (#2417). Visibility, not
  // access: a hidden app still opens from its address, and records link
  // across apps. Sets merge most-visible-wins, and every member also holds
  // `crm_user`, which says nothing here, so silence never re-shows an app.
  // A rep works in the Sales app alone: the collection plan they write sits
  // there, and the Order to Cash app is finance's (#2465).
  tabPermissions: { crm_service: 'hidden' as const, crm_marketing: 'hidden' as const, crm_o2c: 'hidden' as const, crm_psa: 'hidden' as const },
  // A rep's book of business is private by design (own records + whatever a
  // sharing rule or team grant extends). The objects below carry an explicit
  // `readScope: 'own'` so the intent is authored, not inferred — this both
  // silences the `security-private-no-readscope` liveness warning and pins the
  // behavior: without it, a private-OWD object with allowRead but no scope is
  // an under-specified grant the engine reads as "own only" anyway.
  //
  // What widens that scope today is narrower than it sounds: the territory /
  // account-team rules are authored on `crm_account` ONLY, and a sharing rule
  // widens the object it names — not the records hanging off it. So a rep who
  // receives an account through a territory rule reads that account, while the
  // tasks on it stay own-only and opportunities widen only through the
  // >= $100k leadership rules. Quotes and contracts are the exception since
  // #549 (ruling 2026-08-31): both are `controlled_by_parent` under the
  // account, so they arrive with it — the same derivation as contacts.
  //
  // The `controlled_by_parent` grants below read as narrow, and as of
  // 17.0.0-rc.4 they ARE. MEASURED and pinned by
  // `test/parent-derived-reach.test.ts`: the ADR-0055 derivation resolves master
  // accessibility through the same paths a direct read of the master takes —
  // owner scope AND `sys_record_share` grants, not the master's row-level
  // security policies alone. A rep holding ONE account through a territory rule
  // reads that account's contacts and no others, and reads line items only under
  // the quotes they can reach. Writes derive the same way: a child of a master
  // the rep cannot edit is refused. So each grant below is bounded by the
  // parent's sharing, which is what it looks like.
  //
  // Until 17.0.0-rc.3 the same grants were org-wide reads and this note said so
  // (#694): the derivation consulted master RLS policies only, and HotCRM
  // authors none, so the master set was every record.
  // objectstack-ai/objectstack#5386 fixed that upstream and it shipped in rc.4.
  objects: {
    // Their own expenses and travel requests, as every internal set (hotcrm#2556, hotcrm#2578, `_expense-grants.ts`).
    crm_expense: EXPENSE_OWN,
    crm_expense_report: EXPENSE_REPORT_OWN,
    crm_expense_request: EXPENSE_OWN,
    crm_expense_request_line: EXPENSE_REQUEST_LINE_EDIT,
    crm_expense_standard: EXPENSE_STANDARD_READ, // every standard, read (hotcrm#2616)
    // `allowExport` where an export surface exists — canonical note in
    // `src/sales/profiles/index.ts`. Safe alongside `readScope: 'own'`: export is
    // read-derived, so a rep's CSV carries their own book, not the org's.
    crm_lead:        { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const, allowExport: true },
    crm_account:     { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const, allowExport: true },
    // NO readScope: `crm_contact` is `controlled_by_parent` (master-detail to
    // crm_account), so a `readScope` here is inert — the sharing service only
    // applies owner scope to `private` objects — and it read as a promise the
    // engine never kept: it said "own contacts only" while access derived from
    // the parent (#488). That derivation now delivers exactly "the accounts the
    // rep can read": measured on 17.0.0-rc.4, a rep holding one territory
    // account reads THAT account's contacts and no others (see the note at the
    // top of this file, #694).
    crm_contact:     { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, allowExport: true },
    crm_opportunity: { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const, allowExport: true },
    // NO readScope on quote/contract either: both are `controlled_by_parent`
    // under `crm_account` (#549), so a scope here would be inert. A rep reads
    // the quotes and contracts of every account they can reach, and edits the
    // quotes of accounts they can edit. `test/parent-derived-reach.test.ts`
    // measures both levels.
    crm_quote:       { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // Contracts (hotcrm#3087): a rep drafts a framework agreement or another
    // contract under an account they can edit, edits it while it is a Draft,
    // submits it, and terminates it. The grant is the object half; the
    // contract's hooks (`../objects/contract.hook.ts`) narrow it by status:
    // `contract_approval_status` holds every write of a person who keeps no
    // sales-manager or administrator position to Draft and Pending Signature
    // (Terminate aside), and `contract_delete_guard` lets them delete a Draft
    // that was never submitted for approval, and nothing else. The write and
    // the delete still derive from the account (`controlled_by_parent`), so
    // the account a rep cannot edit holds no contract they can write.
    crm_contract:    { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    // Change orders on the contracts the rep reads (hotcrm#2809).
    crm_contract_change: CONTRACT_CHANGE_REQUESTER,
    // Orders (REQ-0010, #2555): what the rep holds on the quote, the order
    // being the quote's next paper. `controlled_by_parent` under the account,
    // so no readScope.
    crm_sales_order: { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_product:     { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    // Price books (#2313): a rep quotes from them and edits none. Entries are
    // `controlled_by_parent`, so they read as far as the books do: every book
    // is `public_read`.
    crm_price_book:  { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    crm_price_book_entry: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_campaign:    { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    crm_case:        { allowCreate: false, allowRead: true,  allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const, allowExport: true },
    crm_task:        { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const },

    // ─── Activity (#592) ──────────────────────────────────────────────
    // `crm_event` is `private` like `crm_task` — a personal activity record —
    // so an explicit record scope is required alongside allowRead (an omitted
    // scope silently means "own only" and reads as an unmade decision).
    // `crm_event_attendee` is `controlled_by_parent`, so authoring a readScope
    // here would be inert metadata the engine never applies. Its rows narrow to
    // the events the rep can read — which, `crm_event` being private and
    // own-scoped, is their own calendar (see the note at the top of this file,
    // #694).
    crm_event:       { allowCreate: true,  allowRead: true,  allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const },
    crm_event_attendee: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    // Reference catalog (public_read OWD): reps read knowledge articles, which
    // are authored by service.
    // Reads the KB and may rate it; cannot author articles (#601).
    crm_article_feedback: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    crm_knowledge_article: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true,  modifyAllRecords: false },
    // Forecast snapshots are written by the nightly `forecast.hook` job and the
    // `revenue_forecasting` skill, never by hand — read-only, and only the rep's
    // own snapshots (private OWD + explicit own scope, as above).
    crm_forecast:          { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false, readScope: 'own' as const },
    // Product lines on deals and quotes. Both objects are
    // `controlled_by_parent`, so there is no readScope to author — one would be
    // inert metadata. That derivation scopes a rep to the lines under the deals
    // and quotes they can reach: measured on 17.0.0-rc.4, a rep reads the lines
    // of the one quote they own and none of the others (see the note at the top
    // of this file, #694). Without these grants the opportunity "Products"
    // related list and the whole CPQ path were denied for every non-admin user
    // (#488).
    crm_opportunity_line_item: { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    crm_quote_line_item:       { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    crm_sales_order_line:      { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false },
    // Which campaign sourced a lead — read-only context, derived from the
    // campaign (controlled_by_parent). Enrollment belongs to marketing_user.
    crm_campaign_member:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // Order to Cash (#2315, plan *Permissions and sharing*). All three are
    // `controlled_by_parent` under the contract, so no readScope: a rep reaches
    // the plan, invoices and payments of the contracts they can read. The rep
    // keeps the collection plan without edit on the contract (#549): the three
    // objects declare `writeRequiresMasterRead` (objectstack#33250, #2462), so
    // read on the contract is the contract-side question for the write;
    // invoices and payments are finance's figures, read only here, so a figure
    // a rep sees is never one a rep typed.
    crm_billing_milestone:     { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    crm_invoice:               { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice.
    crm_invoice_line:          { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_payment:               { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The account's billing info (hotcrm#3052, `_billing-info-grants.ts`). The rep keeps the
    // details of the accounts they edit; no delete, as on every customer record.
    crm_billing_info:          { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    // The invoice request and its lines (hotcrm#3054, `_invoice-request-grants.ts`).
    crm_invoice_request:       INVOICE_REQUEST_REQUESTER,
    crm_invoice_request_line:  INVOICE_REQUEST_LINE_REQUESTER,
    // Red reversal requests on their accounts' invoices (hotcrm#3059).
    crm_invoice_reversal:      INVOICE_REVERSAL_REQUESTER,
    // Project Delivery (#2316 phase 1a): read on the projects shared to the
    // rep, and the rows their cost figures sum (`_psa-grants.ts`).
    ...PSA_READ_OWN_OBJECTS,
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
    // The Order to Cash figures on the contract and the account (#2416).
    ...O2C_FIGURE_FIELDS,
    'crm_account.annual_revenue':     { readable: true, editable: false },
    'crm_account.description':        { readable: true, editable: true },
    'crm_opportunity.amount':         { readable: true, editable: true },
    'crm_opportunity.probability':    { readable: true, editable: true },
    // Health score drives the renewal book and the at-risk views: reps see it,
    // the renewal/CS process sets it. Readable (the `at_risk_accounts` view
    // filters and sorts on it, and a masked field cannot be filtered) but never
    // rep-editable — it was previously unauthored on every set (#488).
    'crm_account.health_score':       { readable: true, editable: false },
    // Quote internal notes stay rep-editable: `quote.hook` deliberately keeps
    // them writable after a quote is sent, when nothing else is.
    'crm_quote.internal_notes':       { readable: true, editable: true },
    // Case internal notes are the service team's private working notes. A rep
    // reads the case (own scope) for account context; the agent-only commentary
    // inside it is masked — no view filters or sorts on this field, so masking
    // costs nothing but the value itself.
    'crm_case.internal_notes':        { readable: false, editable: false },
  },
};
