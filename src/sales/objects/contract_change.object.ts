// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';
import { PaymentTermsPicklist } from '../picklists/payment_terms.picklist';

/**
 * The statuses of a change order (hotcrm#2809, Contracts 5 of #3084).
 *
 *   In Approval → Approved → Applied
 *   side states: Rejected, Recalled (in approval), Voided (approved, never applied)
 *
 * A change order is born In Approval: making it submits it, and its approval
 * (`../flows/contract-change-approval.flow.ts`) starts on the insert. Nobody
 * moves it by hand but in two places (`contract_change_progress`,
 * `./contract_change.hook.ts`): uploading the supplementary agreement on an
 * Approved change order applies it, and the submitter or a sales manager may
 * void an Approved one whose agreement was never uploaded. The approval
 * writes Approved, Rejected or Recalled. Every side state is final and stays
 * on record; the contract keeps its values, and a new change order may be
 * made.
 */
export const CONTRACT_CHANGE_STATUS_OPTIONS = [
  { label: 'In Approval', value: 'in_approval', color: '#D97706', kind: 'open' as const, default: true },
  { label: 'Approved', value: 'approved', color: '#2563EB', kind: 'open' as const },
  { label: 'Applied', value: 'applied', color: '#16A34A', kind: 'won' as const },
  { label: 'Rejected', value: 'rejected', color: '#DC2626', kind: 'lost' as const },
  { label: 'Recalled', value: 'recalled', color: '#9CA3AF', kind: 'lost' as const },
  { label: 'Voided', value: 'voided', color: '#6B7280', kind: 'lost' as const },
];

/** The statuses of a change order still open: one per contract at a time. */
export const CONTRACT_CHANGE_OPEN_STATUSES = ['in_approval', 'approved'] as const;

/**
 * Change Order — the way an activated contract's value, end date or payment
 * terms change, approved before it takes effect (hotcrm#2809, Contracts 5 of
 * #3084; the scope of 2026-12-24 and the rule of 2026-12-24T10:05Z).
 *
 * - **Who makes one**: the contract's owner, a sales manager or an
 *   administrator, on an Activated contract, with a reason and at least one
 *   new term. One open change order per contract at a time (In Approval or
 *   Approved). An order contract's amount is only ever its order's amount:
 *   Take Order Amount, never a typed value.
 * - **Before and after**: the contract's value, end date and payment terms
 *   are copied onto the change order when it is made, beside the new ones,
 *   and the Value After Change is what the approval routes on.
 * - **The approval** is the contract's own two levels (hotcrm#3086): a sales
 *   manager, and the Sales Director too when the Value After Change is over
 *   CONTRACT_DIRECTOR_APPROVAL_AMOUNT or a framework agreement is set to 0.
 *   While it is decided the contract keeps its old values.
 * - **Approve first, then sign**: once approved, the supplementary agreement
 *   signed by both sides is uploaded on the change order, and that save
 *   applies the change to the contract. Until then the contract shows its
 *   old values.
 * - **Versions**: each applied change order is one version of the contract
 *   (`crm_contract.version`, counted from them), recording before, after,
 *   reason, approvers and the agreement.
 * - **A framework agreement's floor**: a value below what is invoiced plus
 *   requested, or below what is received, is refused, when the change order
 *   is made and again when it is applied (the Order to Cash module's
 *   `contract_value_below_invoiced` / `contract_value_below_received`).
 *
 * The terms of a change order never change once it is made: a wrong one is
 * recalled, rejected or voided, and a new one made.
 */
