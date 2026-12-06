// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { cel, P } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;

/**
 * One-time backfill of the won amount (hotcrm#2945, the maintainer's ruling of
 * 2026-12-06: "opportunities already won get the net amount from their
 * accepted quote, once").
 *
 * From this release, accepting a quote close-wins its deal at the quote's net
 * amount, subtotal less discount amount (`quote_on_accepted`,
 * `../objects/quote.hook.ts`). A deal won before it kept the pre-discount line
 * total. This sweep gives each such deal its accepted quote's net:
 *
 * - every Accepted quote with a deal and a subtotal above 0;
 * - its deal only when it is Closed Won, so an open or lost deal is left alone;
 * - and only when the deal has no other Accepted quote: with two, which one it
 *   was won at is not recorded anywhere, so the deal keeps its amount and is
 *   left for a person (the live path never makes two: the second accept finds
 *   the deal already closed);
 * - a net not above 0 is skipped by `amount_positive`, which the guarded
 *   iteration catches, so the sweep moves on.
 *
 * Why a scheduled flow and not a script over the API: a won deal's Amount is
 * frozen against every person's write, an administrator's included
 * (`opportunity_lifecycle`), and that freeze stays. A scheduled run carries no
 * user, so its write is a system write, as a seed's or an import's.
 *
 * It ships switched off (`defaultActive: false`). An administrator switches it
 * on after the upgrade, lets it run once (hourly, on the hour), and switches it
 * off (`docs/MAINTENANCE.md` §3.8). Scheduled work must be on for the
 * deployment (`OS_AUTOMATION_SCHEDULED_WORK_ENABLED`), as for every
 * scheduled flow here. A second run writes the same values again
 * and changes nothing.
 *
 * Deals only: the forecast snapshot of a past period, which copied the old
 * amount, is not recomputed; the current period recomputes on its own run.
 */
export const WonNetAmountBackfillFlow: Flow = {
  name: 'won_net_amount_backfill',
  label: 'Won Deals Take Their Accepted Quote’s Net Amount',
  description: 'One-time upgrade step: set each Closed Won deal’s Amount to its accepted quote’s subtotal less discount. Ships switched off; switch it on once after upgrading, then off.',
  type: 'schedule',
  status: 'active',
  defaultActive: false,
  // Scheduled runs have no trigger user; `system` says so (ADR-0049), and it
  // is what lets the write through the closed-deal freeze, which judges users.
  runAs: 'system',
  variables: [],
  nodes: [
    { id: 'start', type: 'start', label: 'Start (hourly)', config: { schedule: { type: 'cron', expression: '0 * * * *', timezone: 'UTC' } } },
    {
      id: 'find_accepted_quotes', type: 'get_record', label: 'Find Accepted Quotes',
      config: {
        objectName: 'crm_quote',
        filter: { status: 'accepted', crm_opportunity: { $ne: null }, subtotal: { $gt: 0 } },
        limit: 5000,
        outputVariable: 'acceptedQuotes',
      },
    },
    {
      id: 'loop_quotes', type: 'loop', label: 'For Each Accepted Quote',
      config: {
        collection: cel`acceptedQuotes`,
        iteratorVariable: 'currentQuote',
        body: guarded('quote', {
          nodes: [
            {
              // The deal, only when it is Closed Won: an open or lost deal is
              // left alone. (An update names its row by id alone; the stage is
              // read here, not added to the update's filter.)
              id: 'find_won_deal', type: 'get_record', label: 'Is the Deal Won?',
              config: {
                objectName: 'crm_opportunity',
                filter: { id: cel`currentQuote.crm_opportunity`, stage: 'closed_won' },
                outputVariable: 'wonDeal',
              },
            },
            {
              // The quote again, pinned to the deal's organization (rule 10,
              // #1363): the figure written comes from a row proven to share the
              // written deal's organization, never from the unscoped sweep.
              id: 'find_quote_in_org', type: 'get_record', label: 'The Quote, in the Deal’s Organization',
              config: {
                objectName: 'crm_quote',
                filter: { id: cel`currentQuote.id`, organization_id: cel`wonDeal.organization_id` },
                outputVariable: 'netQuote',
              },
            },
            {
              // A second Accepted quote on the same deal: which one it was won
              // at is unknown, so the deal is left alone (header).
              id: 'find_other_accepted', type: 'get_record', label: 'Another Accepted Quote?',
              config: {
                objectName: 'crm_quote',
                filter: { crm_opportunity: cel`currentQuote.crm_opportunity`, status: 'accepted', id: { $ne: cel`currentQuote.id` } },
                outputVariable: 'otherAccepted',
              },
            },
            { id: 'check_only_accepted', type: 'decision', label: 'Won, at Its Only Accepted Quote?' },
            {
              id: 'set_won_net_amount', type: 'update_record', label: 'Set the Won Amount',
              config: {
                objectName: 'crm_opportunity',
                filter: { id: cel`wonDeal.id` },
                fields: {
                  // Subtotal less discount amount, to the cent: tax and
                  // shipping are not won revenue (the ruling's Q1).
                  amount: cel`double(round((double(netQuote.subtotal) - (has(netQuote.discount_amount) && netQuote.discount_amount != null ? double(netQuote.discount_amount) : 0.0)) * 100.0)) / 100.0`,
                },
              },
            },
          ],
          edges: [
            { id: 'b0', source: 'find_won_deal', target: 'find_quote_in_org', type: 'default' },
            { id: 'b0a', source: 'find_quote_in_org', target: 'find_other_accepted', type: 'default' },
            { id: 'b1', source: 'find_other_accepted', target: 'check_only_accepted', type: 'default' },
            { id: 'b2', source: 'check_only_accepted', target: 'set_won_net_amount', type: 'conditional', condition: P`wonDeal != null && netQuote != null && otherAccepted == null`, label: 'Won, and its only accepted quote' },
          ],
        }),
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'find_accepted_quotes', type: 'default' },
    { id: 'e2', source: 'find_accepted_quotes', target: 'loop_quotes', type: 'default' },
    { id: 'e3', source: 'loop_quotes', target: 'end', type: 'default' },
  ],
};
