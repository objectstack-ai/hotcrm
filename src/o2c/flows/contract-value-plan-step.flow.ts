// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { contractLabel } from '../../sales/flows/_contract-label';
type Flow = Automation.Flow;

/**
 * The payment plan follows a changed contract value, as far as it safely can
 * (hotcrm#3094, Contracts 7 of #3084): when a change order
 * (`crm_contract_change`) takes effect and moves its contract's value,
 *
 * - and the contract's own plan has exactly one step and nothing has been
 *   received on it, that step's Planned Amount becomes the new value;
 * - otherwise the plan is the rep's: the contract's owner is told, in the
 *   inbox, to adjust it by hand. That is several steps, a step with money
 *   received, a step written by a billing run (its amount is what was billed
 *   on it, the rule `./sales-order-amount-plan-step.flow.ts` keeps), and a new
 *   value of 0, which on a framework agreement means no ceiling
 *   (hotcrm#3089) rather than nothing to collect.
 *
 * **The contract's own plan** is the steps that name the contract and no
 * order. An order's steps carry its contract too (`_row-stamp.ts`), but they
 * plan the order, follow the order's Total Price, and are not the contract
 * value's: a framework agreement's ceiling changing says nothing about what
 * each order under it owes. A contract with no plan of its own is left alone
 * and nobody is told.
 *
 * It starts on the change order, not on the contract: Change on the contract
 * itself (hotcrm#2804) does not re-plan the payments, as its manual says, and
 * only an applied change order is a change this follows.
 *
 * Shaped like the order's flow (see its header): a flow on the app package's
 * change order, kept in this module because the plan is this module's; the
 * contract read back as stored, after the change wrote it; `runAs: 'system'` with the organization pin
 * (AGENTS.md rules 9 and 10), because the person whose upload applies the
 * change may not write plans. The one write is `planned_amount` on the lone
 * step, by id. The flow runs once the contract's write has committed.
 */
export const ContractValuePlanStepFlow: Flow = {
  name: 'contract_value_plan_step',
  label: 'Payment Plan Follows the Contract Value',
  description: "When a change order takes effect and moves its contract's value: a lone payment plan step of the contract with nothing received takes the new value; otherwise the contract's owner is told to adjust the plan by hand.",
  type: 'record_change',
  status: 'active',
  // Elevated on purpose (see the header): the person whose upload applies the
  // change may not write payment plans, and the plan must still follow. The
  // write is the lone step's Planned Amount, found under the organization pin.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (a change order moving the value took effect)',
      config: {
        objectName: 'crm_contract_change',
        triggerType: 'record-after-update',
        // Applied now, and the Value After Change is not the Value Before.
        condition: P`has(record.status) && record.status == "applied"
          && (!has(previous.status) || previous.status != "applied")
          && (has(record.approval_amount) && record.approval_amount != null ? double(record.approval_amount) : 0.0)
            != (has(record.old_value) && record.old_value != null ? double(record.old_value) : 0.0)`,
      },
    },
    {
      id: 'get_contract',
      type: 'get_record',
      label: 'Get the Contract',
      config: {
        objectName: 'crm_contract',
        filter: { id: cel`record.crm_contract`, organization_id: cel`record.organization_id` },
        fields: ['id', 'contract_number', 'name', 'contract_value', 'owner_id'],
        outputVariable: 'storedContract',
      },
    },
    {
      id: 'find_steps',
      type: 'get_record',
      label: 'Find the Contract\'s Own Payment Plan',
      config: {
        objectName: 'crm_billing_milestone',
        // The steps of the contract that plan no order, in the change order's
        // own organization (rule 10). Two are enough to tell "one" from "more".
        filter: { crm_contract: cel`record.crm_contract`, crm_sales_order: null, organization_id: cel`record.organization_id` },
        limit: 2,
        outputVariable: 'contractSteps',
      },
    },
    {
      // The lone step read on its own, so its Received can be tested with a
      // `has()` guard (a guard cannot name a list element).
      id: 'get_step',
      type: 'get_record',
      label: 'Get the Lone Step',
      config: { objectName: 'crm_billing_milestone', filter: { id: cel`vars.contractSteps[0].id`, organization_id: cel`record.organization_id` }, outputVariable: 'loneStep' },
    },
    {
      id: 'update_step',
      type: 'update_record',
      label: 'Set the Step to the Contract Value',
      config: {
        objectName: 'crm_billing_milestone',
        // By id, so the row stamp reads the step as it stands.
        filter: { id: cel`vars.loneStep.id` },
        // ⛔ One column, written with the elevated context.
        fields: {
          planned_amount: cel`has(vars.storedContract.contract_value) && vars.storedContract.contract_value != null ? double(vars.storedContract.contract_value) : 0.0`,
        },
      },
    },
    {
      id: 'notify_adjust',
      type: 'notify',
      label: 'Tell the Owner to Adjust the Plan',
      config: {
        recipients: [cel`has(vars.storedContract.owner_id) && vars.storedContract.owner_id != null ? vars.storedContract.owner_id : null`],
        channels: ['inbox'],
        topic: 'contract_plan_adjust',
        template: 'crm.contract_plan_adjust',
        templateData: {
          contract: contractLabel('vars.storedContract'),
          value: cel`has(vars.storedContract.contract_value) && vars.storedContract.contract_value != null ? double(vars.storedContract.contract_value) : 0.0`,
        },
        actionUrl: '/crm_contract/{{record.crm_contract}}',
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'get_contract', type: 'default' },
    { id: 'e2', source: 'get_contract', target: 'find_steps', type: 'default' },
    { id: 'e3', source: 'find_steps', target: 'end', type: 'conditional', label: 'No plan of its own', condition: P`!has(vars.contractSteps) || vars.contractSteps == null || size(vars.contractSteps) == 0` },
    { id: 'e4', source: 'find_steps', target: 'get_step', type: 'conditional', label: 'One step', condition: P`has(vars.contractSteps) && vars.contractSteps != null && size(vars.contractSteps) == 1` },
    { id: 'e5', source: 'find_steps', target: 'notify_adjust', type: 'conditional', label: 'Several steps', condition: P`has(vars.contractSteps) && vars.contractSteps != null && size(vars.contractSteps) > 1` },
    {
      id: 'e6', source: 'get_step', target: 'update_step', type: 'conditional', label: 'Nothing received, not a billing run, a value above 0',
      condition: P`has(vars.loneStep) && vars.loneStep != null
        && (!has(vars.loneStep.received_amount) || vars.loneStep.received_amount == null || double(vars.loneStep.received_amount) == 0.0)
        && !(has(vars.loneStep.origin) && vars.loneStep.origin == "billing")
        && has(vars.storedContract) && has(vars.storedContract.contract_value) && vars.storedContract.contract_value != null && double(vars.storedContract.contract_value) > 0.0`,
    },
    {
      id: 'e7', source: 'get_step', target: 'notify_adjust', type: 'conditional', label: 'Something received, a billing run, or a value of 0',
      condition: P`!has(vars.loneStep) || vars.loneStep == null
        || (has(vars.loneStep.received_amount) && vars.loneStep.received_amount != null && double(vars.loneStep.received_amount) != 0.0)
        || (has(vars.loneStep.origin) && vars.loneStep.origin == "billing")
        || !has(vars.storedContract) || !has(vars.storedContract.contract_value) || vars.storedContract.contract_value == null || double(vars.storedContract.contract_value) <= 0.0`,
    },
    { id: 'e8', source: 'update_step', target: 'end', type: 'default' },
    { id: 'e9', source: 'notify_adjust', target: 'end', type: 'default' },
  ],
};
