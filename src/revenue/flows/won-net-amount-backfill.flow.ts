// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { cel, P } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from '../../sales/flows/_guarded-iteration';
type Flow = Automation.Flow;

/**
 * The most deals one run reads. A run that reads this many may not have seen
 * them all, and says so (`end_truncated`) instead of ending as if it had.
 */
export const WON_NET_SWEEP_LIMIT = 20_000;

/**
 * One-time backfill of the won amount (hotcrm#2945, the maintainer's ruling of
 * 2026-12-06: "opportunities already won get the net amount from their
 * accepted quote, once").
 *
 * From this release, accepting a quote close-wins its deal at the quote's net
 * amount, subtotal less discount amount (`quote_on_accepted`,
 * `../objects/quote.hook.ts`). A deal won that way before the release kept the
 * pre-discount line total. This sweep gives each such deal its accepted quote's
 * net.
 *
 * ## Which deals: the ones an acceptance closed
 *
 * A deal closed by its quote's acceptance is told apart by its **Win Reason**
 * `quote_accepted`, the value `quote_on_accepted` writes when it closes the deal
 * and nobody had recorded a reason (`crm_opportunity.win_reason` carries the
 * note). A deal a person closed by hand keeps the amount they closed it at, and
 * so does a deal whose rep had recorded their own win reason before the quote
 * was accepted: nothing stored tells that case from a hand close, so it is
 * left alone, and `docs/MAINTENANCE.md` §3.8 says how to find such deals.
 *
 * - The deal's accepted quote is read in the deal's own organization (rule 10,
 *   #1363): the figure written comes from a row proven to share it.
 * - Only a deal with exactly ONE accepted quote, with a subtotal above 0: with
 *   two, which one it was won at is recorded nowhere, and the deal is left for
 *   a person (the live path never makes two: the second accept finds the deal
 *   closed).
 * - Only when the amount differs from the net: a converged deal is not written,
 *   so a second run writes nothing.
 * - A net not above 0 is refused by `amount_positive`; the guarded iteration
 *   catches it and the sweep moves on.
 * - No silent cut-off: a run that reads `WON_NET_SWEEP_LIMIT` deals ends at
 *   `end_truncated`, a refused run in the run history, instead of a clean end.
 *
 * Why a scheduled flow and not a script over the API: a won deal's Amount is
 * frozen against every person's write, an administrator's included
 * (`opportunity_lifecycle`), and that freeze stays. A scheduled run carries no
 * user, so its write is a system write, as a seed's or an import's.
 *
 * It ships switched off (`defaultActive: false`). An administrator switches it
 * on after the upgrade, lets it run once (hourly), and switches it off
 * (`docs/MAINTENANCE.md` §3.8, which also gives the path for an `isolated`
 * tenancy, where a scheduled flow that names no organization is not armed).
 *
 * Deals only: the forecast snapshot of a past period, which copied the old
 * amount, is not recomputed; the current period recomputes on its own run.
 */
