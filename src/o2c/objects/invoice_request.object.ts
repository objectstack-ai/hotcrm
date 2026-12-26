// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P, expression } from '@objectstack/spec';
import { INVOICE_MEDIUM_OPTIONS, INVOICE_TYPE_OPTIONS } from './_invoice-kinds';
import {
  BILLING_DETAIL_OPTIONS, BILLING_REMINDER_OPTIONS, INVOICE_REQUEST_STATUS_OPTIONS, ORDER_CHECK_OPTIONS, QUOTA_CHECK_OPTIONS,
} from './_invoice-request-status';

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
 * What a submit needs, by the invoice type (hotcrm#3144). Every invoice needs
 * the buyer's name (Invoice Title). A VAT special invoice needs the taxpayer
 * ID too — and the buyer on a fully digital one carries only those two, so
 * its address, phone, bank and account only remind (`invoice_request_billing`
 * names them as Details Incomplete). A paper special invoice needs all six:
 * the submit is refused and the refusal names each one missing. A transition
 * gate (AGENTS.md rule 7): a request already In Approval at the upgrade is
 * not judged again.
 */
const SPECIAL_SUBMITTED = P`has(record.status) && record.status == "in_approval" && has(record.invoice_type) && record.invoice_type == "vat_special"`;
const PAPER_SPECIAL_SUBMITTED = P`has(record.status) && record.status == "in_approval" && has(record.invoice_type) && record.invoice_type == "vat_special" && has(record.invoice_medium) && record.invoice_medium == "paper"`;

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
 *   request is open, is locked from the submit on, and is what the invoice is
 *   issued from. Accounts Receivable confirms it by approving (hotcrm#3144);
 *   the **Billing Details Reminder** says when to look closely — first use,
 *   differs from the last approved request, or the Billing Info changed after
 *   the submit (`invoice_request_billing`). What the submit needs follows the
 *   invoice type: the buyer's name on every invoice; with it the taxpayer ID
 *   on a special invoice; and the address, phone, bank and account too on a
 *   paper special invoice (each field's `requiredWhen`).
 * - **Lines** — the child `crm_invoice_request_line`, at least one by the time
 *   it is submitted; **Amount** and **Tax** are the lines' sums.
 * - **Statuses** — `_invoice-request-status.ts`; who moves it between them is
 *   `invoice_request_status_guard` (`invoice_request.hook.ts`).
 *
 * ## Approval and registration (hotcrm#3057)
 *
 * - **Approval.** Submit sets In Approval, and `invoice_request_approval`
 *   (`../flows/invoice-request-approval.flow.ts`) runs the two levels
 *   (hotcrm#3144): the requester's direct manager, then Accounts Receivable.
 *   It stamps **Approver** (the person deciding now), and writes To Invoice,
 *   Rejected, or Withdrawn when the requester recalls it. Nothing but the approval and
 *   an administrator writes those two (`invoice_request_status_guard`).
 * - **Quota (hotcrm#3055).** A request In Approval, To Invoice or Partly
 *   Invoiced holds its **Not Yet Registered** amount against its deal: the
 *   order's and the contract's **Requested** sum it, and their **Available to
 *   Request** is Uninvoiced less Requested
 *   (`../extensions/contract-account.extension.ts`). Submitting above what is
 *   available is refused, and while the request is In Approval it shows the
 *   figure it was judged against and whether it is now over
 *   (`invoice_request_quota`, `invoice_request.hook.ts`). Rejected, Withdrawn
 *   and Cancelled release the hold; Invoicing Complete releases the rest.
 * - **Registering invoices.** Finance's Register Invoice creates a
 *   `crm_invoice` that names the request, with its lines per tax rate.
 *   **Registered** sums the request's issued invoices, **Not Yet Registered**
 *   is the Amount less that, and the status follows it: To Invoice with none,
 *   Partly Invoiced with some, Invoiced once it is all registered
 *   (`invoice_request_registration`). One invoice is at most the request's Not
 *   Yet Registered amount (`invoice_request_register`, `invoice.hook.ts`, and
 *   `invoice_line_cap` on its lines). A person reaches Invoiced otherwise only
 *   by Invoicing Complete (finance), which closes the rest.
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
  // The header draws one button per status: Submit for the requester, and
  // Register Invoice for finance on a request To Invoice or Partly Invoiced
  // (hotcrm#3057), where it takes the place Invoicing Complete held — the
  // daily step over the closing one. The other steps are in its ⋯ menu.
  actionLayout: { record: { pinned: ['submit_invoice_request', 'register_invoice'] } },
  // No Edit on a cancelled request (hotcrm#3142): every field of it is locked
  // (`REQUEST_LOCKED`) and a cancelled request is never reopened, so Edit led
  // only to a form with nothing to change. The button only; the grants and
  // `invoice_request_status_guard` are unchanged. Total: an absent status
  // (the page's first render) offers Edit.
  userActions: {
    edit: {
      visibleWhen: P`!(has(record.status) && record.status == "cancelled")`,
    },
  },
  nameField: 'request_number',
  highlightFields: ['crm_account', 'total_amount', 'status', 'billing_reminder', 'quota_check', 'requested_by'],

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

    // The picker lists the chosen account's contracts (hotcrm#3142), as the
    // order's does; the contract's account still fills the request's.
    crm_contract: Field.lookup('crm_contract', {
      label: 'Contract',
      group: 'request',
      dependsOn: ['crm_account'],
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

    // What its issued invoices add up to (hotcrm#3057): the invoices
    // registered against it. A cancelled invoice counts for nothing: a
    // voided paper invoice is issued again against the same request. A
    // red-reversed one still counts (hotcrm#3059): the request did its work,
    // and the restored Uninvoiced is requested again by a new request
    // (#3050: 「整张红冲 + 重新申请」), so this one holds nothing again.
    registered_amount: Field.summary({
      label: 'Registered',
      group: 'request',
      scale: 2,
      readonly: true,
      description: 'The invoices registered against this request, summed: issued ones, and red-reversed ones, which are requested again by a new request. A cancelled invoice is not counted.',
      currencyConfig: { currencyMode: 'dynamic' },
      visibleWhen: P`has(record.status) && (record.status == "to_invoice" || record.status == "partly_invoiced" || record.status == "invoiced")`,
      summaryOperations: {
        object: 'crm_invoice',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_invoice_request',
        filter: { status: { $in: ['issued', 'red_reversal_in_progress', 'red_reversed'] } },
      },
    }),

    // What the request still holds against its deal's quota (hotcrm#3055):
    // the part of its Amount not yet registered as invoices, never below 0.
    // Stored, computed from the row's own columns on every write of the row
    // (the lines' and the invoices' summary recomputes included), so the
    // order's and the contract's Requested can sum it.
    unregistered_amount: Field.currency({
      label: 'Not Yet Registered',
      group: 'request',
      readonly: true,
      description: 'The part of the Amount not yet registered as invoices. While the request is In Approval, To Invoice or Partly Invoiced it counts in the order\'s and the contract\'s Requested.',
      expression: expression('max(0.0, (has(record.total_amount) && record.total_amount != null ? double(record.total_amount) : 0.0) - (has(record.registered_amount) && record.registered_amount != null ? double(record.registered_amount) : 0.0))'),
      visibleWhen: P`has(record.status) && (record.status == "to_invoice" || record.status == "partly_invoiced")`,
    }),

    notes: Field.textarea({
      label: 'Notes',
      group: 'request',
      readonlyWhen: REQUEST_LOCKED,
      description: 'Anything finance should know when issuing the invoice.',
    }),

    // Offered on no New or Edit form (hotcrm#3142): a request is born Draft,
    // and its steps move it — Submit, the approval, Cancel Request, Register
    // Invoice and Invoicing Complete. `uiReadonly`, not `showOnCreate: false`,
    // which the platform refuses on a required field; and not `readonly`, which
    // would strip the steps' own writes. The API keeps it, judged by
    // `invoice_request_status_guard` as before.
    status: Field.select({
      label: 'Status',
      group: 'review',
      required: true,
      trackHistory: true,
      // A console create leaves a `uiReadonly` field out of its payload, so
      // the server fills it: `defaultValue` is the spec's ask for a required
      // `uiReadonly` field, and it names the Draft option (as `crm_sales_order`).
      defaultValue: 'draft',
      uiReadonly: true,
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

    // The person deciding the request now (hotcrm#3057): the requester's
    // manager, stamped by the approval before their step, as on the travel
    // request; empty while Accounts Receivable decides, a position rather
    // than a person. Awaiting My Approval lists on it.
    approver: Field.lookup('sys_user', {
      label: 'Approver',
      group: 'review',
      readonly: true,
      description: 'Who decides this request now: the requester\'s manager. Empty while Accounts Receivable decides.',
    }),

    // The second of the three levels of hotcrm#3057, retired by hotcrm#3144:
    // hidden, and kept only for the requests submitted before the upgrade,
    // whose senior manager still decides (`senior_review` in
    // `../flows/invoice-request-approval.flow.ts`). A request submitted since
    // has it empty. Goes with that step.
    senior_approver: Field.lookup('sys_user', {
      label: 'Senior Approver',
      group: 'review',
      readonly: true,
      hidden: true,
      description: 'The manager of the requester\'s manager, on a request submitted before the approval took two levels. Empty on every request since.',
    }),

    // Finance's view of the quota while it decides (hotcrm#3055; the
    // maintainer 2026-12-23: no automatic rejection, the page shows the
    // figure and marks it). Written by `invoice_request_quota` on submit and
    // again whenever the deal's figures move while the request is In
    // Approval: another request holding or releasing, an invoice issued or
    // cancelled. Shown only In Approval.
    available_to_request: Field.currency({
      label: 'Available to Request',
      group: 'review',
      readonly: true,
      description: 'What the order (or, with no order, the contract) has available to request for this request: its Uninvoiced less what its other requests hold, never below 0.',
      visibleWhen: P`has(record.status) && record.status == "in_approval"`,
    }),

    quota_check: Field.select({
      label: 'Quota Check',
      group: 'review',
      options: QUOTA_CHECK_OPTIONS,
      readonly: true,
      description: 'Over Available when the Amount is now above Available to Request: another request, a lowered order or an invoice registered directly took part of it. Finance decides whether to reject.',
      visibleWhen: P`has(record.status) && record.status == "in_approval"`,
    }),

    // The reminder when the request's order went back to Draft or was
    // cancelled after the submit (hotcrm#3146): the request is not rejected
    // automatically, the approver decides. Written by `invoice_request_quota`
    // with the Quota Check; shown only In Approval, and only when set.
    order_check: Field.select({
      label: 'Order Check',
      group: 'review',
      options: ORDER_CHECK_OPTIONS,
      readonly: true,
      description: 'Order Not Confirmed or Order Cancelled when the request\'s order went back to Draft or was cancelled after the request was submitted. The approver decides whether to reject.',
      visibleWhen: P`has(record.status) && record.status == "in_approval" && has(record.order_check) && !isBlank(record.order_check)`,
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

    // What Accounts Receivable should look at while approving (hotcrm#3144):
    // a reminder, never a block. Written by `invoice_request_billing` and
    // `billing_info_request_check`; shown only when there is something to say.
    billing_reminder: Field.select({
      label: 'Billing Details Reminder',
      group: 'billing',
      multiple: true,
      options: BILLING_REMINDER_OPTIONS,
      readonly: true,
      description: 'What to check in these details before approving: first use of this billing info, details that differ from the last approved request, the billing info changed after the submit, or a fully digital special invoice without the address, phone, bank or account.',
      visibleWhen: P`has(record.billing_reminder) && !isBlank(record.billing_reminder)`,
    }),

    billing_differences: Field.select({
      label: 'Changed Since the Last Invoice',
      group: 'billing',
      multiple: true,
      options: BILLING_DETAIL_OPTIONS,
      readonly: true,
      description: 'Which buyer details differ from the last request approved on this billing info.',
      visibleWhen: P`has(record.billing_differences) && !isBlank(record.billing_differences)`,
    }),

    billing_missing: Field.select({
      label: 'Missing Details',
      group: 'billing',
      multiple: true,
      options: BILLING_DETAIL_OPTIONS,
      readonly: true,
      description: 'The buyer details a fully digital special invoice was submitted without. It may be issued without them.',
      visibleWhen: P`has(record.billing_missing) && !isBlank(record.billing_missing)`,
    }),

    // Billing Check and Snapshot Taken (hotcrm#3054) were retired by
    // hotcrm#3144: finance confirms the details by approving, and the
    // reminder above says what to look at. Their declarations are gone; the
    // columns stay in the database with what they held (an orphaned column
    // is never dropped without an administrator's confirmation).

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
      requiredWhen: SPECIAL_SUBMITTED,
    }),

    billing_address: Field.text({
      label: 'Billing Address',
      group: 'billing',
      maxLength: 255,
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: PAPER_SPECIAL_SUBMITTED,
    }),

    billing_phone: Field.phone({
      label: 'Billing Phone',
      group: 'billing',
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: PAPER_SPECIAL_SUBMITTED,
    }),

    bank_name: Field.text({
      label: 'Bank',
      group: 'billing',
      maxLength: 120,
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: PAPER_SPECIAL_SUBMITTED,
    }),

    bank_account: Field.text({
      label: 'Bank Account',
      group: 'billing',
      maxLength: 64,
      readonlyWhen: REQUEST_LOCKED,
      requiredWhen: PAPER_SPECIAL_SUBMITTED,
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
        // Back as well as forward: the status follows what is registered
        // (`invoice_request_registration`), so voiding a registered paper
        // invoice takes it back. Only the registrations and an administrator
        // move it so (`invoice_request_status_guard`).
        partly_invoiced: ['invoiced', 'to_invoice'],
        invoiced: ['partly_invoiced', 'to_invoice'],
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
    { fields: ['senior_approver'] },
    { fields: ['status'] },
  ],

  enable: {
    trackHistory: true,
    apiEnabled: true,
    // `bulk`: the request's form saves the request and its lines in one
    // `POST /api/v1/batch` (the Lines group). It grants nothing: every row is
    // written as the caller, through the same grants, rules and hooks.
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
  },
});
