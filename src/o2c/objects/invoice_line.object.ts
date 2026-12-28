// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';

/**
 * Invoice Line — the amount and tax an invoice carries at one tax rate
 * (hotcrm#3057, part of #3050; the maintainer 2026-12-23: 「登记发票时带出申请的分税率明细」).
 * One line per rate: an invoice issued at 13 % and 6 % carries two.
 *
 * - **Register Invoice** (`../actions/invoice_request.actions.ts`) fills
 *   them from the request: per rate, what the request's lines ask for less
 *   what the invoices already registered against it carry at that rate.
 *   Finance then adjusts them to what was actually issued.
 * - **Total (Tax Incl.)** (`amount`) is tax included, as on the request's
 *   lines, and **Amount (Tax Excl.)** is it less the Tax (hotcrm#3145). **Tax** is what
 *   the invoice prints; left empty it is Amount ÷ (1 + rate) × rate, rounded
 *   to the cent (`invoice_line_tax`, `invoice_line.hook.ts`), and finance may
 *   type the printed figure when the tax platform rounded otherwise. A
 *   computed Tax follows a later change of the amount or the rate; a typed
 *   one is kept, and the save warns (`tax_differs_from_computed`, hotcrm#3137).
 * - The invoice's **Total (Tax Incl.)** follows its lines' sum once it has
 *   any, and its **Total Tax** is their tax summed (`invoice.object.ts`). A line that would take
 *   a registered invoice above its request's Not Yet Registered amount is
 *   refused (`invoice_line_cap`).
 *
 * Access follows the invoice (`controlled_by_parent`), and so the account.
 */
export const InvoiceLine = ObjectSchema.create({
  name: 'crm_invoice_line',
  label: 'Invoice Line',
  pluralLabel: 'Invoice Lines',
  icon: 'list',
  color: 'green',
  description: 'The amount and tax an invoice carries at one tax rate',

  sharingModel: 'controlled_by_parent',
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  // Named by its rate with the percent sign, `13%` (hotcrm#3142): named by
  // the bare `tax_rate` the save toast read 「“13”已更新」. A stored title, as
  // `crm_forecast.display_title` is (ADR-0079): the engine writes it on every
  // insert and update, so search and sort read a real column.
  nameField: 'line_title',
  highlightFields: ['tax_rate', 'amount_excl_tax', 'tax', 'amount'],

  fieldGroups: [
    { key: 'line', label: 'Line', icon: 'list' },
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

    crm_invoice: Field.masterDetail('crm_invoice', {
      label: 'Invoice',
      group: 'line',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      relatedListColumns: ['tax_rate', 'amount_excl_tax', 'tax', 'amount'],
    }),

    tax_rate: Field.percent({
      label: 'Tax Rate / Levy Rate',
      group: 'line',
      required: true,
      scale: 2,
      min: 0,
      max: 100,
      description: 'The VAT rate of this line, for example 13, 9, 6 or 3.',
    }),

    // The line's name (see `nameField`). Written by the engine from the rate;
    // `readonly` keeps it off the forms, and a value a client sends never stands.
    line_title: Field.text({
      label: 'Line',
      group: 'line',
      readonly: true,
      expression: F`has(record.tax_rate) && record.tax_rate != null ? string(record.tax_rate) + "%" : ""`,
    }),

    // Total (Tax Incl.) less Tax (hotcrm#3145), the 金额 the invoice face
    // prints at this rate. A formula, never stored, so a line saved before
    // it shows it too.
    amount_excl_tax: Field.formula({
      label: 'Amount (Tax Excl.)',
      group: 'line',
      returnType: 'currency',
      scale: 2,
      description: 'Total (Tax Incl.) less Tax.',
      expression: F`double(round(((has(record.amount) && record.amount != null ? double(record.amount) : 0.0) - (has(record.tax) && record.tax != null ? double(record.tax) : 0.0)) * 100.0)) / 100.0`,
    }),

    tax: Field.currency({
      label: 'Tax',
      group: 'line',
      min: 0,
      description: 'The tax printed on the invoice at this rate. Left empty, it is Total (Tax Incl.) ÷ (1 + rate) × rate, rounded to the cent, and it follows a later change of the amount or the rate unless it was typed by hand.',
    }),

    amount: Field.currency({
      label: 'Total (Tax Incl.)',
      group: 'line',
      required: true,
      min: 0,
      description: 'What the invoice carries at this rate, tax included.',
    }),
  },

  indexes: [
    { fields: ['crm_invoice'] },
  ],

  enable: {
    trackHistory: true,
    apiEnabled: true,
    // `bulk`: the invoice's form saves the invoice and its lines in one
    // `POST /api/v1/batch` (its Lines group), as the request's form does.
    apiMethods: ['get', 'list', 'create', 'update', 'delete', 'bulk'],
  },

  // Predicates are TOTAL (AGENTS.md, #630): every `record.x` and
  // `previous.x` read is `has()`-guarded.
  validations: [
    {
      // A warning, never a refusal (AGENTS.md rule 8): the Tax finance typed
      // is the printed figure and is kept by `invoice_line_tax`; when the
      // amount or the rate then changes, the save asks for a check of it
      // (hotcrm#3137). A computed Tax has followed them already, so it does
      // not warn. Same formula and rounding as the hook, in cents.
      name: 'tax_differs_from_computed',
      type: 'script',
      severity: 'warning',
      message: 'Saved. The amount or the tax rate changed and the Tax was kept, because it was entered by hand. Check that the Tax is still the figure on the invoice.',
      condition: P`previous != null && has(record.tax) && record.tax != null && has(record.amount) && record.amount != null && has(record.tax_rate) && record.tax_rate != null && ((has(previous.amount) && previous.amount != null && double(previous.amount) != double(record.amount)) || (has(previous.tax_rate) && previous.tax_rate != null && double(previous.tax_rate) != double(record.tax_rate))) && round(double(record.tax) * 100.0) != round(double(record.amount) * double(record.tax_rate) * 100.0 / (100.0 + double(record.tax_rate)))`,
    },
  ],
});
