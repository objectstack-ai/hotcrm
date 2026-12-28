// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';

/**
 * The statuses of a red reversal request (hotcrm#3059, part of #3050).
 *
 *   In Approval → Approved → Registered
 *   side states: Rejected, Withdrawn
 *
 * A request is born In Approval: Request Red Reversal on the invoice creates
 * it and its approval starts at once. Nobody moves it by hand: the approval
 * writes Approved, Rejected or Withdrawn (`invoice_reversal_approval`), and
 * Register Red Reversal on the invoice writes Registered. A rejected or
 * withdrawn request stays on record; the invoice is Issued again and a new
 * request may be made on it.
 */
export const INVOICE_REVERSAL_STATUS_OPTIONS = [
  { label: 'In Approval', value: 'in_approval', color: '#D97706', default: true },
  { label: 'Approved', value: 'approved', color: '#2563EB' },
  { label: 'Registered', value: 'registered', color: '#16A34A' },
  { label: 'Rejected', value: 'rejected', color: '#DC2626' },
  { label: 'Withdrawn', value: 'withdrawn', color: '#9CA3AF' },
];

/**
 * Red Reversal Request — sales or finance asks to red-reverse an issued
 * invoice, whole (hotcrm#3059, part of #3050, section 「子单 8」; SAT
 * announcement 2024 No. 11). The CRM issues no red invoice: once the request
 * is approved, finance starts the reversal in the tax authority's platform,
 * the buyer confirms it there when that is needed, the red invoice is issued
 * there, and finance registers it on the original invoice (Register Red
 * Reversal, `../actions/invoice.actions.ts`).
 *
 * - **Whole invoice only** (maintainer, 2026-12-18): a request names one
 *   invoice and reverses all of it. There is no partial reversal and no
 *   separate negative invoice: a partial return or a sales allowance is a
 *   whole reversal and a new invoice request.
 * - **The invoice** — required, the master (master-detail): whoever reads the
 *   invoice reads its reversal requests, and so whoever reads the account. An
 *   invoice with reversal requests cannot be deleted (`restrict`). The
 *   account and the amount are copied from the invoice when the request is
 *   made (`invoice_reversal_open`, `invoice_reversal.hook.ts`), so the
 *   approvers read them on the request.
 * - **Only an Issued invoice** takes a request; while one is In Approval or
 *   Approved the invoice is **Red Reversal In Progress** and takes no other.
 * - **The approval** is the invoice request's (maintainer, 2026-12-18:
 *   「红冲走同样审批」): the requester's direct manager, then Accounts
 *   Receivable (two levels since hotcrm#3144), straight to Accounts
 *   Receivable with no manager (`../flows/invoice-reversal-approval.flow.ts`). The buyer's confirmation
 *   is not waited for. The account-approval gate does not apply.
 * - **Rejected or withdrawn**, the invoice is Issued again
 *   (`invoice_reversal_invoice_sync`).
 *
 * Nobody edits a request once it is made: the permission sets grant create
 * and read only, and the approval and Register Red Reversal write its status.
 */
