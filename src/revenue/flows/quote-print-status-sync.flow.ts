// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { LARGE_DEAL_AMOUNT } from '../../sales/objects/_thresholds';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;

/** The most open quotes of one opportunity one run brings up to date. */
export const QUOTE_PRINT_SYNC_LIMIT = 200;

/**
 * An opportunity's Large Deal Approval reaches its quotes' Print Status
 * (hotcrm#3209, Part of #3205).
 *
 * A quote is not printed while its opportunity needs its Large Deal Approval
 * and does not have it. Print Quote's `visible` reads the quote alone, so
 * the quote carries the answer: Print Status and its mirror, Opportunity
 * Awaiting Approval, written by `quote_approval_status`
 * (`../objects/quote.approval.hook.ts`), the one place that decides them.
 *
 * This flow is how the opportunity's own changes get there. When something
 * the hold reads changes on the deal (its Approval Status, its Approved
 * Amount, whether it is closed, or its Amount crossing the large-deal line),
 * each of its open quotes (Draft, In Review, Presented) is written once,
 * clearing the mirror; `quote_approval_status` judges that write and writes
 * both fields again from the opportunity as it now stands. The flow states no
 * rule of its own: the line in its start condition says when to look, never
 * what the answer is.
 *
 * - One write per quote, by id: a predicate update hands every row one
 *   payload (ADR-0058 Addendum II D3), and each quote's answer is its own.
 * - Guarded: a quote whose quote approval is pending is locked by that
 *   approval, so its write is either written or skipped, and the next quote
 *   is written either way. Either way it stays held: its pending approval
 *   already holds it from printing, and it is judged again when that
 *   approval is decided.
 * - Here and not in the app package, as `opportunity_approved_advance`: it
 *   writes quotes, which this module ships.
 * - Elevated, because the trigger is often the approval's verdict write, made
 *   by the approvals service, which may carry no user to read the quotes
 *   under (#684). The quotes are read in the deal's own organization (rule 10).
 */

/**
 * The deal changed in a way the quote's hold reads. The last arm: a deal
 * approved before Approved Amount existed has its Amount as its approved
 * amount, so any change of its Amount moves what its quotes are judged against.
 */
export const OPPORTUNITY_HOLD_INPUTS_CHANGED = P`(has(record.approval_status) ? record.approval_status : null) != (has(previous.approval_status) ? previous.approval_status : null)
  || (has(record.approved_amount) ? record.approved_amount : null) != (has(previous.approved_amount) ? previous.approved_amount : null)
  || (has(record.stage) && record.stage != null && string(record.stage).startsWith("closed_")) != (has(previous.stage) && previous.stage != null && string(previous.stage).startsWith("closed_"))
  || (has(record.amount) && record.amount != null && record.amount >= ${LARGE_DEAL_AMOUNT}) != (has(previous.amount) && previous.amount != null && previous.amount >= ${LARGE_DEAL_AMOUNT})
  || (has(record.approval_status) && record.approval_status == "approved" && (!has(record.approved_amount) || record.approved_amount == null)
    && (has(record.amount) ? record.amount : null) != (has(previous.amount) ? previous.amount : null))`;

export const QuotePrintStatusSyncFlow: Flow = {
  name: 'quote_print_status_sync',
  label: "Quotes Follow Their Opportunity's Approval for Printing",
  description: "When an opportunity's Large Deal Approval, Approved Amount, Amount against the large-deal line or open/closed state changes, judge again whether each of its open quotes can be printed.",
  type: 'record_change',
  status: 'active',
  // System, because the trigger is often the approval's verdict write, landed
  // by the approvals service or by `opportunity_approval` (itself `runAs:
  // 'system'`), so the run may carry no user to read the quotes under (#684).
  // It writes one field, on the deal's own open quotes, found by id in the
  // deal's organization.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start', type: 'start', label: 'Start (deal approval changed)',
      config: { objectName: 'crm_opportunity', triggerType: 'record-after-update', condition: OPPORTUNITY_HOLD_INPUTS_CHANGED },
    },
    {
      id: 'find_quotes', type: 'get_record', label: 'Find Its Open Quotes',
      config: {
        objectName: 'crm_quote',
        filter: {
          crm_opportunity: cel`record.id`,
          status: { $in: ['draft', 'in_review', 'presented'] },
          organization_id: cel`has(record.organization_id) ? record.organization_id : null`,
        },
        fields: ['id'],
        limit: QUOTE_PRINT_SYNC_LIMIT,
        outputVariable: 'openQuotes',
      },
    },
    {
      id: 'loop_quotes', type: 'loop', label: 'For Each Open Quote',
      config: {
        collection: cel`openQuotes`,
        iteratorVariable: 'currentQuote',
        body: guarded('quote', {
          nodes: [
            {
              id: 'judge_quote', type: 'update_record', label: 'Judge Its Print Status Again',
              config: {
                objectName: 'crm_quote',
                filter: { id: cel`currentQuote.id` },
                fields: { opportunity_needs_approval: null },
              },
            },
          ],
          edges: [],
        }),
      },
    },
    { id: 'check_complete', type: 'decision', label: 'Every Open Quote Read?' },
    {
      // Translated as `refusals.end_truncated.message` in the packs. The run
      // log keeps it, so a deal with more open quotes than one run reads is
      // not passed over in silence.
      id: 'end_truncated', type: 'end', label: 'More Open Quotes Than One Run Reads',
      config: {
        outcome: 'refused',
        message: `This run read ${QUOTE_PRINT_SYNC_LIMIT} open quotes of the opportunity, the most one run reads, so some may not show whether they can be printed yet. Each of them is judged again at its next price or approval change.`,
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'find_quotes', type: 'default' },
    { id: 'e2', source: 'find_quotes', target: 'loop_quotes', type: 'default' },
    { id: 'e3', source: 'loop_quotes', target: 'check_complete', type: 'default' },
    {
      id: 'e4', source: 'check_complete', target: 'end_truncated', type: 'conditional',
      condition: P`has(vars.openQuotes) && vars.openQuotes != null && size(vars.openQuotes) >= ${QUOTE_PRINT_SYNC_LIMIT}`,
      label: 'Read the most one run reads',
    },
    { id: 'e5', source: 'check_complete', target: 'end', type: 'default', isDefault: true, label: 'Read them all' },
  ],
};
