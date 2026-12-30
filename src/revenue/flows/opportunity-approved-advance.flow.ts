// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * An approved large deal that already has a quote moves to Proposal
 * (hotcrm#3206, Part of #3205).
 *
 * Before its Large Deal Approval a deal at or over the line stays at
 * Prospecting, Qualification or Needs Analysis (`opportunity_lifecycle`), and
 * Generate Quote leaves its stage alone (`quote_generation`). When the
 * approval lands (`opportunity_approval`'s `mark_approved` writes `approved`),
 * a deal still at one of those three stages that has a quote not Rejected or
 * Expired is moved to Proposal, the stage Generate Quote moves any other deal
 * to. A deal with no quote keeps its stage.
 *
 * Here and not in the approval flow: it reads quotes, which this module ships,
 * and the app package does not depend on its modules. Elevated so the quote is
 * found whoever approved, as the approval itself is; the stage write runs as
 * that approver (elevation is not anonymity), and `opportunity_lifecycle`
 * admits it because the deal is approved.
 */

/** The verdict turned `approved` on a deal still before Proposal. */
export const OPPORTUNITY_APPROVED_EARLY = P`has(record.approval_status) && record.approval_status == "approved"
  && (!has(previous.approval_status) || previous.approval_status != "approved")
  && has(record.stage) && (record.stage == "prospecting" || record.stage == "qualification" || record.stage == "needs_analysis")`;

const QUOTE_FOUND = P`has(vars.dealQuote) && vars.dealQuote != null`;
const NO_QUOTE = P`!has(vars.dealQuote) || vars.dealQuote == null`;

export const OpportunityApprovedAdvanceFlow: Flow = {
  name: 'opportunity_approved_advance',
  label: 'Approved Deal with a Quote Moves to Proposal',
  description: 'When a large opportunity is approved while still before Proposal, and it already has a quote, move it to Proposal.',
  type: 'record_change',
  status: 'active',
  // System, because the trigger is the approval's verdict write, landed by
  // the approvals service or by `opportunity_approval` (itself `runAs:
  // 'system'`), so the run may carry no user to read the quotes or move the
  // stage under (#684). It writes one field, `stage`, on the record that fired it.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start', type: 'start', label: 'Start (deal approved)',
      config: { objectName: 'crm_opportunity', triggerType: 'record-after-update', condition: OPPORTUNITY_APPROVED_EARLY },
    },
    {
      id: 'find_quote', type: 'get_record', label: 'Does the Deal Have a Quote?',
      config: {
        objectName: 'crm_quote',
        filter: { crm_opportunity: cel`record.id`, status: { $in: ['draft', 'in_review', 'presented'] } },
        fields: ['id'],
        outputVariable: 'dealQuote',
      },
    },
    { id: 'check_quote', type: 'decision', label: 'Quote Found?' },
    {
      id: 'move_to_proposal', type: 'update_record', label: 'Move to Proposal',
      config: { objectName: 'crm_opportunity', filter: { id: cel`record.id` }, fields: { stage: 'proposal' } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'find_quote', type: 'default' },
    { id: 'e_find', source: 'find_quote', target: 'check_quote', type: 'default' },
    { id: 'e_found', source: 'check_quote', target: 'move_to_proposal', type: 'conditional', label: 'Has a quote', condition: QUOTE_FOUND },
    { id: 'e_none', source: 'check_quote', target: 'end', type: 'conditional', label: 'No quote', condition: NO_QUOTE },
    { id: 'e_moved', source: 'move_to_proposal', target: 'end', type: 'default' },
  ],
};
