// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
import { sellerCompanyField, sellerIsCompany } from '../../sales/objects/_seller-company';
import { INVOICE_KIND_OPTIONS, INVOICE_MEDIUM_OPTIONS, INVOICE_TYPE_OPTIONS } from './_invoice-kinds';

/**
 * Invoice — the record of an invoice finance issued (REQ-0007, plan *The data
 * model*). A window, never a book: the invoice is issued and corrected where
 * finance keeps its books (the ERP, the accounting package, the tax
 * authority's system); this row is how sales sees it. Finance enters it or
 * imports it on `erp_ref` (`../mappings/invoice_import.mapping.ts`).
 *
 * It belongs to the account (REQ-0010, hotcrm#2557). The order and the
 * contract are optional sources (the order since hotcrm#2560): an invoice for
 * one order names it, and one for several orders, or with no source at all,
 * names only the account.
 *
 * Invoices and payments run in parallel (the 2026-11-26 ruling, hotcrm#2806):
 * an invoice hangs on its order or contract, on no payment and on no plan
 * step, and is never set against a payment. The order's, the contract's and
 * the account's Invoiced sum it; their Received sums payments on their own.
 * Paid, Open, Overpaid and the plan step are hidden, not deleted: the columns
 * and what earlier rows hold stay for a later ERP sync, and `invoice_figures`
 * still keeps Open and Overpaid in step with Paid on those rows.
 *
 * An invoice cancelled or fully credited at the source is set `cancelled` and
 * leaves every figure: Invoiced counts `issued` rows, and those Red Reversal
 * In Progress (below).
 *
 * Red reversal (hotcrm#3059, part of #3050; SAT announcement 2024 No. 11):
 * an issued invoice is reversed whole. Request Red Reversal (sales or
 * finance) makes a `crm_invoice_reversal`, decided by the invoice request's
 * two-level approval (hotcrm#3144); while it is in approval or approved the invoice is
 * **Red Reversal In Progress** and still counts as invoiced (maintainer,
 * 2026-12-23). Rejected or withdrawn, it is Issued again. Approved, finance
 * starts the reversal in the tax platform, records the red confirmation form
 * here as it goes, and once the red invoice is issued registers it with
 * Register Red Reversal: the invoice is **Red Reversed**, counts nowhere, and
 * its order's and contract's Uninvoiced is restored for a new request. There
 * is no negative invoice and no partial reversal. Who moves the status is
 * `invoice_red_reversal_guard` (`invoice.hook.ts`).
 *
 * Its number is issued once per account (hotcrm#2830): a second `issued`
 * invoice with the same Invoice Number on the same account is refused by
 * `invoice_number_unique` (`invoice.hook.ts`), and a cancelled invoice's
 * number may be issued again. A hook, not an index: the spec retired the
 * partial index at protocol 17, so no index can say "issued rows only".
 *
 * Its type and medium (hotcrm#3052, part of #3050): a VAT special or ordinary
 * invoice, a fully digital e-invoice or paper, shown together as the official
 * combined name (Invoice Name, derived by `invoice_kind` in `invoice.hook.ts`).
 * Both are required on a new invoice and optional on one stored before them;
 * an invoice with no medium counts as paper (maintainer, 2026-12-23). An
 * e-invoice is never voided, only red-reversed (announcement 2024 No. 11); a
 * paper invoice is voided only in its issue month, with a reason, a void date
 * and all copies recovered (国税发〔2006〕156号). See the validations below.
 *
 * Voiding it (hotcrm#3141, maintainer 2026-12-25): finance's Void button
 * (`void_invoice`), no approval; the void date never before the issue date
 * nor after today; the void registered in the issue month, or by the Finance
 * Controller in the month after with a late registration reason and the tax
 * confirmation; a voided invoice set back only by an administrator
 * (`invoice_void_guard`, `invoice.hook.ts`). Nobody in finance deletes an
 * invoice (the `ar_accountant` permission set).
 */