export const ContractChange = ObjectSchema.create({
  name: 'crm_contract_change',
  label: 'Change Order',
  pluralLabel: 'Change Orders',
  icon: 'file-diff',
  color: 'blue',
  description: "A change to an activated contract's value, end date or payment terms, approved before it takes effect, and applied once the supplementary agreement signed by both sides is uploaded",

  // A change order IS contract data: whoever reads the contract reads its
  // change orders, and whoever reads it may make one, subject to the hook's
  // rule of who may (`contract_change_open`).
  sharingModel: 'controlled_by_parent',
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  nameField: 'change_number',
  // `approval_amount` is the strip's first number, so it is the figure the
  // Approval Center shows beside each change order (objectstack#36698,
  // hotcrm#3044): the amount the approval routes on.
  highlightFields: ['crm_contract', 'status', 'approval_amount', 'submitted_by'],

  fieldGroups: [
    { key: 'change',  label: 'Change',           icon: 'file-diff' },
    { key: 'compare', label: 'Before and After', icon: 'git-compare' },
    { key: 'review',  label: 'Approval',         icon: 'clipboard-check' },
  ],

  fields: {
    change_number: Field.autonumber({
      label: 'Change Order Number',
      group: 'change',
      format: 'CHG-{00000}',
    }),

    crm_contract: Field.masterDetail('crm_contract', {
      label: 'Contract',
      group: 'change',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'restrict',
      // The contract's Change Orders tab: each version, before and after.
      relatedListColumns: ['change_number', 'status', 'version', 'old_value', 'approval_amount', 'old_end_date', 'new_end_date', 'applied_at'],
    }),

    // Copied from the contract when the change order is made, for the
    // approvers and the approval's routing (a framework agreement set to 0).
    contract_form: Field.select({
      label: 'Contract Form',
      group: 'change',
      readonly: true,
      options: [
        { label: 'Order Contract', value: 'order' },
        { label: 'Framework Agreement', value: 'framework' },
        { label: 'Other', value: 'other' },
      ],
    }),

    reason: Field.textarea({
      label: 'Reason',
      group: 'change',
      required: true,
      maxLength: 2000,
      description: 'Why the contract changes, for the approvers and for the record.',
    }),

    // The supplementary agreement, signed by both sides AFTER the approval:
    // uploading it on an Approved change order applies the change.
    amendment: Field.file({
      label: 'Supplementary Agreement',
      group: 'change',
      trackHistory: true,
      description: 'The supplementary agreement signed by both sides. Upload it once the change order is approved: that applies the change to the contract.',
      readonlyWhen: P`!has(record.status) || record.status != "approved"`,
    }),

    // ─── Before and after ────────────────────────────────────────────────
    old_value: Field.currency({
      label: 'Value Before',
      group: 'compare',
      readonly: true,
    }),

    // A framework agreement's or an Other contract's new value. An order
    // contract is offered none: its value is its order's amount, and Take
    // Order Amount writes it here when the change order is made.
    new_value: Field.currency({
      label: 'New Value',
      group: 'compare',
      min: 0,
      description: 'Leave empty to keep the contract value. An order contract takes its order amount instead.',
    }),

    from_order: Field.boolean({
      label: 'Take Order Amount',
      group: 'compare',
      defaultValue: false,
      description: "An order contract only: take the order's current amount as the contract value.",
    }),

    // The value the contract will hold once the change applies: the new
    // value, else the value before. The approval routes on it and the
    // Approval Center shows it.
    approval_amount: Field.currency({
      label: 'Value After Change',
      group: 'compare',
      readonly: true,
      description: 'The contract value once the change applies: the new value, or the value before when the change leaves it alone. The approval decides on it.',
    }),

    old_end_date: Field.date({
      label: 'End Date Before',
      group: 'compare',
      format: 'short',
      readonly: true,
    }),

    new_end_date: Field.date({
      label: 'New End Date',
      group: 'compare',
      format: 'short',
      description: 'Leave empty to keep the end date.',
    }),

    old_payment_terms: Field.select({
      label: 'Payment Terms Before',
      group: 'compare',
      picklist: 'payment_terms',
      readonly: true,
    }),

    // The shared list's options WITHOUT its default, a deliberate deviation
    // from `picklist: 'payment_terms'` (AGENTS.md Metadata semantics rule 11):
    // an insert that leaves a select empty takes the option marked default
    // (Net 30), so a change order that asked for no new terms would ask for
    // Net 30. Empty here means "keep the payment terms".
    new_payment_terms: Field.select({
      label: 'New Payment Terms',
      group: 'compare',
      options: PaymentTermsPicklist.options.map(({ label, value }) => ({ label, value })),
      description: 'Leave empty to keep the payment terms.',
    }),

    // ─── Approval ────────────────────────────────────────────────────────
    status: Field.select({
      label: 'Status',
      group: 'review',
      required: true,
      trackHistory: true,
      options: CONTRACT_CHANGE_STATUS_OPTIONS,
      defaultValue: 'in_approval',
      // Nobody types it: the approval, the agreement's upload and Void move it.
      uiReadonly: true,
    }),

    submitted_by: Field.lookup('sys_user', {
      label: 'Submitted By',
      group: 'review',
      readonly: true,
    }),

    submitted_at: Field.datetime({
      label: 'Submitted At',
      group: 'review',
      readonly: true,
    }),

    // Stamped by the approval once it is approved: who approved each level.
    manager_approver: Field.lookup('sys_user', {
      label: 'Approved By (Level 1)',
      group: 'review',
      readonly: true,
    }),

    director_approver: Field.lookup('sys_user', {
      label: 'Approved By (Sales Director)',
      group: 'review',
      readonly: true,
      description: 'Empty when the Sales Director level was not needed.',
    }),

    applied_at: Field.datetime({
      label: 'Applied At',
      group: 'review',
      readonly: true,
    }),

    // The contract version this change order produced: the contract's first
    // version is 1, and each applied change order adds one.
    version: Field.number({
      label: 'Version',
      group: 'review',
      readonly: true,
      description: 'The contract version this change produced once it was applied.',
    }),
  },

  validations: [
    {
      name: 'contract_change_status_progression',
      type: 'state_machine',
      severity: 'error',
      message: 'This status change is not allowed. A change order moves In Approval → Approved → Applied, or is rejected or recalled in approval, or voided once approved; Applied, Rejected, Recalled and Voided are final, and a new change order is made.',
      field: 'status',
      // Born In Approval: making it submits it.
      initialStates: ['in_approval'],
      transitions: {
        in_approval: ['approved', 'rejected', 'recalled'],
        approved: ['applied', 'voided'],
        applied: [],
        rejected: [],
        recalled: [],
        voided: [],
      },
    },
  ],

  indexes: [
    { fields: ['crm_contract'] },
    { fields: ['status'] },
    { fields: ['submitted_by'] },
  ],

  enable: {
    trackHistory: true,
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update'],
    files: true,
  },
});
