// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { contractLabel } from './_contract-label';
type Flow = Automation.Flow;

/**
 * A change order took effect (hotcrm#2809, rule 1 of the scope of
 * 2026-12-24): the change approval has no finance level, so once the
 * supplementary agreement is uploaded and the change applies, everyone
 * holding Accounts Receivable (`crm_ar_accountant`) in the change order's
 * organization is told which contract changed and its version, with a link
 * to the change order, where the values before and after stand side by side.
 *
 * A termination sends none (hotcrm#3279): the notice says to check the plan
 * against the contract's new terms, and a termination has none.
 *
 * Inbox only, as the other Accounts Receivable notices (hotcrm#3060,
 * hotcrm#3077). `runAs: 'system'`: the person who uploads the agreement is not
 * one who reads the position roster. It reads the contract for its label and
 * writes nothing but the notice.
 */
export const CONTRACT_CHANGE_APPLIED_NOW = P`has(record.status) && record.status == "applied"
  && (!has(previous.status) || previous.status != "applied")
  && !(has(record.kind) && record.kind == "termination")`;

export const ContractChangeAppliedNoticeFlow: Flow = {
  name: 'contract_change_applied_notice',
  label: 'Change Order Applied Notice',
  description: 'When a change order takes effect on its contract: tell Accounts Receivable which contract changed, with a link to the change order.',
  type: 'record_change',
  status: 'active',
  // Elevated because the person who uploads the agreement does not read the
  // position roster the recipients come from; the run reads the contract for
  // its label and writes nothing but the notice.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start', type: 'start', label: 'Start (change order applied)',
      config: { objectName: 'crm_contract_change', triggerType: 'record-after-update', condition: CONTRACT_CHANGE_APPLIED_NOW },
    },
    {
      id: 'get_contract',
      type: 'get_record',
      label: 'Get Contract',
      config: {
        objectName: 'crm_contract',
        filter: { id: cel`record.crm_contract`, organization_id: cel`record.organization_id` },
        fields: ['id', 'contract_number', 'name'],
        outputVariable: 'contractRecord',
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
    {
      id: 'notify_applied',
      type: 'notify',
      label: 'Notify Accounts Receivable — Applied',
      config: {
        recipients: [cel`has(vars.receivablesHolders) && vars.receivablesHolders != null ? vars.receivablesHolders.map(h, h.user_id) : []`],
        channels: ['inbox'],
        topic: 'contract_change_applied',
        template: 'crm.contract_change_applied',
        templateData: {
          number: cel`has(record.change_number) && record.change_number != null ? string(record.change_number) : ""`,
          contract: contractLabel('vars.contractRecord'),
          version: cel`has(record.version) && record.version != null ? record.version : 0`,
        },
        actionUrl: '/crm_contract_change/{{record.id}}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_contract', type: 'default' },
    { id: 'e2', source: 'get_contract', target: 'get_receivables', type: 'default' },
    { id: 'e3', source: 'get_receivables', target: 'notify_applied', type: 'default' },
    { id: 'e4', source: 'notify_applied', target: 'end', type: 'default' },
  ],
};
