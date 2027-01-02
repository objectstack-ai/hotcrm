// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { INVOICE_REQUEST_HOLDING_STATUSES } from '../objects/_invoice-request-status';
type Flow = Automation.Flow;

/**
 * Order cancelled notice (hotcrm#3278): when a Confirmed order is cancelled,
 * everyone holding Accounts Receivable in the order's organization is told,
 * once each, as `contract_activated_notice` tells them: which order and
 * customer, the reason, who cancelled it, what was received, and the invoice
 * requests still open on it (In Approval, To Invoice, Partly Invoiced).
 * Neither holds the cancel, so finance deals with both. Telling the
 * accountants apart by company is hotcrm#3273.
 *
 * A cancelled Draft tells nobody: the start condition asks that the order WAS
 * Confirmed, which a later edit of the cancelled order does not meet either.
 *
 * A flow on `crm_sales_order`, kept in this module for the reason
 * `./sales-order-cancelled-plan-trim.flow.ts` gives.
 */
export const SalesOrderCancelledNoticeFlow: Flow = {
  name: 'sales_order_cancelled_notice',
  label: 'Order Cancelled Notice',
  description: 'When a Confirmed order is cancelled: tell everyone in Accounts Receivable the reason, who cancelled it, what was received and which invoice requests are still open.',
  type: 'record_change',
  status: 'active',
  // Elevated to read who holds Accounts Receivable (`sys_user_position`), and
  // the order's requests, which the person cancelling may not read. Every read
  // is by id or under the order's organization (rule 10); it writes nothing.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (a Confirmed order became Cancelled)',
      config: {
        objectName: 'crm_sales_order',
        triggerType: 'record-after-update',
        condition: P`has(record.status) && record.status == "cancelled" && has(previous.status) && previous.status == "confirmed"`,
      },
    },
    {
      id: 'get_account',
      type: 'get_record',
      label: 'Get Account',
      config: { objectName: 'crm_account', filter: { id: cel`record.crm_account` }, fields: ['id', 'name'], outputVariable: 'accountRecord' },
    },
    {
      id: 'get_canceller',
      type: 'get_record',
      label: 'Get Who Cancelled It',
      config: {
        objectName: 'sys_user',
        // Nobody matches an empty id: a cancel with no person behind it.
        filter: { id: cel`has(record.updated_by) && record.updated_by != null ? record.updated_by : "none"` },
        fields: ['id', 'name'],
        outputVariable: 'cancellerRecord',
      },
    },
    {
      id: 'find_requests',
      type: 'get_record',
      label: 'Find the Order\'s Open Invoice Requests',
      config: {
        objectName: 'crm_invoice_request',
        filter: { crm_sales_order: cel`record.id`, status: { $in: [...INVOICE_REQUEST_HOLDING_STATUSES] }, organization_id: cel`record.organization_id` },
        fields: ['id', 'request_number'],
        limit: 200,
        outputVariable: 'openRequests',
      },
    },
    {
      id: 'get_receivables',
      type: 'get_record',
      label: 'Get Accounts Receivable',
      config: {
        objectName: 'sys_user_position',
        filter: { position: 'crm_ar_accountant', organization_id: cel`record.organization_id` },
        fields: ['id', 'user_id'],
        limit: 200,
        outputVariable: 'receivablesHolders',
      },
    },
    // A notice to nobody is a failed run, so an install with no accountant ends here.
    { id: 'check_receivables', type: 'decision', label: 'Anyone in Accounts Receivable?' },
    {
      id: 'notify_cancelled',
      type: 'notify',
      label: 'Notify Accounts Receivable — Order Cancelled',
      config: {
        recipients: [cel`has(vars.receivablesHolders) && vars.receivablesHolders != null ? vars.receivablesHolders.map(h, h.user_id) : []`],
        channels: ['inbox'],
        topic: 'sales_order_cancelled',
        template: 'crm.sales_order_cancelled',
        // A notice missing a value is not sent (#2451), so none is left empty.
        templateData: {
          order: cel`(has(record.order_number) && record.order_number != null ? string(record.order_number) : "")
            + (has(record.name) && record.name != null ? " · " + string(record.name) : "")`,
          customer: cel`has(vars.accountRecord) && vars.accountRecord != null && has(vars.accountRecord.name) && vars.accountRecord.name != null ? vars.accountRecord.name : "-"`,
          reason: cel`has(record.cancel_reason) && !isBlank(record.cancel_reason) ? record.cancel_reason : "-"`,
          canceller: cel`has(vars.cancellerRecord) && vars.cancellerRecord != null && has(vars.cancellerRecord.name) && vars.cancellerRecord.name != null ? vars.cancellerRecord.name : "HotCRM"`,
          received: cel`has(record.received_amount) && record.received_amount != null ? double(record.received_amount) : 0.0`,
          // How many, and their numbers: "0", or "2 (IR-0001, IR-0002)".
          requests: cel`has(vars.openRequests) && vars.openRequests != null && size(vars.openRequests) > 0
            ? string(size(vars.openRequests)) + " (" + joinNonEmpty(vars.openRequests.map(r, r.request_number), ", ") + ")" : "0"`,
        },
        actionUrl: '/crm_sales_order/{{record.id}}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_account', type: 'default' },
    { id: 'e_account', source: 'get_account', target: 'get_canceller', type: 'default' },
    { id: 'e_canceller', source: 'get_canceller', target: 'find_requests', type: 'default' },
    { id: 'e_requests', source: 'find_requests', target: 'get_receivables', type: 'default' },
    { id: 'e_receivables', source: 'get_receivables', target: 'check_receivables', type: 'default' },
    {
      id: 'e_someone', source: 'check_receivables', target: 'notify_cancelled', type: 'conditional', label: 'Someone to tell',
      condition: P`has(vars.receivablesHolders) && vars.receivablesHolders != null && size(vars.receivablesHolders) > 0`,
    },
    {
      id: 'e_nobody', source: 'check_receivables', target: 'end', type: 'conditional', label: 'Nobody to tell',
      condition: P`!has(vars.receivablesHolders) || vars.receivablesHolders == null || size(vars.receivablesHolders) == 0`,
    },
    { id: 'e_end', source: 'notify_cancelled', target: 'end', type: 'default' },
  ],
};
