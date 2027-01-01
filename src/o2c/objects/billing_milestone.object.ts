// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';

/**
 * Billing Milestone — one step of a collection plan (REQ-0007,
 * `docs/architecture/order-to-cash-module-plan.md`, *The data model*). The
 * step belongs to the account (REQ-0010, hotcrm#2557); the order or the
 * contract it plans is its source (hotcrm#2560), and every step names one of
 * the two (`billing_milestone_source`), because a plan must hang on
 * something. One deal's plan hangs in one place, on the order when there is
 * one and on the contract only when there is no order: the manual says so,
 * and no rule blocks it (the card's own words).
 *
 * An advance, go-live, acceptance, retention, or one subscription period: what
 * the rep expects to collect, and when. Sales keeps the plan; finance's
 * invoices and payments report against it. When a contract is amended, its rep
 * revises the plan — a step is a forecast, never a book entry.
 *
 * Received is a one-hop summary over the payments that point at the step, and
 * Open is planned less received, stored. Invoices and payments run in
 * parallel (the 2026-11-26 ruling, hotcrm#2806): an invoice hangs on no plan
 * step, so the step no longer carries an Invoiced figure (it summed the
 * invoices naming the step; the invoices keep that column, hidden, for a
 * later ERP sync). A step whose order is confirmed with no plan is generated
 * by `../flows/sales-order-confirmed-plan-step.flow.ts`.
 */
