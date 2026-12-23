// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';
import { INVOICE_MEDIUM_OPTIONS, INVOICE_TYPE_OPTIONS } from './_invoice-kinds';
import { BILLING_CHECK_OPTIONS, INVOICE_REQUEST_STATUS_OPTIONS } from './_invoice-request-status';

/**
 * What the requester writes is held from the moment the request is sent:
 * locked while it is In Approval, frozen once it is approved (To Invoice,
 * Partly Invoiced, Invoiced) and kept as it was on a Cancelled one. Open again
 * on a Draft, a Rejected and a Withdrawn request, which the requester corrects
 * and sends again. The field's own `readonlyWhen`: the form shows the field
 * read-only, and a caller's write to it is dropped by the platform. Its lines
 * lock the same way (`invoice_request_line.object.ts`).
 */
const REQUEST_LOCKED = P`has(record.status) && record.status != "draft" && record.status != "rejected" && record.status != "withdrawn"`;

/**
 * Invoice Request — sales asks finance to issue an invoice (hotcrm#3054, part
 * of #3050; REQ-0007 as revised by #3051). The CRM still issues no invoice:
 * finance issues it in the tax authority's e-invoice platform or the ERP and
 * registers it back (#3057).
 *
 * - **Account** — required, the master (master-detail): whoever reads the
 *   account reads its requests (ADR-0055), as its invoices and billing info.
 *   An account with requests cannot be deleted (`restrict`).
 * - **Order or contract** — one of them is required
 *   (`invoice_request_order_or_contract`). The order fills the account and
 *   its contract, the contract the account, and another account's order or
 *   contract is refused (`invoice_request_row_stamp`, the module's shared
 *   `_row-stamp.ts`). ⛔ No link to the payment plan (the 2026-11-26 ruling,
 *   hotcrm#2806): a plan step's Request Invoice (#3056) copies, it links
 *   nothing.
 * - **Billing Info** — the account's Default, filled on save when none is
 *   chosen; any other enabled Billing Info of the same account may be chosen.
 *   Choosing one copies its details (type, medium, title, taxpayer ID,
 *   address and phone, bank and account, recipient, mailing address, email)
 *   onto the request: the **snapshot**. The snapshot may be edited while the
 *   request is open; it is stamped when the request is submitted (**Snapshot
 *   Taken**) and frozen once approved. **Billing Check** tells finance when
 *   the snapshot differs from the chosen Billing Info, or that Billing Info is
 *   not Verified (`invoice_request_billing`).
 * - **Lines** — the child `crm_invoice_request_line`, at least one by the time
 *   it is submitted; **Amount** and **Tax** are the lines' sums.
 * - **Statuses** — `_invoice-request-status.ts`; who moves it between them is
 *   `invoice_request_status_guard` (`invoice_request.hook.ts`).
 *
 * ## Seams the later cards plug into (#3050)
 *
 * - **Approval (#3057).** Submit sets In Approval; the three-level approval
 *   starts on that status, stamps **Approver** and writes To Invoice or
 *   Rejected. Until it lands nothing but an administrator writes those two
 *   (`invoice_request_status_guard`), and Awaiting My Approval is empty.
 * - **Quota (#3055).** The submit check sits in `invoice_request_status_guard`
 *   where In Approval is entered (`submit` branch), beside the lines check;
 *   the release on Rejected, Withdrawn and Cancelled reads the same statuses.
 * - **Registering invoices (#3057).** Partly Invoiced and Invoiced are derived
 *   from the invoices registered against the request; a person reaches
 *   Invoiced only by Invoicing Complete (finance).
 */
