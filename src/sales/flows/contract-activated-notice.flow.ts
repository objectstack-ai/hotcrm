// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { contractLabel } from './_contract-label';
type Flow = Automation.Flow;

/**
 * Contract activated notice (hotcrm#3088, Contracts 4 of #3084).
 *
 * A contract enters Activated when the signed copy is uploaded on an approved
 * contract (`contract_approval_status`, `../objects/contract.hook.ts`), or by
 * an administrator's Set Status. Either way this tells two kinds of people,
 * each once, with a link to the contract:
 *
 * - the person who submitted it for approval (Submitted By), whose contract
 *   it is — told even when they uploaded the copy themselves, because the
 *   activation is the hook's doing, not a button they read a result from;
 * - everyone holding Accounts Receivable (`crm_ar_accountant`) in the
 *   contract's organization, who invoice it. They read every contract
 *   (`ar_accountant`), so the link opens.
 *
 * A contract never submitted (an administrator's Set Status on one with no
 * Submitted By) tells Accounts Receivable only. Inbox only, as the invoice
 * request's notices to Accounts Receivable.
 *
 * ## Exactly once per activation
 *
 * The start condition tests the transition, guarded fail-closed on
 * `previous`, as `billing_handoff_contract_activated` does on the same event:
 * a later edit of an activated contract re-fires nothing.
 */
export const CONTRACT_ACTIVATED_NOW = P`has(record.status) && record.status == "activated"
  && has(previous.status) && previous.status != "activated"`;

export const ContractActivatedNoticeFlow: Flow = {
  name: 'contract_activated_notice',
  label: 'Contract Activated Notice',
  description: 'When a contract is activated: tell the person who submitted it for approval and everyone in Accounts Receivable, with a link to the contract.',
  type: 'record_change',
  status: 'active',
  // Elevated to read who holds Accounts Receivable (`sys_user_position`),
  // which the person whose save activated the contract may not read. The
  // flow writes nothing but the notice; the people it tells are read off the
  // contract and the positions, never from the run's identity.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start', type: 'start', label: 'Start (contract activated)',
      config: { objectName: 'crm_contract', triggerType: 'record-after-update', condition: CONTRACT_ACTIVATED_NOW },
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
    {
      id: 'notify_activated',
      type: 'notify',
      label: 'Notify Submitter and Accounts Receivable — Activated',
      config: {
        recipients: [
          cel`has(record.submitted_by) && record.submitted_by != null ? record.submitted_by : null`,
          cel`has(vars.receivablesHolders) && vars.receivablesHolders != null ? vars.receivablesHolders.map(h, h.user_id) : []`,
        ],
        channels: ['inbox'],
        topic: 'contract_activated',
        template: 'crm.contract_activated',
        templateData: { contract: contractLabel('record') },
        actionUrl: '/crm_contract/{{record.id}}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_receivables', type: 'default' },
    { id: 'e_receivables', source: 'get_receivables', target: 'notify_activated', type: 'default' },
    { id: 'e_end', source: 'notify_activated', target: 'end', type: 'default' },
  ],
};
