// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel, expression } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * Request Red Reversal — a red reversal request on one issued invoice
 * (hotcrm#3059, part of #3050, section 「子单 8」).
 *
 * The invoice's Request Red Reversal button (`request_red_reversal`,
 * `../actions/invoice.actions.ts`) runs this flow with the reason, the
 * description and the attachment entered in its dialog. It creates a
 * `crm_invoice_reversal` on the invoice, born In Approval: the request's own
 * hooks stamp the requester, the account and the amount and set the invoice
 * Red Reversal In Progress, and its approval starts
 * (`invoice_reversal_approval`). Whole invoice only: the dialog asks for no
 * amount.
 *
 * ## As the person, nothing elevated (AGENTS.md rule 9)
 *
 * `runAs: 'user'`: the invoice is read and the request created with the
 * person's own grants, so a rep reaches only the invoices of the accounts
 * they read, and a person without the create grant is refused by their
 * permission set. The request's own insert rule (`invoice_reversal_open`)
 * still refuses an invoice that is not Issued, on every door.
 *
 * ## The refusals before any write
 *
 *  - the invoice is gone, or the person cannot read it (`refuse_missing`);
 *  - a red reversal of it is already in progress (`refuse_in_progress`);
 *  - it is not Issued: Cancelled or Red Reversed (`refuse_not_issued`).
 */

const STATUS_IS = (value: string) => `has(vars.invoiceRecord) && vars.invoiceRecord != null && has(vars.invoiceRecord.status) && vars.invoiceRecord.status == "${value}"`;

export const InvoiceRequestRedReversalFlow: Flow = {
  name: 'invoice_request_red_reversal',
  label: 'Request Red Reversal',
  description: 'Create a red reversal request on an issued invoice, with the reason, description and attachment entered; its approval starts at once.',
  type: 'autolaunched',
  status: 'active',
  runAs: 'user',
  variables: [
    // The console's flow-action door seeds `recordId`; the rest are the
    // action's params.
    { name: 'recordId', type: 'text', isInput: true, isOutput: false },
    { name: 'reason', type: 'text', isInput: true, isOutput: false, defaultValue: null },
    { name: 'description', type: 'text', isInput: true, isOutput: false, defaultValue: null },
    { name: 'attachment', type: 'file', isInput: true, isOutput: false, defaultValue: null },
    { name: 'reversalId', type: 'text', isInput: false, isOutput: true },
    { name: 'reversalNumber', type: 'text', isInput: false, isOutput: true },
  ],
  nodes: [
    // `config: {}`: the invoice is read below, as the person.
    { id: 'start', type: 'start', label: 'Start', config: {} },
    {
      id: 'get_invoice', type: 'get_record', label: 'Get Invoice',
      config: { objectName: 'crm_invoice', filter: { id: cel`recordId` }, outputVariable: 'invoiceRecord' },
    },
    { id: 'check_invoice', type: 'decision', label: 'Invoice Issued?' },
    {
      id: 'refuse_missing', type: 'end', label: 'Invoice Not Found',
      config: { outcome: 'refused', message: 'This invoice no longer exists, or you cannot open it. No red reversal was requested.' },
    },
    {
      id: 'refuse_in_progress', type: 'end', label: 'Red Reversal Already in Progress',
      config: { outcome: 'refused', message: 'A red reversal of this invoice is already in progress. No new one was requested.' },
    },
    {
      id: 'refuse_not_issued', type: 'end', label: 'Invoice Not Issued',
      config: { outcome: 'refused', message: 'Only an issued invoice can be red-reversed. No red reversal was requested.' },
    },
    {
      // Born In Approval: the request's hooks stamp it and move the invoice,
      // and its approval starts on this insert.
      id: 'create_reversal', type: 'create_record', label: 'Create Red Reversal Request',
      config: {
        objectName: 'crm_invoice_reversal',
        fields: {
          crm_invoice: cel`recordId`,
          reason: cel`reason`,
          description: cel`description`,
          attachment: cel`attachment`,
          status: 'in_approval',
        },
        outputVariable: 'createdReversal',
      },
    },
    {
      id: 'answer', type: 'assignment', label: 'Name the Request',
      config: {
        assignments: {
          reversalId: cel`createdReversal.id`,
          reversalNumber: cel`has(createdReversal.reversal_number) && createdReversal.reversal_number != null ? string(createdReversal.reversal_number) : ""`,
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
    { id: 'e4', source: 'check_invoice', target: 'refuse_in_progress', type: 'conditional', condition: expression(STATUS_IS('red_reversal_in_progress'), 'cel'), label: 'In progress' },
    {
      id: 'e5', source: 'check_invoice', target: 'refuse_not_issued', type: 'conditional', label: 'Not issued',
      condition: expression(`vars.invoiceRecord != null && !(${STATUS_IS('issued')}) && !(${STATUS_IS('red_reversal_in_progress')})`, 'cel'),
    },
    { id: 'e6', source: 'check_invoice', target: 'create_reversal', type: 'conditional', condition: expression(STATUS_IS('issued'), 'cel'), label: 'Issued' },
    { id: 'e7', source: 'create_reversal', target: 'answer', type: 'default' },
    { id: 'e8', source: 'answer', target: 'end', type: 'default' },
  ],
};