export const BillingMilestone = ObjectSchema.create({
  name: 'crm_billing_milestone',
  label: 'Payment Plan',
  pluralLabel: 'Payment Plans',
  icon: 'flag',
  color: 'green',
  description: 'One step of an account\'s collection plan, planned from an order or a contract: what is due, when, and how much of it is received',

  // Plan steps are account data (hotcrm#2557): whoever reads the account reads
  // its plan (ADR-0055 derivation, the same shape as `crm_contract` under
  // `crm_account`). Before #2557 they derived from the contract, which itself
  // derives from the account, so who reads them did not change. Read on the
  // account is also the master-side question for a write (objectstack#33250,
  // #2462): a rep who reads the account keeps its plan, as far as the rep's
  // own grants here allow.
  sharingModel: 'controlled_by_parent',
  // The company of the order or contract the step bills (hotcrm#3067), not of
  // the customer.
  owningCompany: { inheritFrom: ['crm_sales_order', 'crm_contract'] },
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  // Change Owner is off (hotcrm#3069): the owner is that of the order or the contract,
  // given and kept by `_owner-from-source.ts` and
  // `../flows/owner-follows-source.flow.ts`. Change the owner there.
  userActions: { transfer: false },
  nameField: 'name',
  highlightFields: ['planned_amount', 'planned_date', 'open_amount'],
  // Record Payment is the step's one header button (hotcrm#2947), drawn only
  // for whoever may create payments; `test/record-primary-action.test.ts`.
  actionLayout: { record: { pinned: ['record_payment'] } },

  fieldGroups: [
    { key: 'basic',   label: 'Milestone',  icon: 'flag' },
    { key: 'plan',    label: 'Plan',       icon: 'calendar' },
    { key: 'figures', label: 'Collection', icon: 'dollar-sign' },
  ],

  relatedLists: [
    { list: 'crm_payment', columns: ['payment_number', 'payment_date', 'amount', 'method'] },
    '*',
  ],

  fields: {
    // The owner of its order, else of its contract (`_owner-from-source.ts`,
    // hotcrm#3069). Declared only for `readonly`: nobody writes it by an edit.
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: true,
    }),

    name: Field.text({
      label: 'Milestone',
      group: 'basic',
      required: true,
      maxLength: 120,
      description: 'What the step is, as the contract says it: "Advance 30%", "Go-live", "Year 2".',
    }),

    // The master (hotcrm#2557). Deleting an account deletes its plan, as it
    // did through the contract before.
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
    }),

    // A source (hotcrm#2560): the step plans this order. Picking it fills the
    // account, and the order's contract while the step has none, on the form;
    // on every write `_row-stamp.ts` takes the account from it (refusing a
    // different one) and the order's contract (refusing a different one). An
    // order's plan goes with it (`cascade`), as a contract's does. Nullable
    // and new, so an upgrade only adds the column (no row carries it yet).
    crm_sales_order: Field.lookup('crm_sales_order', {
      label: 'Order',
      group: 'basic',
      // Scoped to the step's account (hotcrm#2753): the picker lists that
      // account's orders, and the order page's Add lists only that account's
      // steps not yet on an order. The order page's New seeds the account
      // with the order (objectstack#37283, carried since 19.0.0-next.3), so
      // the prefilled order is kept; without that seed a `dependsOn` hid it
      // (hotcrm#2560). Picking the order still fills the account, and another
      // account's order is still refused on save (`_row-stamp.ts`).
      dependsOn: ['crm_account'],
      deleteBehavior: 'cascade',
      lookupAutofill: [
        { target: 'crm_account', source: 'crm_account', overwrite: true },
        { target: 'crm_contract', source: 'crm_contract' },
      ],
    }),

    // A source, the other of the two `billing_milestone_source` accepts.
    // Picking it fills the account on the form; on every write
    // `_row-stamp.ts` takes the account from it and refuses a different one.
    // A contract's plan still goes with it (`cascade`), as it did when the
    // contract was the master.
    crm_contract: Field.lookup('crm_contract', {
      label: 'Contract',
      group: 'basic',
      // The order's contract moves it (`sales_order_contract_fill`, hotcrm#2724
      // ruling B): the history says from which contract to which.
      trackHistory: true,
      // Declared, not left implicit: through 6.5.0 this column was the
      // required master and NOT NULL, and an upgrade relaxes it only where the
      // package says it is nullable (a managed upgrade's
      // `relaxInstallDeclaredNotNull`; hotcrm#2557, ruling A on #2583).
      storage: { notNull: false },
      // Scoped to the account (hotcrm#3200), as the order lookup is: the
      // contract page's Add lists only that account's rows with no contract,
      // where it listed every account's. The contract page's New seeds the
      // account with the contract (objectstack#37283), so the prefilled
      // contract is kept. A row whose order is under no contract is still
      // refused this contract on save (`_row-stamp.ts`, `order_outside`).
      dependsOn: ['crm_account'],
      deleteBehavior: 'cascade',
      lookupAutofill: [{ target: 'crm_account', source: 'crm_account', overwrite: true }],
    }),

    planned_amount: Field.currency({
      label: 'Planned Amount',
      group: 'plan',
      required: true,
      min: 0,
    }),

    planned_date: Field.date({
      label: 'Planned Date',
      group: 'plan',
      required: true,
    }),

    // A person's record that the customer signed off (AGENTS.md rule 8): no
    // machine sets it.
    accepted_date: Field.date({
      label: 'Accepted Date',
      group: 'plan',
      description: 'For a step paid on acceptance: the day the customer signed it off.',
    }),

    received_amount: Field.summary({
      label: 'Received',
      group: 'figures',
      scale: 2,
      readonly: true,
      currencyConfig: { currencyMode: 'dynamic' },
      summaryOperations: {
        object: 'crm_payment',
        field: 'amount',
        function: 'sum',
        relationshipField: 'crm_billing_milestone',
      },
    }),

    // Planned minus received, STORED (the 2026-11-26 ruling, hotcrm#2806):
    // the Overdue Payment Plans view filters on it, and a formula is not a
    // stored column the engine can filter. A stored computed field: the engine
    // computes the expression on every write of the step, the summary
    // recompute that moves Received included. A step received above its plan
    // reads below 0, as the formula did, and the view's `> 0` leaves it out.
    open_amount: Field.currency({
      label: 'Open',
      group: 'figures',
      readonly: true,
      expression: F`(has(record.planned_amount) && record.planned_amount != null ? double(record.planned_amount) : 0.0) - (has(record.received_amount) && record.received_amount != null ? double(record.received_amount) : 0.0)`,
    }),

    description: Field.textarea({
      label: 'Notes',
      group: 'basic',
    }),

    // Where the step came from (the maintainer's ruling B1 on hotcrm#2926,
    // 2026-12-02): typed by a person, generated when its order was confirmed
    // (`../flows/sales-order-confirmed-plan-step.flow.ts`), or written by a
    // billing run of another module for what was delivered. This module's own
    // field, so its flows ask it and never read another module's field:
    // `../flows/sales-order-amount-plan-step.flow.ts` leaves a billing-run step
    // as it is when the order's total changes, because its amount is the total
    // of the rows billed on it. Nobody types it. A row from before it existed
    // reads empty and is treated as typed by hand, as it was.
    origin: Field.select({
      label: 'Created From',
      group: 'basic',
      readonly: true,
      options: [
        { label: 'By Hand', value: 'manual', default: true },
        { label: 'Order Confirmation', value: 'order_confirmation' },
        { label: 'Billing Run', value: 'billing' },
      ],
      description: 'How the step was made: by hand, when its order was confirmed, or by a billing run for delivered work.',
    }),
  },

  // A transition gate would let a step through without a source; an invariant
  // is what is meant (AGENTS.md rule 7): a step names its order or its
  // contract. Until hotcrm#2560 it was the contract alone
  // (`billing_milestone_contract`); renamed with the widening, since the old
  // name would say the narrower rule.
  validations: [
    {
      name: 'billing_milestone_source',
      type: 'script',
      severity: 'error',
      message: 'Choose the order or the contract this step belongs to.',
      condition: P`(!has(record.crm_sales_order) || isBlank(record.crm_sales_order)) && (!has(record.crm_contract) || isBlank(record.crm_contract))`,
    },
  ],

  indexes: [
    { fields: ['crm_contract'] },
    { fields: ['crm_sales_order'] },
    { fields: ['crm_account'] },
    { fields: ['planned_date'] },
  ],

  enable: {
    apiEnabled: true,
    // `bulk` (hotcrm#3002, as on the opportunity, hotcrm#2720): Add on the order
    // page's Payment Plans tab links the picked steps in one atomic `POST
    // /api/v1/batch`, which the REST layer refuses 405
    // `OBJECT_API_METHOD_NOT_ALLOWED` on an object without `bulk`; on
    // ObjectStack 19.0.0 the console hides that Add instead. It also turns on
    // the tab's multi-select Delete, and opens the per-object batch routes
    // (`/data/OBJECT/batch`, `createMany`, `updateMany`, `deleteMany`) to API
    // callers. It grants nothing: every row in a batch is still written as the
    // caller, through the same permission set, sharing rule, validation and hook
    // as a single save.
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
  },
});
