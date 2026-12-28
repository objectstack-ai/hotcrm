// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;

/**
 * An order's status move refreshes the checks on its invoice requests In
 * Approval (hotcrm#3146). A request is submitted only on an order Confirmed
 * or Completed (`invoice_request_quota`, `../objects/invoice_request.hook.ts`);
 * when the order then goes back to Draft, into its own approval, or is
 * cancelled, the request stays In Approval — nothing rejects it
 * automatically, the approver decides — and its page shows the reminder,
 * **Order Check** (Order Not Confirmed, Order Cancelled). Confirmed again, the
 * reminder clears.
 *
 * The flow decides nothing itself: it writes each request's Quota Check
 * empty, the refresh `invoice_request_quota` already answers (as
 * `invoice_request_quota_refresh` and `invoice_quota_refresh` do when the
 * deal's figures move), and the hook reads the order's status and writes the
 * Order Check, with Available to Request and the Quota Check, so the reading
 * lives in the hook alone. A cancelled order's Uninvoiced reads 0, so the
 * same refresh also marks the quota.
 *
 * Shaped like `./sales-order-cancelled-plan-trim.flow.ts`:
 *
 * - A flow on `crm_sales_order`, kept in this module: the order is the app
 *   package's object, which a module may not hook (ADR-0130 R4), and what it
 *   writes is this module's. With the module disabled it is not served.
 * - `runAs: 'system'` (AGENTS.md rule 9): the person who moves an order may
 *   not write the requests on it. It reads the order's requests In Approval
 *   inside the order's organization (rule 10) and writes one column,
 *   `quota_check`, on each, by id.
 * - Each request is guarded (`guarded`): one the engine refuses keeps its
 *   checks and the others are still refreshed.
 */
export const SalesOrderStatusRequestCheckFlow: Flow = {
  name: 'sales_order_status_request_check',
  label: 'Order Status Refreshes Its Invoice Requests',
  description: 'When an order\'s status changes, refresh the Order Check and the Quota Check on its invoice requests In Approval.',
  type: 'record_change',
  status: 'active',
  // Elevated on purpose (see the header): the person moving the order may not
  // write its invoice requests. The write is `quota_check`, on the requests
  // of this order In Approval, found under the organization pin.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (the order\'s status changed)',
      config: {
        objectName: 'crm_sales_order',
        triggerType: 'record-after-update',
        condition: P`has(record.status) && (!has(previous.status) || previous.status != record.status)`,
      },
    },
    {
      id: 'find_requests',
      type: 'get_record',
      label: 'Find the Order\'s Invoice Requests In Approval',
      config: {
        objectName: 'crm_invoice_request',
        // The organization pin (rule 10): the order's own organization.
        filter: { crm_sales_order: cel`record.id`, status: 'in_approval', organization_id: cel`record.organization_id` },
        limit: 500,
        outputVariable: 'orderRequests',
      },
    },
    {
      id: 'loop_requests',
      type: 'loop',
      label: 'For Each Request',
      config: {
        collection: cel`orderRequests`,
        iteratorVariable: 'orderRequest',
        body: guarded('request', {
          nodes: [
            {
              id: 'refresh_request',
              type: 'update_record',
              label: 'Refresh the Request\'s Checks',
              config: {
                objectName: 'crm_invoice_request',
                filter: { id: cel`orderRequest.id` },
                // ⛔ One column, empty: `invoice_request_quota` decides the values.
                fields: { quota_check: null },
              },
            },
          ],
          edges: [],
        }),
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'find_requests', type: 'default' },
    { id: 'e2', source: 'find_requests', target: 'loop_requests', type: 'default' },
    { id: 'e3', source: 'loop_requests', target: 'end', type: 'default' },
  ],
};