export const InvoiceRequest = ObjectSchema.create({
  name: 'crm_invoice_request',
  label: 'Invoice Request',
  pluralLabel: 'Invoice Requests',
  icon: 'file-text',
  color: 'green',
  description: 'Sales asks finance to issue an invoice for an order or a contract, with its lines and the billing details',

  sharingModel: 'controlled_by_parent',
  // Finance reads every account and edits none, and still cancels a request
  // or completes its invoicing (objectstack#33250, as on the invoice).
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  // The header draws one button: Submit. The other steps are in its ⋯ menu.
  actionLayout: { record: { pinned: ['submit_invoice_request', 'complete_invoicing'] } },
  nameField: 'request_number',
  highlightFields: ['crm_account', 'total_amount', 'status', 'billing_check', 'requested_by'],

  fieldGroups: [
    { key: 'request',  label: 'Request',       icon: 'file-text' },
    // The lines are entered inline on the request's form and drawn on its
    // record page, as a quote's line items are.
    { key: 'lines',    label: 'Lines',         icon: 'list', relatedList: 'crm_invoice_request_line' },
    { key: 'billing',  label: 'Billing Details', icon: 'id-card' },
    { key: 'review',   label: 'Approval',      icon: 'clipboard-check' },
  ],

  fields: {
    request_number: Field.autonumber({
      label: 'Request Number',
      group: 'request',
      format: 'IR-{00000}',
    }),

    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'request',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'restrict',
      readonlyWhen: REQUEST_LOCKED,
      relatedListColumns: ['request_number', 'crm_sales_order', 'crm_contract', 'total_amount', 'status', 'requested_by'],
    }),

    // Picking the order fills the account and the order's contract, as on the
    // invoice; `invoice_request_row_stamp` does the same on every save and
    // refuses another account's order.
    crm_sales_order: Field.lookup('crm_sales_order', {
      label: 'Order',
      group: 'request',
      dependsOn: ['crm_account'],
      deleteBehavior: 'restrict',
      readonlyWhen: REQUEST_LOCKED,
      lookupAutofill: [
        { target: 'crm_account', source: 'crm_account', overwrite: true },
        { target: 'crm_contract', source: 'crm_contract' },
      ],
      relatedListColumns: ['request_number', 'total_amount', 'total_tax', 'status', 'requested_by'],
    }),

    crm_contract: Field.lookup('crm_contract', {
      label: 'Contract',
      group: 'request',
      deleteBehavior: 'restrict',
      readonlyWhen: REQUEST_LOCKED,
      lookupAutofill: [{ target: 'crm_account', source: 'crm_account', overwrite: true }],
      relatedListColumns: ['request_number', 'crm_sales_order', 'total_amount', 'total_tax', 'status', 'requested_by'],
    }),

    // The lines' sums. Amount is tax included, as every line's.
    total_amount: Field.summary({
      label: 'Amount',
      group: 'request',
      scale: 2,
      readonly: true,
      description: 'The lines\' amounts, tax included, summed.',
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_invoice_request_line',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_invoice_request',
      },
    }),

    total_tax: Field.summary({
      label: 'Tax',
      group: 'request',
      scale: 2,
      readonly: true,
      description: 'The lines\' tax, each rounded to the cent, summed.',
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_invoice_request_line',
        field: 'tax',
        function: 'sum',
        relationshipField: 'crm_invoice_request',
      },
    }),

    notes: Field.textarea({
      label: 'Notes',
      group: 'request',
      readonlyWhen: REQUEST_LOCKED,
      description: 'Anything finance should know when issuing the invoice.',
    }),

    status: Field.select({
      label: 'Status',
      group: 'review',
      required: true,
      trackHistory: true,
      options: INVOICE_REQUEST_STATUS_OPTIONS,
    }),

    // Stamped on create with the person who creates the request
    // (`invoice_request_status_guard`). Submit, Withdraw and the requester's
    // Cancel are theirs.
    requested_by: Field.lookup('sys_user', {
      label: 'Requested By',
      group: 'review',
      readonly: true,
    }),

    // Stamped by the approval when the request is submitted (#3057), as on the
    // travel request. Empty until that card lands.
    approver: Field.lookup('sys_user', {
      label: 'Approver',
      group: 'review',
      readonly: true,
    }),

    submitted_at: Field.datetime({
      label: 'Submitted At',
      group: 'review',
      readonly: true,
    }),

    // Finance cancels a request that is To Invoice only with a reason. A
    // transition gate (AGENTS.md rule 7): it judges that one save.
    cancel_reason: Field.textarea({
      label: 'Cancellation Reason',
      group: 'review',
      visibleWhen: P`has(record.status) && record.status == "cancelled"`,
      requiredWhen: P`has(record.status) && record.status == "cancelled" && previous != null && has(previous.status) && previous.status == "to_invoice"`,
      description: 'Required when finance cancels a request that is To Invoice.',
    }),

    // Invoicing Complete (finance): the part not invoiced is closed and the
    // request is Invoiced.
    invoicing_completed_at: Field.datetime({
      label: 'Invoicing Completed At',
      group: 'review',
      readonly: true,
      visibleWhen: P`has(record.invoicing_completed_at) && record.invoicing_completed_at != null`,
    }),

    // ── The billing details: the chosen Billing Info and its snapshot ──

    // Only the account's enabled Billing Info is offered; the account's
    // Default is filled on save when none is chosen, and choosing one copies
    // its details below (here on the form, and on every save by
    // `invoice_request_billing`). A disabled one, or another account's, is
    // refused on save.
    crm_billing_info: Field.lookup('crm_billing_info', {
      label: 'Billing Info',
      group: 'billing',
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: P`has(record.status) && record.status == "in_approval"`,
      lookupFilters: [
        { field: 'crm_account', operator: 'eq', value: { $record: 'crm_account' } },
        { field: 'disabled', operator: 'ne', value: true },
      ],
      lookupAutofill: [
        { target: 'invoice_type', source: 'default_invoice_type', overwrite: true },
        { target: 'invoice_medium', source: 'default_invoice_medium', overwrite: true },
        { target: 'invoice_title', source: 'invoice_title', overwrite: true },
        { target: 'tax_id', source: 'tax_id', overwrite: true },
        { target: 'billing_address', source: 'billing_address', overwrite: true },
        { target: 'billing_phone', source: 'billing_phone', overwrite: true },
        { target: 'bank_name', source: 'bank_name', overwrite: true },
        { target: 'bank_account', source: 'bank_account', overwrite: true },
        { target: 'recipient_name', source: 'recipient_name', overwrite: true },
        { target: 'mailing_address', source: 'mailing_address', overwrite: true },
        { target: 'receiving_email', source: 'receiving_email', overwrite: true },
      ],
      // The requests are read from the account, order and contract; the
      // Billing Info page lists none.
      relatedList: false,
    }),

    billing_check: Field.select({
      label: 'Billing Check',
      group: 'billing',
      options: BILLING_CHECK_OPTIONS,
      readonly: true,
      description: 'Whether these details match the chosen Billing Info, and whether finance verified it.',
    }),

    billing_snapshot_at: Field.datetime({
      label: 'Snapshot Taken',
      group: 'billing',
      readonly: true,
      description: 'When the request was submitted with these billing details.',
    }),

    invoice_type: Field.select({
      label: 'Invoice Type',
      group: 'billing',
      options: INVOICE_TYPE_OPTIONS,
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: P`has(record.status) && record.status == "in_approval"`,
    }),

    invoice_medium: Field.select({
      label: 'Invoice Medium',
      group: 'billing',
      options: INVOICE_MEDIUM_OPTIONS,
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: P`has(record.status) && record.status == "in_approval"`,
    }),

    invoice_title: Field.text({
      label: 'Invoice Title',
      group: 'billing',
      maxLength: 200,
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: P`has(record.status) && record.status == "in_approval"`,
    }),

    tax_id: Field.text({
      label: 'Taxpayer ID',
      group: 'billing',
      maxLength: 32,
      readonlyWhen: REQUEST_LOCKED,
    }),

    billing_address: Field.text({
      label: 'Billing Address',
      group: 'billing',
      maxLength: 255,
      readonlyWhen: REQUEST_LOCKED,
    }),

    billing_phone: Field.phone({
      label: 'Billing Phone',
      group: 'billing',
      readonlyWhen: REQUEST_LOCKED,
    }),

    bank_name: Field.text({
      label: 'Bank',
      group: 'billing',
      maxLength: 120,
      readonlyWhen: REQUEST_LOCKED,
    }),

    bank_account: Field.text({
      label: 'Bank Account',
      group: 'billing',
      maxLength: 64,
      readonlyWhen: REQUEST_LOCKED,
    }),

    recipient_name: Field.text({
      label: 'Recipient',
      group: 'billing',
      maxLength: 120,
      readonlyWhen: REQUEST_LOCKED,
    }),

    mailing_address: Field.textarea({
      label: 'Mailing Address',
      group: 'billing',
      readonlyWhen: REQUEST_LOCKED,
    }),

    receiving_email: Field.email({
      label: 'Receiving Email',
      group: 'billing',
      readonlyWhen: REQUEST_LOCKED,
    }),
  },

  validations: [
    {
      // An invariant (AGENTS.md rule 7): every request bills an order or a
      // contract (maintainer, 2026-12-23). No request predates the rule.
      name: 'invoice_request_order_or_contract',
      type: 'script',
      severity: 'error',
      message: 'Choose the order or the contract this invoice is requested for.',
      condition: P`(!has(record.crm_sales_order) || isBlank(record.crm_sales_order)) && (!has(record.crm_contract) || isBlank(record.crm_contract))`,
    },
    {
      name: 'invoice_request_status_progression',
      type: 'state_machine',
      severity: 'error',
      message: 'This status change is not allowed. An invoice request moves Draft → In Approval → To Invoice → Partly Invoiced → Invoiced; a rejected or withdrawn request is corrected and submitted again, or cancelled; a request To Invoice may be cancelled by finance.',
      field: 'status',
      // A request is always born a draft: none predates the object.
      initialStates: ['draft'],
      transitions: {
        draft: ['in_approval', 'cancelled'],
        in_approval: ['to_invoice', 'rejected', 'withdrawn'],
        rejected: ['in_approval', 'cancelled'],
        withdrawn: ['in_approval', 'cancelled'],
        to_invoice: ['partly_invoiced', 'invoiced', 'cancelled'],
        partly_invoiced: ['invoiced'],
        invoiced: [],
        cancelled: [],
      },
    },
  ],

  indexes: [
    { fields: ['crm_account'] },
    { fields: ['crm_sales_order'] },
    { fields: ['crm_contract'] },
    { fields: ['crm_billing_info'] },
    { fields: ['requested_by'] },
    { fields: ['approver'] },
    { fields: ['status'] },
  ],

  enable: {
    trackHistory: true,
    files: true,
    apiEnabled: true,
    // `bulk`: the request's form saves the request and its lines in one
    // `POST /api/v1/batch` (the Lines group). It grants nothing: every row is
    // written as the caller, through the same grants, rules and hooks.
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
  },
});
