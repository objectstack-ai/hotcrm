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
 * - **Total (Tax Incl.)** (`amount`) = quantity × unit price, tax included,
 *   rounded to the cent.
 * - **Tax** = amount ÷ (1 + rate) × rate, rounded to the cent on each line.
 *   The request's Total (Tax Incl.) and Total Tax are the lines' sums, so a
 *   header never rounds again.
 * - **Amount (Tax Excl.)** = Total (Tax Incl.) less Tax, a formula
 *   (hotcrm#3145): the names follow the invoice face.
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
  highlightFields: ['quantity', 'unit_price', 'tax_rate', 'tax', 'amount'],

  fieldGroups: [
    { key: 'line', label: 'Line', icon: 'list' },
  ],

  fields: {
    // The platform's owner, kept and shown on no page (hotcrm#3145), as on
    // the request (`invoice_request.object.ts`).
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: false,
      hidden: true,
    }),

    crm_invoice_request: Field.masterDetail('crm_invoice_request', {
      label: 'Invoice Request',
      group: 'line',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      readonlyWhen: LINE_LOCKED,
      relatedListColumns: ['line_number', 'item_name', 'specification', 'unit', 'quantity', 'unit_price', 'amount_excl_tax', 'tax_rate', 'tax', 'amount'],
    }),

    line_number: Field.number({
      label: 'Line #',
      group: 'line',
      scale: 0,
      readonly: true,
    }),

    item_name: Field.text({
      label: 'Item Name',
      group: 'line',
      required: true,
      maxLength: 300,
      readonlyWhen: LINE_LOCKED,
      description: 'The name printed on the invoice line.',
    }),

    specification: Field.text({
      label: 'Specification / Model',
      group: 'line',
      maxLength: 200,
      readonlyWhen: LINE_LOCKED,
    }),

    // The unit printed on the invoice line, as 套, 个 or 月 (hotcrm#3145).
    unit: Field.text({
      label: 'Unit',
      group: 'line',
      maxLength: 20,
      description: 'The unit printed on the invoice line, for example set, piece or month.',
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

    // Total (Tax Incl.) less Tax (hotcrm#3145), the 金额 the invoice face
    // prints. A formula, never stored, so a line saved before it shows it
    // too. Entry stays the tax-inclusive unit price.
    amount_excl_tax: Field.formula({
      label: 'Amount (Tax Excl.)',
      group: 'line',
      returnType: 'currency',
      scale: 2,
      description: 'Total (Tax Incl.) less Tax.',
      expression: F`double(round(((has(record.amount) && record.amount != null ? double(record.amount) : 0.0) - (has(record.tax) && record.tax != null ? double(record.tax) : 0.0)) * 100.0)) / 100.0`,
    }),

    tax_rate: Field.percent({
      label: 'Tax Rate / Levy Rate',
      group: 'line',
      required: true,
      scale: 2,
      min: 0,
      max: 100,
      readonlyWhen: LINE_LOCKED,
      description: 'The VAT rate of this line, for example 13, 9, 6 or 3.',
    }),

    tax: Field.currency({
      label: 'Tax',
      group: 'line',
      readonly: true,
      description: 'Total (Tax Incl.) ÷ (1 + tax rate) × tax rate, rounded to the cent. Computed when the line is saved.',
      expression: F`double(round(((double(round((has(record.quantity) && record.quantity != null ? double(record.quantity) : 0.0) * (has(record.unit_price) && record.unit_price != null ? double(record.unit_price) : 0.0) * 100.0)) / 100.0) / (1.0 + (has(record.tax_rate) && record.tax_rate != null ? double(record.tax_rate) : 0.0) / 100.0) * ((has(record.tax_rate) && record.tax_rate != null ? double(record.tax_rate) : 0.0) / 100.0)) * 100.0)) / 100.0`,
    }),

    amount: Field.currency({
      label: 'Total (Tax Incl.)',
      group: 'line',
      readonly: true,
      description: 'Quantity × unit price, rounded to the cent. Computed when the line is saved.',
      expression: F`double(round((has(record.quantity) && record.quantity != null ? double(record.quantity) : 0.0) * (has(record.unit_price) && record.unit_price != null ? double(record.unit_price) : 0.0) * 100.0)) / 100.0`,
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
