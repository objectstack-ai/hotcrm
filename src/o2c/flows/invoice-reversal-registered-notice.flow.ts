// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * Red reversal registered (hotcrm#3077, part of #3050; as the invoice's own
 * `invoice_registered_notice` of #3060): when finance registers the red
 * invoice with Register Red Reversal, the red reversal request becomes
 * Registered and its requester is told, with the request's number, the
 * original invoice's and the red invoice's: the original invoice is now Red
 * Reversed and no longer counts as invoiced.
 *
 * Only the save that makes the request Registered starts the flow; a request
 * is Registered once (the state machine has no way out of it).
 *
 * Elevated: Register Red Reversal writes the request as the system (its
 * script body runs so), which carries no user to read the invoice as. The
 * flow reads the one invoice the request names, by id and in the request's
 * organization, and writes nothing; the notice goes to that request's
 * requester only.
 */
export const INVOICE_REVERSAL_REGISTERED_NOW = P`has(record.status) && record.status == "registered"
  && (!has(previous.status) || previous.status != "registered")`;

export const InvoiceReversalRegisteredNoticeFlow: Flow = {
  name: 'invoice_reversal_registered_notice',
  label: 'Red Reversal Registered Notice',
  description: 'When finance registers the red invoice of a red reversal request: tell the person who requested it that the original invoice is red-reversed.',
  type: 'record_change',
  status: 'active',
  // Elevated: Register Red Reversal writes the request as the system (its
  // script body runs so), so the run carries no user to read the invoice as.
  // It reads the one invoice the request names, by id, and writes nothing.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (red reversal registered)',
      config: { objectName: 'crm_invoice_reversal', triggerType: 'record-after-update', condition: INVOICE_REVERSAL_REGISTERED_NOW },
    },
    {
      id: 'get_invoice',
      type: 'get_record',
      label: 'Get Invoice',
      config: {
        objectName: 'crm_invoice',
        filter: { id: cel`record.crm_invoice`, organization_id: cel`record.organization_id` },
        fields: ['id', 'invoice_number', 'red_invoice_number'],
        outputVariable: 'invoiceRecord',
      },
    },
    {
      id: 'notify_requester',
      type: 'notify',
      label: 'Notify Requester — Red Reversal Registered',
      config: {
        recipients: [cel`has(record.requested_by) ? record.requested_by : null`],
        channels: ['inbox'],
        topic: 'invoice_reversal_registered',
        template: 'crm.invoice_reversal_registered',
        templateData: {
          number: cel`has(record.reversal_number) ? record.reversal_number : ""`,
          invoice: cel`has(vars.invoiceRecord) && vars.invoiceRecord != null && has(vars.invoiceRecord.invoice_number) ? vars.invoiceRecord.invoice_number : ""`,
          red_invoice: cel`has(vars.invoiceRecord) && vars.invoiceRecord != null && has(vars.invoiceRecord.red_invoice_number) && vars.invoiceRecord.red_invoice_number != null ? vars.invoiceRecord.red_invoice_number : ""`,
        },
        actionUrl: '/crm_invoice_reversal/{{record.id}}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_invoice', type: 'default' },
    { id: 'e_invoice', source: 'get_invoice', target: 'notify_requester', type: 'default' },
    { id: 'e_end', source: 'notify_requester', target: 'end', type: 'default' },
  ],
};
