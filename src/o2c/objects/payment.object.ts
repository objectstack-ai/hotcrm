// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';

/**
 * Payment — money an account paid (REQ-0007, plan *The data model*; under the
 * account since REQ-0010, hotcrm#2557): against an order (hotcrm#2560) or a
 * contract and the plan step it collects, or against nothing yet — a deposit
 * that matches no order names only the account.
 *
 * Invoices and payments run in parallel (the 2026-11-26 ruling, hotcrm#2806):
 * a payment names no invoice, and neither is set against the other. The
 * order and the contract sum each on its own, as Invoiced and Received. One
 * receipt split across several orders is one row per order, the split noted
 * in the row's description; there is no bank reference field.
 *
 * Sales does not record payments: a figure sales sees is always one finance
 * wrote, so a commission plan built on collections never reads a number the
 * rep typed.
 */
export const Payment = ObjectSchema.create({
  name: 'crm_payment',
  label: 'Payment',
  pluralLabel: 'Payments',
  icon: 'banknote',
  color: 'green',
  description: 'Money an account paid: against a payment plan, an order, a contract, or none of them yet',

  // Whoever reads the account reads its payments; finance writes them, with
  // read on the account as the master-side question (see `crm_invoice`).
  sharingModel: 'controlled_by_parent',
  // The company the money belongs to is that of the invoice, the plan step,
  // the order or the contract it pays (hotcrm#3067), never of the customer.
  owningCompany: { inheritFrom: ['crm_invoice', 'crm_billing_milestone', 'crm_sales_order', 'crm_contract'] },
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  // Change Owner is off (hotcrm#3069): the owner is that of the order, the contract or the customer,
  // given and kept by `_owner-from-source.ts` and
  // `../flows/owner-follows-source.flow.ts`. Change the owner there.
  userActions: { transfer: false },
  nameField: 'payment_number',
  highlightFields: ['payment_date', 'amount', 'method', 'crm_billing_milestone'],

  fieldGroups: [
    { key: 'basic',  label: 'Payment', icon: 'banknote' },
    { key: 'source', label: 'Source',  icon: 'refresh-ccw', collapse: 'collapsed' },
  ],

  fields: {
    // The owner of its order, else of its contract, else of the customer
    // (`_owner-from-source.ts`, hotcrm#3069). Declared only for `readonly`:
    // nobody writes it by an edit.
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: true,
    }),

    payment_number: Field.autonumber({
      label: 'Payment Number',
      group: 'basic',
      format: 'PAY-{00000}',
    }),

    // The master (hotcrm#2557). An account with payments cannot be deleted,
    // as an account with invoices cannot.
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'restrict',
    }),

    // An optional source (hotcrm#2560): the order the money was received for.
    // Filled from the plan step when the payment names none (`_row-stamp.ts`),
    // so the order's Received counts what its steps count. Picking it fills the account, and the order's contract
    // while the payment has none; a different account or contract is refused.
    // An order with payments cannot be deleted (`restrict`, as a contract with
    // payments cannot). Nullable and new: an upgrade only adds the column.
    crm_sales_order: Field.lookup('crm_sales_order', {
      label: 'Order',
      group: 'basic',
      // Scoped to the payment's account (hotcrm#2909, as the plan step's and
      // the invoice's order lookups, hotcrm#2753): the picker lists that
      // account's orders, and the order page's Add lists only that account's
      // payments not yet on an order. The order page's New seeds the account
      // with the order (objectstack#37283, carried since 19.0.0-next.3), so
      // the prefilled order is kept; without that seed a `dependsOn` hid it
      // (hotcrm#2560). Picking the order still fills the account, and another
      // account's order is still refused on save.
      dependsOn: ['crm_account'],
      deleteBehavior: 'restrict',
      lookupAutofill: [
        { target: 'crm_account', source: 'crm_account', overwrite: true },
        { target: 'crm_contract', source: 'crm_contract' },
      ],
    }),

    // An optional source, filled from the plan step when the payment names
    // none (`_row-stamp.ts`), so the contract's Received counts what its steps
    // count. Picking it fills the
    // account on the form. A contract with payments cannot be deleted
    // (`restrict`, as when it was the master).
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
      deleteBehavior: 'restrict',
      lookupAutofill: [{ target: 'crm_account', source: 'crm_account', overwrite: true }],
    }),

    // Hidden, not deleted (the 2026-11-26 ruling, hotcrm#2806): a payment
    // names no invoice any more, so the form, the record page and the import
    // leave it out. The column and what earlier rows hold stay, for a later
    // ERP sync; a row that still names an invoice through the API is held to
    // the invoice's account (`payment_plan_step_stamp`).
    crm_invoice: Field.lookup('crm_invoice', {
      label: 'Invoice',
      group: 'basic',
      hidden: true,
      // No Payments list on the invoice's page either: a New there would
      // write the hidden link (hotcrm#2806).
      relatedList: false,
      dependsOn: ['crm_account'],
    }),

    // The plan step the money collects; the step's Received sums it. Picking
    // it fills the order and the contract when the payment names neither
    // (`_row-stamp.ts`). One of another account is refused on save
    // (`payment_plan_step_stamp`).
    crm_billing_milestone: Field.lookup('crm_billing_milestone', {
      label: 'Payment Plan',
      group: 'basic',
      // Scoped to the payment's account (hotcrm#2909): the picker lists that
      // account's steps, and the payment plan page's Add lists only that
      // account's payments not yet on a step. Without it the plan page's New
      // hid the step it prefilled and cleared it when the account was picked
      // (hotcrm#2755); since objectstack#37283 (carried since 19.0.0-next.3)
      // that New seeds the account with the step, so the step is kept and
      // saved. The pick still fills the account.
      dependsOn: ['crm_account'],
      lookupAutofill: [{ target: 'crm_account', source: 'crm_account', overwrite: true }],
    }),

    payment_date: Field.date({
      label: 'Payment Date',
      group: 'basic',
      required: true,
    }),

    // More than 0 (`payment_amount_above_zero` below, hotcrm#2830): the spec
    // has no exclusive bound, so `min: 0` refuses a negative amount and the
    // rule refuses 0.
    amount: Field.currency({
      label: 'Amount',
      group: 'basic',
      required: true,
      min: 0,
    }),

    // The methods every market shares (plan decision 7, ruled B under
    // "global customers first", 2026-11-14): a bill and its maturity date are
    // a customer's own shape, added in its own repository.
    method: Field.select({
      label: 'Method',
      group: 'basic',
      options: [
        { label: 'Bank Transfer', value: 'bank_transfer', default: true },
        { label: 'Other', value: 'other' },
      ],
      required: true,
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
    }),

    erp_ref: Field.text({
      label: 'ERP Reference',
      group: 'source',
      maxLength: 120,
      // Each company's ERP numbers its own (hotcrm#3067), as on the invoice.
      unique: 'company',
      description: 'The receipt\'s key in finance\'s own system. Importing a row with the same reference updates this payment of the same company.',
    }),

    synced_at: Field.datetime({
      label: 'Synced At',
      group: 'source',
      readonly: true,
    }),
  },

  validations: [
    {
      // An invariant (AGENTS.md rule 7, hotcrm#2830): a payment is money
      // received, so 0 is no payment. A row stored with 0 before this rule is
      // refused on its next save until its amount is corrected.
      name: 'payment_amount_above_zero',
      type: 'script',
      severity: 'error',
      message: 'A payment\'s Amount must be more than 0.',
      condition: P`has(record.amount) && record.amount != null && double(record.amount) <= 0.0`,
    },
  ],

  indexes: [
    { fields: ['crm_contract'] },
    { fields: ['crm_sales_order'] },
    { fields: ['crm_account'] },
    { fields: ['crm_invoice'] },
    { fields: ['crm_billing_milestone'] },
    { fields: ['payment_date'] },
  ],

  enable: {
    apiEnabled: true,
    // `bulk` (hotcrm#3002, as on the opportunity, hotcrm#2720): Add on the order
    // page's and the payment plan page's Payments tabs links the picked payments
    // in one atomic `POST /api/v1/batch`, which the REST layer refuses 405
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