export const WonNetAmountBackfillFlow: Flow = {
  name: 'won_net_amount_backfill',
  label: 'Won Deals Take Their Accepted Quote’s Net Amount',
  description: 'One-time upgrade step: set the Amount of each deal won by accepting a quote to that quote’s subtotal less discount. Ships switched off; switch it on once after upgrading, then off.',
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
      id: 'find_won_deals', type: 'get_record', label: 'Find Deals Won by an Accepted Quote',
      config: {
        objectName: 'crm_opportunity',
        filter: { stage: 'closed_won', win_reason: 'quote_accepted' },
        limit: WON_NET_SWEEP_LIMIT,
        outputVariable: 'wonDeals',
      },
    },
    {
      id: 'loop_deals', type: 'loop', label: 'For Each Won Deal',
      config: {
        collection: cel`wonDeals`,
        iteratorVariable: 'currentDeal',
        body: guarded('deal', {
          nodes: [
            {
              // At most two, in the deal's organization: one is the quote it
              // was won at, two means that is unknown (header).
              id: 'find_accepted_quotes', type: 'get_record', label: 'Find Its Accepted Quotes',
              config: {
                objectName: 'crm_quote',
                filter: {
                  crm_opportunity: cel`currentDeal.id`,
                  status: 'accepted',
                  subtotal: { $gt: 0 },
                  organization_id: cel`has(currentDeal.organization_id) ? currentDeal.organization_id : null`,
                },
                limit: 2,
                outputVariable: 'acceptedQuotes',
              },
            },
            {
              // The quote itself, read alone by the same pinned filter: when
              // the count above is one, this is that one.
              id: 'find_net_quote', type: 'get_record', label: 'Read Its Accepted Quote',
              config: {
                objectName: 'crm_quote',
                filter: {
                  crm_opportunity: cel`currentDeal.id`,
                  status: 'accepted',
                  subtotal: { $gt: 0 },
                  organization_id: cel`has(currentDeal.organization_id) ? currentDeal.organization_id : null`,
                },
                outputVariable: 'netQuote',
              },
            },
            { id: 'check_needs_net', type: 'decision', label: 'One Accepted Quote, at Another Amount?' },
            {
              id: 'set_won_net_amount', type: 'update_record', label: 'Set the Won Amount',
              config: {
                objectName: 'crm_opportunity',
                filter: { id: cel`currentDeal.id` },
                // The accepted quote's net, subtotal less discount amount, to the
                // cent (the ruling's Q1); the same expression as the gate on b2.
                fields: { amount: cel`double(round((double(netQuote.subtotal) - (has(netQuote.discount_amount) && netQuote.discount_amount != null ? double(netQuote.discount_amount) : 0.0)) * 100.0)) / 100.0` },
              },
            },
          ],
          edges: [
            { id: 'b1', source: 'find_accepted_quotes', target: 'find_net_quote', type: 'default' },
            { id: 'b1a', source: 'find_net_quote', target: 'check_needs_net', type: 'default' },
            {
              id: 'b2', source: 'check_needs_net', target: 'set_won_net_amount', type: 'conditional',
              condition: P`has(vars.acceptedQuotes) && vars.acceptedQuotes != null && size(vars.acceptedQuotes) == 1
                && has(vars.netQuote) && has(vars.netQuote.subtotal) && vars.netQuote.subtotal != null
                && (!has(vars.currentDeal) || !has(vars.currentDeal.amount) || vars.currentDeal.amount == null
                  || double(vars.currentDeal.amount) != double(round((double(vars.netQuote.subtotal) - (has(vars.netQuote) && has(vars.netQuote.discount_amount) && vars.netQuote.discount_amount != null ? double(vars.netQuote.discount_amount) : 0.0)) * 100.0)) / 100.0)`,
              label: 'Not yet at the net',
            },
          ],
        }),
      },
    },
    { id: 'check_complete', type: 'decision', label: 'Every Won Deal Read?' },
    {
      // Translated as `refusals.end_truncated.message` in the packs.
      id: 'end_truncated', type: 'end', label: 'More Deals Than One Run Reads',
      config: {
        outcome: 'refused',
        message: `This run read ${WON_NET_SWEEP_LIMIT} deals won by an accepted quote, the most one run reads, so some may not have been checked. The deals it read are at their accepted quote's net amount. Ask your HotCRM partner to finish the rest.`,
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e1', source: 'start', target: 'find_won_deals', type: 'default' },
    { id: 'e2', source: 'find_won_deals', target: 'loop_deals', type: 'default' },
    { id: 'e3', source: 'loop_deals', target: 'check_complete', type: 'default' },
    {
      id: 'e4', source: 'check_complete', target: 'end_truncated', type: 'conditional',
      condition: P`has(vars.wonDeals) && vars.wonDeals != null && size(vars.wonDeals) >= ${WON_NET_SWEEP_LIMIT}`,
      label: 'Read the most one run reads',
    },
    { id: 'e5', source: 'check_complete', target: 'end', type: 'default', isDefault: true, label: 'Read them all' },
  ],
};
