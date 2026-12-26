// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * Void — register the void of an issued paper invoice (hotcrm#3141, the
 * rules the maintainer agreed on 2026-12-25).
 *
 * The invoice's Void button (`void_invoice`, `../actions/invoice.actions.ts`)
 * runs this flow with what its dialog takes: the void reason, the void date,
 * that every copy is recovered, and, for the Finance Controller registering
 * it in the month after the issue month, the late registration reason and
 * the confirmation that the invoice was voided for tax in its issue month.
 * No approval. The flow sets the invoice Cancelled with them in one save.
 *
 * ## As the person, nothing elevated (AGENTS.md rule 9)
 *
 * `runAs: 'user'`: the save is the person's, so it meets every rule a typed
 * edit or an imported row meets, in one place: the invoice's validations (the
 * void date in the issue month, between the issue date and today; every copy
 * recovered; no e-invoice) and `invoice_void_guard` (`../objects/invoice.hook.ts`:
 * who registers it, and when). Cancelled, the invoice no longer counts as
 * invoiced, and its order's and contract's Uninvoiced is restored.
 *
 * ## The refusals before any write
 *
 *  - the invoice is gone, or the person cannot read it (`refuse_missing`);
 *  - it is not Issued (`refuse_not_issued`);
 *  - it is an e-invoice (`refuse_e_invoice`), which is only red-reversed.
 */

const INVOICE = 'has(vars.invoiceRecord) && vars.invoiceRecord != null';
const ISSUED = `${INVOICE} && has(vars.invoiceRecord.status) && vars.invoiceRecord.status == "issued"`;
const E_INVOICE = `${INVOICE} && has(vars.invoiceRecord.invoice_medium) && vars.invoiceRecord.invoice_medium == "e_invoice"`;

export const InvoiceVoidFlow: Flow = {
  name: 'invoice_void',
  label: 'Void Invoice',
  description: 'Void an issued paper invoice with the reason, the void date and every copy recovered entered; no approval.',
  type: 'autolaunched',
  status: 'active',
  runAs: 'user',
  variables: [
    // The console's flow-action door seeds `recordId`; the rest are the
    // action's params.
    { name: 'recordId', type: 'text', isInput: true, isOutput: false },
    { name: 'void_reason', type: 'text', isInput: true, isOutput: false, defaultValue: null },
    { name: 'void_date', type: 'date', isInput: true, isOutput: false, defaultValue: null },
    { name: 'copies_recovered', type: 'boolean', isInput: true, isOutput: false, defaultValue: false },
    { name: 'void_late_reason', type: 'text', isInput: true, isOutput: false, defaultValue: null },
    { name: 'void_tax_confirmed', type: 'boolean', isInput: true, isOutput: false, defaultValue: false },
  ],
  nodes: [
    // `config: {}`: the invoice is read below, as the person.
    { id: 'start', type: 'start', label: 'Start', config: {} },
    {
      id: 'get_invoice', type: 'get_record', label: 'Get Invoice',
      config: { objectName: 'crm_invoice', filter: { id: cel`recordId` }, outputVariable: 'invoiceRecord' },
    },
    { id: 'check_invoice', type: 'decision', label: 'Issued Paper Invoice?' },
    {
      id: 'refuse_missing', type: 'end', label: 'Invoice Not Found',
      config: { outcome: 'refused', message: 'This invoice no longer exists, or you cannot open it. Nothing was voided.' },
    },
    {
      id: 'refuse_not_issued', type: 'end', label: 'Invoice Not Issued',
      config: { outcome: 'refused', message: 'Only an issued invoice can be voided. Nothing was voided.' },
    },
    {
      id: 'refuse_e_invoice', type: 'end', label: 'E-Invoice',
      config: { outcome: 'refused', message: 'A fully digital e-invoice cannot be voided. Request a red-letter reversal instead.' },
    },
    {
      id: 'void_invoice', type: 'update_record', label: 'Void the Invoice',
      config: {
        objectName: 'crm_invoice',
        filter: { id: cel`recordId` },
        fields: {
          status: 'cancelled',
          void_reason: cel`void_reason`,
          void_date: cel`void_date`,
          copies_recovered: cel`copies_recovered`,
          void_late_reason: cel`void_late_reason`,
          void_tax_confirmed: cel`void_tax_confirmed`,
        },
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_invoice', type: 'default' },
    { id: 'e2', source: 'get_invoice', target: 'check_invoice', type: 'default' },
    // `get_invoice` binds `invoiceRecord` on every path (the row or `null`).
    { id: 'e3', source: 'check_invoice', target: 'refuse_missing', type: 'conditional', condition: P`vars.invoiceRecord == null`, label: 'Not found' },
    { id: 'e4', source: 'check_invoice', target: 'refuse_not_issued', type: 'conditional', condition: expression(`${INVOICE} && !(${ISSUED})`, 'cel'), label: 'Not issued' },
    { id: 'e5', source: 'check_invoice', target: 'refuse_e_invoice', type: 'conditional', condition: expression(`${ISSUED} && ${E_INVOICE}`, 'cel'), label: 'E-invoice' },
    { id: 'e6', source: 'check_invoice', target: 'void_invoice', type: 'conditional', condition: expression(`${ISSUED} && !(${E_INVOICE})`, 'cel'), label: 'Issued paper' },
    { id: 'e7', source: 'void_invoice', target: 'end', type: 'default' },
  ],
};