export const Invoice = ObjectSchema.create({
  name: 'crm_invoice',
  label: 'Invoice',
  pluralLabel: 'Invoices',
  icon: 'receipt',
  color: 'green',
  description: 'An invoice finance issued to an account, against its order or contract',

  // Whoever reads the account reads its invoices (ADR-0055; through the
  // contract before hotcrm#2557, which derives from the account, so the
  // readers are the same). Who may write one is the permission sets' to say:
  // finance (`ar_accountant`) holds Modify All here, reps read only. Read on
  // the account is the master-side question for a write (objectstack#33250,
  // #2462), so finance, who reads every account and edits none, enters
  // invoices.
  sharingModel: 'controlled_by_parent',
  // The company that invoices is the request's, the order's or the contract's
  // (hotcrm#3067), whoever types the invoice in: a head office enters it for
  // the company that sold. Never the customer's.
  owningCompany: { inheritFrom: ['crm_invoice_request', 'crm_sales_order', 'crm_contract'] },
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  // Change Owner is off (hotcrm#3069): the owner is that of the order, the contract or the customer,
  // given and kept by `_owner-from-source.ts` and
  // `../flows/owner-follows-source.flow.ts`. Change the owner there.
  userActions: { transfer: false },
  nameField: 'invoice_number',
  // One header button per status (hotcrm#3059): Request Red Reversal on an
  // Issued invoice, Register Red Reversal (finance) once it is In Progress.
  // Void (finance, hotcrm#3141) is offered on an Issued paper invoice too, so
  // it sits under More rather than as a second button on the same status
  // (`test/record-primary-action.test.ts`: one button at a time).
  actionLayout: { record: { pinned: ['request_red_reversal', 'register_red_reversal'], more: ['void_invoice'] } },
  // The amount sits in the strip: with Paid, Open and Overpaid hidden
  // (hotcrm#2806) an Amounts section would hold nothing else.
  highlightFields: ['amount', 'amount_excl_tax', 'tax_amount', 'invoice_kind', 'issue_date', 'due_date', 'status'],

  fieldGroups: [
    { key: 'basic',   label: 'Invoice',        icon: 'receipt' },
    // The amount and tax at each rate (hotcrm#3057), entered inline on the
    // invoice's form and drawn on its record page, as a request's lines are.
    { key: 'lines',   label: 'Lines',          icon: 'list', relatedList: 'crm_invoice_line', amountField: 'amount' },
    // Shown only on a cancelled invoice (the three fields' `visibleWhen`).
    { key: 'void',    label: 'Void',           icon: 'ban' },
    // Shown only once a red reversal is under way (hotcrm#3059).
    { key: 'red_reversal', label: 'Red Reversal', icon: 'undo-2' },
    { key: 'source',  label: 'Source',         icon: 'refresh-ccw', collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'crm_invoice_line', columns: ['tax_rate', 'amount_excl_tax', 'tax', 'amount'] },
    { list: 'crm_invoice_reversal', columns: ['reversal_number', 'reason', 'status', 'requested_by', 'submitted_at'] },
    '*',
  ],

  fields: {
    // The owner of its order, else of its contract, else of the customer
    // (`_owner-from-source.ts`, hotcrm#3069). `readonly`: nobody writes it by
    // an edit. Shown on no page (hotcrm#3145), as on the invoice request.
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: true,
      hidden: true,
    }),

    // Issued once per account (`invoice_number_unique`, hotcrm#2830).
    invoice_number: Field.text({
      label: 'Invoice Number',
      group: 'basic',
      required: true,
      maxLength: 64,
      description: 'The number on the invoice, as finance issued it.',
    }),

    // The master (hotcrm#2557). An account with invoices cannot be deleted:
    // these are finance's figures, not the account's to take with it.
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'restrict',
    }),

    // An optional source (hotcrm#2560): the order this invoice bills. Picking
    // it fills the account, and the order's contract while the invoice has
    // none, on the form; on every write `_row-stamp.ts` takes the account
    // from it (refusing a different one) and the order's contract (refusing a
    // different one), and fills it from the plan step when the invoice names
    // none. An order with invoices cannot be deleted (`restrict`, as a
    // contract with invoices cannot). Nullable and new: an upgrade only adds
    // the column.
    crm_sales_order: Field.lookup('crm_sales_order', {
      label: 'Order',
      group: 'basic',
      // Scoped to the step's account (hotcrm#2753): the picker lists that
      // account's orders, and the order page's Add lists only that account's
      // invoices not yet on an order. The order page's New seeds the account
      // with the order (objectstack#37283, carried since 19.0.0-next.3), so
      // the prefilled order is kept; without that seed a `dependsOn` hid it
      // (hotcrm#2560). Picking the order still fills the account, and another
      // account's order is still refused on save (`_row-stamp.ts`).
      dependsOn: ['crm_account'],
      deleteBehavior: 'restrict',
      lookupAutofill: [
        { target: 'crm_account', source: 'crm_account', overwrite: true },
        { target: 'crm_contract', source: 'crm_contract' },
      ],
    }),

    // The invoice request this invoice was registered against (hotcrm#3057).
    // Register Invoice on the request fills it, with the request's account,
    // order and contract (`invoice_request_register`, `invoice.hook.ts`,
    // stamps the three from it on every save that names it). Only a request
    // To Invoice or Partly Invoiced takes a new invoice, and one invoice at
    // most the request's Not Yet Registered amount; an issued invoice counts
    // in the request's Registered. A request with invoices cannot be deleted.
    crm_invoice_request: Field.lookup('crm_invoice_request', {
      label: 'Invoice Request',
      group: 'basic',
      deleteBehavior: 'restrict',
    }),

    // An optional source. Picking it fills the account on the form; on every
    // write `_row-stamp.ts` takes the account from it and refuses a different
    // one. A contract with invoices still cannot be deleted (`restrict`, as
    // when it was the master): its page sums them, and finance's rows keep
    // the source they were entered with.
    crm_contract: Field.lookup('crm_contract', {
      label: 'Contract',
      group: 'basic',
      // The picker lists the invoice's account's contracts (hotcrm#3142), as
      // the order's does.
      dependsOn: ['crm_account'],
      // The order's contract moves it (`sales_order_contract_fill`, hotcrm#2724
      // ruling B): the history says from which contract to which.
      trackHistory: true,
      // Declared, not left implicit: through 6.5.0 this column was the
      // required master and NOT NULL, and an upgrade relaxes it only where the
      // package says it is nullable (a managed upgrade's
      // `relaxInstallDeclaredNotNull`; hotcrm#2557, ruling A on #2583).
      storage: { notNull: false },
      deleteBehavior: 'restrict',
      lookupAutofill: [{ target: 'crm_account', source: 'crm_account', overwrite: true }],
    }),

    // The company whose tax number issued the invoice (hotcrm#3066): the seller
    // of the invoice request, the order or the contract it comes from, which
    // finance may correct. Shown in a group of companies only
    // (`_seller-company.ts`).
    seller_company: sellerCompanyField('basic'),

    // An optional source. When the invoice names no contract, the step's
    // contract is filled in (`_row-stamp.ts`), so the contract's figures and
    // the step's count the same invoices. Deleting the step leaves the
    // invoice (`set_null`, the lookup default). A step of another account is
    // refused on save (`invoice_plan_step_guard` in `invoice.hook.ts`).
    //
    // Hidden, not deleted (the 2026-11-26 ruling, hotcrm#2806): an invoice
    // hangs on no plan step any more. The column and what earlier rows hold
    // stay, for a later ERP sync; a row that still names a step through the
    // API is held to the step's account (`invoice_plan_step_guard`).
    crm_billing_milestone: Field.lookup('crm_billing_milestone', {
      label: 'Payment Plan',
      group: 'basic',
      hidden: true,
      // No `dependsOn`, as the order and the contract lookups have none
      // (hotcrm#2755): measured in the browser, it hid the step the milestone
      // page's New prefills ("Select Account first") and cleared it when the
      // account was picked, so the invoice was saved with no step and the
      // step's Invoiced never moved. The picker therefore lists every
      // account's steps; the pick fills the account, and the order and the
      // contract while the invoice has none, as the server stamps them on save
      // (`_row-stamp.ts`). Those two do not overwrite: an overwriting autofill
      // empties its target when the step carries none (a step has an order or
      // a contract, not always both), and the server keeps what the invoice
      // already names.
      lookupAutofill: [
        { target: 'crm_account', source: 'crm_account', overwrite: true },
        { target: 'crm_sales_order', source: 'crm_sales_order' },
        { target: 'crm_contract', source: 'crm_contract' },
      ],
      // No Invoices list on the payment plan's page either: a New there
      // would write the hidden link (hotcrm#2806).
      relatedList: false,
    }),

    // Required on a new invoice, optional on one stored before it (hotcrm#3052,
    // maintainer 2026-12-23): `previous == null` decides an insert, so an edit
    // of an older invoice never asks for it. A transition gate (AGENTS.md
    // rule 7), not `required`, which would demand it of every older row.
    invoice_type: Field.select({
      label: 'Invoice Type',
      group: 'basic',
      options: INVOICE_TYPE_OPTIONS,
      requiredWhen: P`previous == null`,
      trackHistory: true,
    }),

    // As the type. Empty on an older invoice, which counts as paper: it may be
    // voided under the paper rules below.
    invoice_medium: Field.select({
      label: 'Invoice Medium',
      group: 'basic',
      options: INVOICE_MEDIUM_OPTIONS,
      requiredWhen: P`previous == null`,
      trackHistory: true,
      description: 'A fully digital e-invoice cannot be voided, only red-reversed. An invoice with no medium counts as paper.',
    }),

    // The official combined name of the type and the medium, e.g.
    // 「电子发票（增值税专用发票）」, written by `invoice_kind` on every save
    // that sets either; empty while the type is. A select, so each locale
    // reads it in its own language.
    invoice_kind: Field.select({
      label: 'Invoice Name',
      group: 'basic',
      options: INVOICE_KIND_OPTIONS,
      readonly: true,
    }),

    issue_date: Field.date({
      label: 'Issue Date',
      group: 'basic',
      required: true,
    }),

    // Filled on entry when left empty (`invoice_figures` in `invoice.hook.ts`):
    // the contract's Payment Terms, else the order's (hotcrm#2560); finance
    // may set it outright. With neither, there are no terms to read and the
    // due date is typed.
    due_date: Field.date({
      label: 'Due Date',
      group: 'basic',
      description: 'Left empty, it is the issue date plus the payment terms of the contract, or else of the order. With neither, type it.',
    }),

    status: Field.select({
      label: 'Status',
      group: 'basic',
      options: [
        { label: 'Issued', value: 'issued', color: '#2563EB', default: true },
        // Refused on an e-invoice on save (`invoice_e_invoice_not_voided`
        // below): an e-invoice is only red-reversed (hotcrm#3052). No form
        // offers a Status picker (`uiReadonly` below, hotcrm#3223); the
        // `visibleWhen` only keeps the option off an e-invoice wherever the
        // options are listed. An invoice with no medium counts as
        // paper and keeps it.
        {
          label: 'Cancelled',
          value: 'cancelled',
          color: '#666666',
          visibleWhen: P`!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium != "e_invoice"`,
        },
        // Red reversal's two (hotcrm#3059): set by the red reversal request
        // and by Register Red Reversal, never picked (`invoice_red_reversal_guard`),
        // so offered only on the invoice that already holds one.
        {
          label: 'Red Reversal In Progress',
          value: 'red_reversal_in_progress',
          color: '#D97706',
          visibleWhen: P`has(record.status) && record.status == "red_reversal_in_progress"`,
        },
        {
          label: 'Red Reversed',
          value: 'red_reversed',
          color: '#DC2626',
          visibleWhen: P`has(record.status) && record.status == "red_reversed"`,
        },
      ],
      required: true,
      trackHistory: true,
      // Nobody types the status (hotcrm#3223): Void and Request Red Reversal
      // move it, with their reason, and an import may bring an invoice in as
      // it stands. A console lock only: REST, import and the actions still
      // write it, judged by `invoice_void_guard` and
      // `invoice_red_reversal_guard` (`./invoice.hook.ts`). A console create
      // leaves Status out of its payload, so the server fills it:
      // `defaultValue` is the spec's ask for a required `uiReadonly` field,
      // as on the invoice request (hotcrm#3142).
      defaultValue: 'issued',
      uiReadonly: true,
    }),

    amount: Field.currency({
      label: 'Total (Tax Incl.)',
      group: 'basic',
      required: true,
      min: 0,
      description: 'As issued, tax included.',
    }),

    // The lines' sums (hotcrm#3057). An invoice with lines carries their sum
    // as its Amount (`invoice_request_register`, `invoice.hook.ts`); one with
    // none keeps the Amount typed or imported, and no Tax.
    tax_amount: Field.summary({
      label: 'Total Tax',
      group: 'basic',
      scale: 2,
      readonly: true,
      description: 'The tax on the invoice\'s lines, summed.',
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_invoice_line',
        field: 'tax',
        function: 'sum',
        relationshipField: 'crm_invoice',
      },
    }),

    // Total (Tax Incl.) less Total Tax (hotcrm#3145), the 金额合计 the
    // invoice face prints. A formula, never stored, so an invoice registered
    // before it shows it too. Empty on an invoice with no lines (typed or
    // imported with its total alone): its tax is not known here.
    amount_excl_tax: Field.formula({
      label: 'Total Amount (Tax Excl.)',
      group: 'basic',
      returnType: 'currency',
      scale: 2,
      description: 'Total (Tax Incl.) less Total Tax. Empty on an invoice with no lines.',
      expression: F`has(record.lines_amount) && record.lines_amount != null && double(record.lines_amount) != 0.0 ? double(round(((has(record.amount) && record.amount != null ? double(record.amount) : 0.0) - (has(record.tax_amount) && record.tax_amount != null ? double(record.tax_amount) : 0.0)) * 100.0)) / 100.0 : null`,
    }),

    lines_amount: Field.summary({
      label: 'Lines Amount',
      group: 'basic',
      hidden: true,
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_invoice_line',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_invoice',
      },
    }),

    // Paid, Open and Overpaid are hidden, not deleted (the 2026-11-26 ruling,
    // hotcrm#2806): an invoice is not set against payments any more, so no
    // new payment moves them. Kept for the rows entered before, and for a
    // later ERP sync.
    paid_amount: Field.summary({
      label: 'Paid',
      group: 'basic',
      hidden: true,
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_payment',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_invoice',
      },
    }),

    // Amount minus paid, never below zero, stored. `invoice_figures`
    // (`invoice.hook.ts`) writes it on every save, the paid-amount recompute
    // included; a cancelled invoice is open for nothing. Until the 2026-11-26
    // ruling the Overdue Invoices view filtered on it and the Receivable
    // Balance summed it (#2513); both are gone (hotcrm#2806).
    open_amount: Field.currency({
      label: 'Open',
      group: 'basic',
      hidden: true,
      readonly: true,
    }),

    // Paid minus amount when the payments exceed the invoice, else 0 (#2513).
    // An overpayment is allowed: the cash is real and an ERP import must not
    // fail on it. The invoice then counts as fully paid (Open 0) and the
    // excess shows here. Setting it against other invoices is not done here.
    // Written by `invoice_figures` beside Open.
    overpaid_amount: Field.currency({
      label: 'Overpaid',
      group: 'basic',
      hidden: true,
      readonly: true,
      description: 'What was paid above the amount. The invoice counts as fully paid; the excess is not set against other invoices.',
    }),

    // Voiding a paper invoice (hotcrm#3052, 国税发〔2006〕156号): finance gives
    // the reason and the void date and confirms every copy is back. Required
    // on the save that cancels a paper invoice (an invoice with no medium
    // counts as paper); an invoice cancelled before these fields keeps every
    // later edit, as `requiredWhen` passes a row already missing it.
    void_reason: Field.textarea({
      label: 'Void Reason',
      group: 'void',
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      requiredWhen: P`has(record.status) && record.status == "cancelled" && (!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium == "paper")`,
    }),

    void_date: Field.date({
      label: 'Void Date',
      group: 'void',
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      requiredWhen: P`has(record.status) && record.status == "cancelled" && (!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium == "paper")`,
      description: 'In the month the invoice was issued. After that month a paper invoice is only red-reversed.',
    }),

    copies_recovered: Field.boolean({
      label: 'All Copies Recovered',
      group: 'void',
      defaultValue: false,
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      description: 'Every copy of the paper invoice is back from the customer.',
    }),

    // Registering a void in the month after the issue month (hotcrm#3141,
    // maintainer 2026-12-25): only the Finance Controller, with the reason it
    // is registered late and the confirmation that the invoice was already
    // voided for tax in its issue month (`invoice_void_guard`,
    // `invoice.hook.ts`). Empty on a void registered in the issue month.
    void_late_reason: Field.textarea({
      label: 'Late Registration Reason',
      group: 'void',
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      description: 'Only for a void registered in the month after the issue month, by the Finance Controller: why it is registered late.',
    }),

    void_tax_confirmed: Field.boolean({
      label: 'Voided for Tax in the Issue Month',
      group: 'void',
      defaultValue: false,
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      description: 'Only for a void registered in the month after the issue month: the invoice was already voided in the tax system in its issue month.',
    }),

    invoice_file: Field.file({
      label: 'Invoice File',
      group: 'basic',
    }),

    // ── Red reversal (hotcrm#3059): the red invoice and its confirmation form ──
    //
    // Recorded by finance on the original invoice: while the reversal is In
    // Progress, as the confirmation form moves in the tax platform, and on
    // Register Red Reversal, which asks for them all and makes the invoice
    // Red Reversed. Required on the save that makes an invoice Red Reversed
    // (a transition gate, AGENTS.md rule 7). Not `readonlyWhen` once it is:
    // the predicate would read the status the same save writes and strip the
    // fields from Register Red Reversal's own write.
    red_invoice_number: Field.text({
      label: 'Red Invoice Number',
      group: 'red_reversal',
      maxLength: 64,
      visibleWhen: P`has(record.status) && (record.status == "red_reversal_in_progress" || record.status == "red_reversed")`,
      requiredWhen: P`has(record.status) && record.status == "red_reversed"`,
      description: 'The number of the red invoice issued in the tax platform.',
    }),

    red_issue_date: Field.date({
      label: 'Red Reversal Date',
      group: 'red_reversal',
      visibleWhen: P`has(record.status) && (record.status == "red_reversal_in_progress" || record.status == "red_reversed")`,
      requiredWhen: P`has(record.status) && record.status == "red_reversed"`,
      description: 'The day the red invoice was issued.',
    }),

    red_confirmation_number: Field.text({
      label: 'Red Confirmation Form Number',
      group: 'red_reversal',
      maxLength: 64,
      visibleWhen: P`has(record.status) && (record.status == "red_reversal_in_progress" || record.status == "red_reversed")`,
      requiredWhen: P`has(record.status) && record.status == "red_reversed"`,
      description: 'The number of the red-letter invoice information confirmation form filled in the tax platform.',
    }),

    red_initiator: Field.select({
      label: 'Form Initiated By',
      group: 'red_reversal',
      options: [
        { label: 'Us (Seller)', value: 'seller' },
        { label: 'Buyer', value: 'buyer' },
      ],
      visibleWhen: P`has(record.status) && (record.status == "red_reversal_in_progress" || record.status == "red_reversed")`,
      requiredWhen: P`has(record.status) && record.status == "red_reversed"`,
    }),

    red_confirmation_started_at: Field.datetime({
      label: 'Form Initiated At',
      group: 'red_reversal',
      visibleWhen: P`has(record.status) && (record.status == "red_reversal_in_progress" || record.status == "red_reversed")`,
      description: 'When the confirmation form was started in the tax platform. A form the other party has not confirmed within 72 hours is voided there, and a new one is started.',
    }),

    // Whether the other party has to confirm the form (announcement 2024
    // No. 11, the same for special and ordinary invoices): Not Needed when the
    // buyer has neither confirmed the invoice's use nor booked it; needed
    // otherwise. A red invoice is issued only once the form needs no
    // confirmation or is confirmed (`invoice_red_reversal_confirmed`).
    red_confirmation_status: Field.select({
      label: 'Confirmation Status',
      group: 'red_reversal',
      options: [
        { label: 'Not Needed', value: 'not_needed', color: '#6B7280' },
        { label: 'Awaiting the Other Party', value: 'awaiting', color: '#D97706' },
        { label: 'Confirmed', value: 'confirmed', color: '#16A34A' },
        { label: 'Expired, Voided', value: 'expired', color: '#DC2626' },
      ],
      visibleWhen: P`has(record.status) && (record.status == "red_reversal_in_progress" || record.status == "red_reversed")`,
      requiredWhen: P`has(record.status) && record.status == "red_reversed"`,
      description: 'Not Needed when the buyer has neither confirmed the invoice\'s use nor booked it; otherwise the other party confirms. An unconfirmed form is voided after 72 hours, and a new one is started.',
    }),

    source: Field.select({
      label: 'Source',
      group: 'source',
      options: [
        { label: 'Manual entry', value: 'manual', default: true },
        { label: 'Import', value: 'import' },
      ],
      // Not `readonly`: the import mapping writes `import` here as a constant,
      // and a read-only column is stripped from a user's write.
      // Synced At is stamped whenever a write sets it to `import`
      // (`_row-stamp.ts`).
      description: 'Import covers a spreadsheet, an accounting package\'s export and an ERP writing through the same key.',
    }),

    erp_ref: Field.text({
      label: 'ERP Reference',
      group: 'source',
      maxLength: 120,
      // Each company's ERP numbers its own (hotcrm#3067). With no companies it
      // is one number in the organization, as before.
      unique: 'company',
      description: 'The invoice\'s key in finance\'s own system. Importing a row with the same reference updates this invoice of the same company.',
    }),

    synced_at: Field.datetime({
      label: 'Synced At',
      group: 'source',
      readonly: true,
    }),
  },

  validations: [
    sellerIsCompany,
    {
      // An invariant (AGENTS.md rule 7, hotcrm#2830): an invoice is never due
      // before it is issued. A row stored with the dates the wrong way round
      // before this rule is refused on its next save until they are
      // corrected. A due date filled from the payment terms (`invoice_figures`)
      // is the issue date or later, so it never trips this. `cross_field` so
      // the refusal sits on Due Date, the date a person corrects.
      // The dates render `date:iso`, the day as stored: the platform's other
      // date styles read the day as UTC midnight and format it in the
      // server's zone, which names the day before west of UTC.
      name: 'invoice_due_not_before_issue',
      type: 'cross_field',
      severity: 'error',
      fields: ['due_date', 'issue_date'],
      message: 'The Due Date ({{ record.due_date | date:iso }}) is before the Issue Date ({{ record.issue_date | date:iso }}). Enter a due date on or after the issue date.',
      condition: P`has(record.due_date) && record.due_date != null && !isBlank(record.due_date) && has(record.issue_date) && record.issue_date != null && !isBlank(record.issue_date) && record.due_date < record.issue_date`,
    },
    {
      // An e-invoice is never voided, only red-reversed (announcement 2024
      // No. 11; hotcrm#3052). The Cancelled option is hidden on one; this is
      // the refusal on save, on every door (form, REST, import). It judges a
      // write that moves an invoice into Cancelled, or turns a cancelled one
      // into an e-invoice; no invoice stored before the medium existed is an
      // e-invoice, so none is frozen by it.
      name: 'invoice_e_invoice_not_voided',
      type: 'script',
      severity: 'error',
      message: 'A fully digital e-invoice cannot be voided. Request a red-letter reversal instead.',
      condition: P`has(record.status) && record.status == "cancelled"
        && has(record.invoice_medium) && record.invoice_medium == "e_invoice"
        && (previous == null || !has(previous.status) || previous.status != "cancelled"
          || !has(previous.invoice_medium) || isBlank(previous.invoice_medium) || previous.invoice_medium != "e_invoice")`,
    },
    {
      // A paper invoice is voided only in the month it was issued
      // (国税发〔2006〕156号; hotcrm#3052, finance to confirm): after that month
      // it is only red-reversed. A transition gate (AGENTS.md rule 7): it
      // judges the save that cancels the invoice, so one cancelled before it
      // shipped keeps every later edit. The Void Date is the day it was
      // voided at the source, so a void registered a few days into the next
      // month is accepted when it happened in the issue month.
      // `cross_field`, so the refusal sits on Void Date, the date corrected.
      name: 'invoice_paper_void_in_issue_month',
      type: 'cross_field',
      severity: 'error',
      fields: ['void_date', 'issue_date'],
      message: 'A paper invoice can be voided only in the month it was issued ({{ record.issue_date | date:iso }}). After that month, request a red-letter reversal instead.',
      condition: P`has(record.status) && record.status == "cancelled"
        && (!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium == "paper")
        && (previous == null || !has(previous.status) || previous.status != "cancelled")
        && has(record.void_date) && record.void_date != null && !isBlank(record.void_date) && has(record.issue_date) && record.issue_date != null && !isBlank(record.issue_date)
        && isoDate(date(record.void_date)).substring(0, 7) != isoDate(date(record.issue_date)).substring(0, 7)`,
    },
    {
      // The Void Date is a real day of the void (hotcrm#3141, maintainer
      // 2026-12-25): never before the invoice was issued and never after
      // today. The same transition gate as the month rule. Without it a
      // back-dated void date reads as "voided in the issue month"; when the
      // void is REGISTERED is `invoice_void_guard`'s (`invoice.hook.ts`).
      name: 'invoice_paper_void_date_window',
      type: 'cross_field',
      severity: 'error',
      fields: ['void_date', 'issue_date'],
      message: 'The Void Date ({{ record.void_date | date:iso }}) must be on or after the Issue Date ({{ record.issue_date | date:iso }}) and no later than today.',
      condition: P`has(record.status) && record.status == "cancelled"
        && (!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium == "paper")
        && (previous == null || !has(previous.status) || previous.status != "cancelled")
        && has(record.void_date) && record.void_date != null && !isBlank(record.void_date) && has(record.issue_date) && record.issue_date != null && !isBlank(record.issue_date)
        && (record.void_date < record.issue_date || record.void_date > today())`,
    },
    {
      // Voiding a paper invoice needs every copy back (hotcrm#3052). The same
      // transition gate as the month rule. A checkbox is never "missing", so
      // this is a rule, not a `requiredWhen`.
      name: 'invoice_paper_void_copies_recovered',
      type: 'cross_field',
      severity: 'error',
      fields: ['copies_recovered', 'status'],
      message: 'Tick All Copies Recovered to void a paper invoice: every copy must be back from the customer.',
      condition: P`has(record.status) && record.status == "cancelled"
        && (!has(record.invoice_medium) || isBlank(record.invoice_medium) || record.invoice_medium == "paper")
        && (previous == null || !has(previous.status) || previous.status != "cancelled")
        && !(has(record.copies_recovered) && record.copies_recovered == true)`,
    },
    {
      // A red invoice is issued only once the confirmation form needs no
      // confirmation or the other party confirmed it (announcement 2024
      // No. 11; hotcrm#3059). A transition gate (AGENTS.md rule 7): it judges
      // the save that makes the invoice Red Reversed.
      name: 'invoice_red_reversal_confirmed',
      type: 'cross_field',
      severity: 'error',
      fields: ['red_confirmation_status', 'status'],
      message: 'A red invoice is issued only once the confirmation form needs no confirmation or is confirmed. Wait for the other party to confirm it, or start a new form if it expired.',
      condition: P`has(record.status) && record.status == "red_reversed"
        && (previous == null || !has(previous.status) || previous.status != "red_reversed")
        && has(record.red_confirmation_status) && (record.red_confirmation_status == "awaiting" || record.red_confirmation_status == "expired")`,
    },
  ],

  indexes: [
    { fields: ['crm_contract'] },
    { fields: ['crm_sales_order'] },
    { fields: ['crm_account'] },
    { fields: ['crm_billing_milestone'] },
    { fields: ['crm_invoice_request'] },
    { fields: ['due_date'] },
    { fields: ['status'] },
  ],

  enable: {
    apiEnabled: true,
    // `bulk` (hotcrm#3002, as on the opportunity, hotcrm#2720): Add on the order
    // page's Invoices tab links the picked invoices in one atomic `POST
    // /api/v1/batch`, which the REST layer refuses 405
    // `OBJECT_API_METHOD_NOT_ALLOWED` on an object without `bulk`; on
    // ObjectStack 19.0.0 the console hides that Add instead. It also turns on
    // the tab's multi-select Delete, and opens the per-object batch routes
    // (`/data/OBJECT/batch`, `createMany`, `updateMany`, `deleteMany`) to API
    // callers. A batch upsert there matches on `id`, or on a field declared
    // unique; `erp_ref` is unique within a company only (hotcrm#3067), which it
    // answers 400, so an ERP keyed on `erp_ref` goes through the import mapping.
    // It grants nothing: every row in a batch is still written as the caller,
    // through the same permission set, sharing rule, validation and hook as a
    // single save.
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
  },
});
