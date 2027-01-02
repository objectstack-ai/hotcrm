// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';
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
 * - **A framework agreement's quota** (hotcrm#3094, Contracts 7): the change
 *   order shows the Ordered Amount and the Remaining Quota After Change, and a
 *   new value below what is ordered warns and saves
 *   (`contract_change_below_ordered`). The contract's own payment plan
 *   follows the applied change when it is one step with nothing received,
 *   and its owner is told to adjust it otherwise: the Order to Cash module's
 *   `contract_value_plan_step`, a tenant without the module has no plan.
 *
 * - **Termination** (hotcrm#3279): a change order of the second kind ends the
 *   contract instead of changing its terms. Terminate on an Activated contract
 *   makes one, with the reason; its new terms stay empty, and it is the same
 *   change order in everything else: who makes it, one open at a time, recall,
 *   and the two approval levels, on the contract's value. Once approved the
 *   contract is Terminated at once (`contract_change_effect`): it does not wait
 *   for a supplementary agreement, and a signed one may be attached afterwards.
 *   A contract that is no longer Activated by then stays as it is, and the
 *   change order is Voided, saying so (`void_reason`).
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
  description: "A change to an activated contract's value, end date or payment terms, or its termination, approved before it takes effect. A change of terms applies once the supplementary agreement signed by both sides is uploaded; a termination applies once it is approved",

  // A change order IS contract data: whoever reads the contract reads its
  // change orders, and whoever reads it may make one, subject to the hook's
  // rule of who may (`contract_change_open`).
  sharingModel: 'controlled_by_parent',
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  nameField: 'change_number',
  // `approval_amount` is the strip's first number, so it is the figure the
  // Approval Center shows beside each change order (objectstack#36698,
  // hotcrm#3044): the amount the approval routes on.
  highlightFields: ['crm_contract', 'kind', 'status', 'approval_amount', 'submitted_by'],
  // Void sits in the header's ⋯, as Void on an invoice and Terminate on a
  // contract do (hotcrm#3187): the next step of an approved change order is
  // uploading its agreement.
  actionLayout: { record: { pinned: [], more: ['void_contract_change'] } },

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
      // Since spec 19.1 these columns are written on the parent, where it places this list (hotcrm#3035).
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

    // What the change order does (hotcrm#3279). Change makes a change of
    // terms, Terminate a termination. A change order saved before this field
    // holds none, and every reader takes that as a change of terms, so nothing
    // is backfilled.
    kind: Field.select({
      label: 'Kind',
      group: 'change',
      options: [
        { label: 'Change of Terms', value: 'terms', default: true },
        { label: 'Termination', value: 'termination' },
      ],
      description: 'Change of Terms: a new value, end date or payment terms. Termination: ends the contract once it is approved; the new terms stay empty.',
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
      description: 'The supplementary agreement signed by both sides. Upload it once the change order is approved: that applies the change to the contract. A termination does not wait for it; one may be attached afterwards.',
      readonlyWhen: P`!has(record.status) || !(record.status == "approved"
        || (record.status == "applied" && has(record.kind) && record.kind == "termination"))`,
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
      description: 'The contract value once the change applies: the new value, or the value before when the change leaves it alone, as a termination does. The approval decides on it.',
    }),

    // A framework agreement's quota beside the change (hotcrm#3094, Contracts
    // 7 of #3084): what is already ordered under it, and what would be left
    // of the Value After Change. Both read the contract as it stands now, not
    // as it stood when the change order was made, because orders can be
    // confirmed while the change waits for approval: the approvers see the
    // figure they decide against. The Order Amount is the contract's own
    // (`crm_contract.order_amount`, confirmed and completed orders, tax
    // included). Empty on an order contract or an Other contract, which carry
    // no quota, so the record page folds them away.
    ordered_amount: Field.formula({
      label: 'Ordered Amount',
      group: 'compare',
      returnType: 'currency',
      scale: 2,
      visibleWhen: P`has(record.contract_form) && record.contract_form == "framework"`,
      expression: F`has(record.contract_form) && record.contract_form == "framework"
        && has(record.crm_contract.order_amount) && record.crm_contract.order_amount != null
        ? dyn(double(record.crm_contract.order_amount))
        : dyn(null)`,
      description: "A framework agreement: the confirmed and completed orders under it now, tax included.",
    }),

    // The Value After Change less the Ordered Amount: below zero when the
    // change takes the agreement under what is ordered, which warns and saves
    // (`contract_change_below_ordered` below). A Value After Change of 0 is
    // no ceiling (hotcrm#3089), so nothing is left to count down from and the
    // field is empty, as the contract's own Remaining Quota is.
    remaining_quota_after: Field.formula({
      label: 'Remaining Quota After Change',
      group: 'compare',
      returnType: 'currency',
      scale: 2,
      visibleWhen: P`has(record.contract_form) && record.contract_form == "framework"`,
      expression: F`has(record.contract_form) && record.contract_form == "framework"
        && has(record.approval_amount) && record.approval_amount != null && double(record.approval_amount) > 0.0
        && !(has(record.kind) && record.kind == "termination")
        && has(record.crm_contract.order_amount) && record.crm_contract.order_amount != null
        ? dyn(double(record.approval_amount) - double(record.crm_contract.order_amount))
        : dyn(null)`,
      description: 'A framework agreement: the Value After Change less the Ordered Amount. Below zero when the new value is under what is already ordered. Empty when the value after the change is 0, which means no ceiling.',
    }),

    // What is still open on a contract about to end (hotcrm#3279), for the
    // approvers: they inform, they block nothing. Unpaid and Uninvoiced read
    // the contract as it stands now, as the Ordered Amount does; they are the
    // Order to Cash module's figures, so a tenant without the module has none.
    // The orders are counted when the termination is submitted
    // (`contract_change_effect`).
    open_order_count: Field.number({
      label: 'Confirmed Orders',
      group: 'compare',
      scale: 0,
      readonly: true,
      visibleWhen: P`has(record.kind) && record.kind == "termination" && has(record.contract_form) && record.contract_form == "framework"`,
      description: 'A termination of a framework agreement: how many of its orders were confirmed and not yet completed when it was submitted.',
    }),

    open_unpaid: Field.formula({
      label: 'Unpaid on the Contract',
      group: 'compare',
      returnType: 'currency',
      scale: 2,
      visibleWhen: P`has(record.kind) && record.kind == "termination"`,
      expression: F`has(record.kind) && record.kind == "termination"
        && has(record.crm_contract.unpaid_amount) && record.crm_contract.unpaid_amount != null
        ? dyn(double(record.crm_contract.unpaid_amount))
        : dyn(null)`,
      description: "A termination: the contract's Unpaid now.",
    }),

    open_uninvoiced: Field.formula({
      label: 'Uninvoiced on the Contract',
      group: 'compare',
      returnType: 'currency',
      scale: 2,
      visibleWhen: P`has(record.kind) && record.kind == "termination"`,
      expression: F`has(record.kind) && record.kind == "termination"
        && has(record.crm_contract.uninvoiced_amount) && record.crm_contract.uninvoiced_amount != null
        ? dyn(double(record.crm_contract.uninvoiced_amount))
        : dyn(null)`,
      description: "A termination: the contract's Uninvoiced now.",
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

    // Why an approved termination changed nothing (hotcrm#3279): the contract
    // expired, or an administrator ended it, while it was being decided. A
    // select, so the sentence reads in the reader's language.
    void_reason: Field.select({
      label: 'Why Nothing Changed',
      group: 'review',
      readonly: true,
      options: [
        { label: 'The contract was no longer activated when the termination was approved, so it stays as it was', value: 'contract_not_activated' },
      ],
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
    {
      // Below what is already ordered WARNS and saves (hotcrm#3094, the
      // maintainer's rule of 2026-12-24T10:05Z): orders already placed stay
      // valid, and the agreement simply has no quota left. Below what is
      // invoiced plus requested, or below what is received, is refused, which
      // is `contract_change_effect`'s (`./contract_change.hook.ts`), not
      // this. Judged when the change order is made, the only write that
      // carries a new value (its terms never change afterwards). A new value
      // of 0 is no ceiling (hotcrm#3089), so it never warns.
      //
      // `conditional` because the check reads through the contract, and a
      // read through an empty reference cannot be evaluated.
      name: 'contract_change_below_ordered',
      type: 'conditional',
      severity: 'warning',
      events: ['insert'],
      message: 'The new value is below what is already ordered under this framework agreement.',
      when: P`has(record.crm_contract) && record.crm_contract != null`,
      then: {
        name: 'contract_change_below_ordered_check',
        type: 'cross_field',
        fields: ['new_value', 'crm_contract'],
        severity: 'warning',
        message:
          'The new value is below the Ordered Amount of this framework agreement. The change order is saved: the orders already placed stand, and Remaining Quota goes below zero once the change applies.',
        condition: P`has(record.new_value) && record.new_value != null && double(record.new_value) > 0.0
          && has(record.crm_contract.contract_form) && record.crm_contract.contract_form == "framework"
          && has(record.crm_contract.order_amount) && record.crm_contract.order_amount != null
          && double(record.new_value) < double(record.crm_contract.order_amount)`,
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
  },
});
