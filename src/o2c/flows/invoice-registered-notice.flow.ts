// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { REQUESTER_AND_OWNER } from './invoice-request-approval.flow';
type Flow = Automation.Flow;

/**
 * Invoice registered (hotcrm#3060, the parent's 「子单 9」: 登记发票完成 →
 * 通知申请人): when finance registers an issued invoice against an invoice
 * request, the requester is told (and the owner, when its order has changed
 * hands since: hotcrm#3288), with the invoice's number and the
 * request's. Each invoice registered is one notice, so a request split into
 * two invoices tells the requester twice.
 *
 * "Registered against a request" is the invoice's own **Invoice Request**
 * field, written by Register Invoice (`register_invoice`) and by an entry or
 * import that names the request; an invoice that names none (finance's
 * direct entry of an invoice from before requests) tells nobody. A voided
 * invoice tells nobody either: only an insert that is issued starts the flow.
 *
 * Elevated: Register Invoice writes the invoice as the system (its body runs
 * so), which carries no user to read the request as. The flow reads the one
 * request the invoice names, by id, and writes nothing.
 */
export const INVOICE_REGISTERED_NOW = P`has(record.status) && record.status == "issued"
  && has(record.crm_invoice_request) && record.crm_invoice_request != null && record.crm_invoice_request != ""`;

export const InvoiceRegisteredNoticeFlow: Flow = {
  name: 'invoice_registered_notice',
  label: 'Invoice Registered Notice',
  description: 'When finance registers an issued invoice against an invoice request: tell the person who requested it, and its owner when that is somebody else.',
  type: 'record_change',
  status: 'active',
  // Elevated: Register Invoice writes the invoice as the system (its script
  // body runs so), so the run carries no user to read the request as. It
  // reads the one request the invoice names, by id, and writes nothing; the
  // notice goes to that request's requester and owner only.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (invoice registered against a request)',
      config: { objectName: 'crm_invoice', triggerType: 'record-after-create', condition: INVOICE_REGISTERED_NOW },
    },
    {
      id: 'get_request',
      type: 'get_record',
      label: 'Get Invoice Request',
      config: {
        objectName: 'crm_invoice_request',
        filter: { id: cel`record.crm_invoice_request` },
        fields: ['id', 'request_number', 'requested_by', 'owner_id'],
        outputVariable: 'requestRecord',
      },
    },
    {
      id: 'notify_requester',
      type: 'notify',
      label: 'Notify Requester — Invoice Registered',
      config: {
        recipients: [REQUESTER_AND_OWNER],
        channels: ['inbox'],
        topic: 'invoice_registered',
        template: 'crm.invoice_registered',
        templateData: {
          invoice: cel`has(record.invoice_number) ? record.invoice_number : ""`,
          number: cel`has(vars.requestRecord) && vars.requestRecord != null && has(vars.requestRecord.request_number) ? vars.requestRecord.request_number : ""`,
        },
        actionUrl: '/crm_invoice/{{record.id}}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_request', type: 'default' },
    { id: 'e_request', source: 'get_request', target: 'notify_requester', type: 'default' },
    { id: 'e_end', source: 'notify_requester', target: 'end', type: 'default' },
  ],
};