export const InvoiceReversal = ObjectSchema.create({
  name: 'crm_invoice_reversal',
  label: 'Red Reversal Request',
  pluralLabel: 'Red Reversal Requests',
  icon: 'undo-2',
  color: 'green',
  description: 'A request to red-reverse a whole issued invoice, with its reason, decided by the same approval as an invoice request',

  sharingModel: 'controlled_by_parent',
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  // No New on any list of requests, the invoice's Red Reversal Requests tab
  // included (hotcrm#3142): a request starts only from Request Red Reversal
  // on the invoice, which checks the invoice first. The button only; the
  // grants are unchanged, and the button's flow creates the request as the
  // person.
  userActions: { create: false },
  nameField: 'reversal_number',
  highlightFields: ['crm_invoice', 'amount', 'reason', 'status', 'requested_by'],

  fieldGroups: [
    { key: 'request', label: 'Request',  icon: 'undo-2' },
    { key: 'review',  label: 'Approval', icon: 'clipboard-check' },
  ],

  fields: {
    // The platform's owner, kept and shown on no page (hotcrm#3145), as on
    // the invoice request (`invoice_request.object.ts`).
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: false,
      hidden: true,
    }),

    reversal_number: Field.autonumber({
      label: 'Request Number',
      group: 'request',
      format: 'RR-{00000}',
    }),

    crm_invoice: Field.masterDetail('crm_invoice', {
      label: 'Invoice',
      group: 'request',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'restrict',
      relatedListColumns: ['reversal_number', 'reason', 'status', 'requested_by', 'submitted_at'],
    }),

    // Copied from the invoice when the request is made, for the lists and
    // the approvers. The invoice's account and amount do not move while it
    // is Red Reversal In Progress.
    crm_account: Field.lookup('crm_account', {
      label: 'Account',
      group: 'request',
      readonly: true,
      relatedList: false,
    }),

    amount: Field.currency({
      label: 'Total (Tax Incl.)',
      group: 'request',
      readonly: true,
      description: 'The invoice\'s amount, tax included: a red reversal reverses all of it.',
    }),

    reason: Field.select({
      label: 'Reason',
      group: 'request',
      required: true,
      options: [
        { label: 'Wrong Invoice', value: 'wrong_invoice' },
        { label: 'Goods Returned', value: 'goods_returned' },
        { label: 'Service Stopped', value: 'service_stopped' },
        { label: 'Sales Allowance', value: 'sales_allowance' },
        // Last, for what the four above do not name (hotcrm#3142); the
        // Description then says what it is.
        { label: 'Other', value: 'other' },
      ],
    }),

    // Required when the reason is Other (hotcrm#3142), on every door: the
    // Request Red Reversal dialog, whose params cannot see each other's
    // values, is answered by this rule on the request it creates.
    description: Field.textarea({
      label: 'Description',
      group: 'request',
      description: 'What happened, for the approvers and for finance. Required when the reason is Other.',
      requiredWhen: P`has(record.reason) && record.reason == "other"`,
    }),

    attachment: Field.file({
      label: 'Attachment',
      group: 'request',
    }),

    // Offered on no New or Edit form (hotcrm#3142): a request is born In
    // Approval, and only its approval and Register Red Reversal move it.
    // `uiReadonly`, not `showOnCreate: false`, which the platform refuses on a
    // required field; and not `readonly`, which would strip those writes.
    status: Field.select({
      label: 'Status',
      group: 'review',
      required: true,
      trackHistory: true,
      // A console create leaves a `uiReadonly` field out of its payload, so
      // the server fills it: `defaultValue` is the spec's ask for a required
      // `uiReadonly` field, and it names the In Approval option (as `crm_sales_order`).
      defaultValue: 'in_approval',
      uiReadonly: true,
      options: INVOICE_REVERSAL_STATUS_OPTIONS,
    }),

    // Stamped on create with the person who makes the request
    // (`invoice_reversal_open`); the approval's first level is their manager.
    requested_by: Field.lookup('sys_user', {
      label: 'Requested By',
      group: 'review',
      readonly: true,
    }),

    // As on the invoice request: the person deciding now, stamped by the
    // approval before the manager's step, empty while Accounts Receivable
    // decides.
    approver: Field.lookup('sys_user', {
      label: 'Approver',
      group: 'review',
      readonly: true,
      description: 'Who decides this request now: the requester\'s manager. Empty while Accounts Receivable decides.',
    }),

    // Retired with the three levels (hotcrm#3144), as on the invoice request:
    // hidden, and kept only for the requests from before the upgrade.
    senior_approver: Field.lookup('sys_user', {
      label: 'Senior Approver',
      group: 'review',
      readonly: true,
      hidden: true,
      description: 'The manager of the requester\'s manager, on a request submitted before the approval took two levels. Empty on every request since.',
    }),

    submitted_at: Field.datetime({
      label: 'Submitted At',
      group: 'review',
      readonly: true,
    }),

    // Stamped by Register Red Reversal on the invoice.
    registered_at: Field.datetime({
      label: 'Registered At',
      group: 'review',
      readonly: true,
      visibleWhen: P`has(record.status) && record.status == "registered"`,
    }),
  },

  validations: [
    {
      name: 'invoice_reversal_status_progression',
      type: 'state_machine',
      severity: 'error',
      message: 'This status change is not allowed. A red reversal request moves In Approval → Approved → Registered, or is rejected or withdrawn in approval; a rejected or withdrawn request stays as it is, and a new one is made on the invoice.',
      field: 'status',
      // Born In Approval: none predates the object.
      initialStates: ['in_approval'],
      transitions: {
        in_approval: ['approved', 'rejected', 'withdrawn'],
        approved: ['registered'],
        rejected: [],
        withdrawn: [],
        registered: [],
      },
    },
  ],

  indexes: [
    { fields: ['crm_invoice'] },
    { fields: ['crm_account'] },
    { fields: ['requested_by'] },
    { fields: ['approver'] },
    { fields: ['senior_approver'] },
    { fields: ['status'] },
  ],

  enable: {
    trackHistory: true,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
