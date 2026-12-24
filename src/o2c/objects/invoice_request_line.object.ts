// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';

/**
 * A line locks with its request: from In Approval on, and for good once the
 * request is approved or cancelled (`invoice_request.object.ts`). A
 * `parent`-scoped `readonlyWhen` is judged against the request's stored
 * status; adding or removing a whole line is refused by
 * `invoice_request_line_lock` (`invoice_request_line.hook.ts`).
 */
const LINE_LOCKED = P`has(parent.status) && parent.status != "draft" && parent.status != "rejected" && parent.status != "withdrawn"`;

/**
 * Invoice Request Line — one line of the invoice sales asks for (hotcrm#3054):
 * the item, its specification, quantity, tax-inclusive unit price and tax
 * rate. One request may carry several rates; finance issues one invoice line
 * per request line.
 *
 * - **Amount** = quantity × unit price, tax included, rounded to the cent.
 * - **Tax** = amount ÷ (1 + rate) × rate, rounded to the cent on each line.
 *   The request's Amount and Tax are the lines' sums, so a header never
 *   rounds again.
 *
 * Both are STORED: the engine computes the expression on every insert and
 * update, as the order line's Total. Tax spells the amount out again: an `F`
 * template quotes an interpolated value as a string literal, so the two
 * expressions cannot share a constant.
 *
 * Copy from Order Lines (`../actions/invoice_request.actions.ts`) fills the
 * item, quantity and unit price from the order's lines; the rate is entered.
 * Access follows the request (`controlled_by_parent`).
 */
export const InvoiceRequestLine = ObjectSchema.create({
  name: 'crm_invoice_request_line',
  label: 'Invoice Request Line',
  pluralLabel: 'Invoice Request Lines',
  icon: 'list',
  color: 'green',
  description: 'One line of an invoice request: item, specification, quantity, unit price and tax rate',

  sharingModel: 'controlled_by_parent',
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },

  // No New on the lines of a request that is not open: the lock would refuse
  // it. A related list's create toolbar evaluates this against the HOST.
  userActions: {
    create: {
      visibleWhen: P`!has(record.status) || record.status == "draft" || record.status == "rejected" || record.status == "withdrawn"`,
    },
  },
  nameField: 'item_name',
  highlightFields: ['quantity', 'unit_price', 'tax_rate', 'amount', 'tax'],

  fieldGroups: [
    { key: 'line', label: 'Line', icon: 'list' },
  ],

  fields: {
    crm_invoice_request: Field.masterDetail('crm_invoice_request', {
      label: 'Invoice Request',
      group: 'line',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      readonlyWhen: LINE_LOCKED,
      relatedListColumns: ['line_number', 'item_name', 'specification', 'quantity', 'unit_price', 'tax_rate', 'amount', 'tax'],
    }),

    line_number: Field.number({
      label: 'Line #',
      group: 'line',
      scale: 0,
      readonly: true,
    }),

    item_name: Field.text({
      label: 'Item',
      group: 'line',
      required: true,
      maxLength: 300,
      readonlyWhen: LINE_LOCKED,
      description: 'The name printed on the invoice line.',
    }),

    specification: Field.text({
      label: 'Specification',
      group: 'line',
      maxLength: 200,
      readonlyWhen: LINE_LOCKED,
    }),

    quantity: Field.number({
      label: 'Quantity',
      group: 'line',
      required: true,
      scale: 2,
      min: 0,
      defaultValue: 1,
      readonlyWhen: LINE_LOCKED,
    }),

    unit_price: Field.currency({
      label: 'Unit Price (Tax Incl.)',
      group: 'line',
      required: true,
      min: 0,
      readonlyWhen: LINE_LOCKED,
    }),

    tax_rate: Field.percent({
      label: 'Tax Rate %',
      group: 'line',
      required: true,
      scale: 2,
      min: 0,
      max: 100,
      readonlyWhen: LINE_LOCKED,
      description: 'The VAT rate of this line, for example 13, 9, 6 or 3.',
    }),

    amount: Field.currency({
      label: 'Amount (Tax Incl.)',
      group: 'line',
      readonly: true,
      description: 'Quantity × unit price, rounded to the cent. Computed when the line is saved.',
      expression: F`double(round((has(record.quantity) && record.quantity != null ? double(record.quantity) : 0.0) * (has(record.unit_price) && record.unit_price != null ? double(record.unit_price) : 0.0) * 100.0)) / 100.0`,
    }),

    tax: Field.currency({
      label: 'Tax',
      group: 'line',
      readonly: true,
      description: 'Amount ÷ (1 + tax rate) × tax rate, rounded to the cent. Computed when the line is saved.',
      expression: F`double(round(((double(round((has(record.quantity) && record.quantity != null ? double(record.quantity) : 0.0) * (has(record.unit_price) && record.unit_price != null ? double(record.unit_price) : 0.0) * 100.0)) / 100.0) / (1.0 + (has(record.tax_rate) && record.tax_rate != null ? double(record.tax_rate) : 0.0) / 100.0) * ((has(record.tax_rate) && record.tax_rate != null ? double(record.tax_rate) : 0.0) / 100.0)) * 100.0)) / 100.0`,
    }),
  },

  indexes: [
    { fields: ['crm_invoice_request'] },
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
