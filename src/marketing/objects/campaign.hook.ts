// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from '../../sales/objects/_hook-api';

/**
 * Campaign lifecycle hooks.
 *
 * - `campaign_validation` — start/end date ordering, and no `in_progress`
 *   without both dates.
 * - `campaign_metrics_refresh` — recompute the metric block when the campaign's
 *   own status moves.
 * The other two hooks of this family are attached to objects the SALES package
 * owns, so since the ADR-0130 layout they sit beside those objects instead
 * (plan item 6 — co-location is what enforces R4):
 *
 * - `campaign_attribution_refresh` (`crm_opportunity`) —
 *   `src/sales/objects/opportunity.campaign-metrics.hook.ts`
 * - `campaign_lead_conversion_refresh` (`crm_lead`) —
 *   `src/sales/objects/lead.campaign-metrics.hook.ts`
 *
 * The membership side of the same recompute lives in `campaign_member.hook.ts`.
 * Together these are what replaced the single completion-time snapshot (#597):
 * every input a campaign metric derives from now has a trigger that refreshes
 * the metric when it changes, so a LIVE campaign reports live numbers instead
 * of zeros until the day it ends.
 *
 * ⚠️ WHY THE RECOMPUTE IS WRITTEN OUT FIVE TIMES.
 *
 * L2 hook bodies are lowered to metadata and evaluated BODY-ONLY in the QuickJS
 * sandbox: a handler cannot reach module scope at runtime, so a shared
 * `refreshCampaignMetrics()` import would be a free identifier — the CLI build
 * silently declines to lower the handler, keeps it in a bundled runtime file,
 * and the hook stops being deployable as pure metadata (the build says so in
 * one line nobody reads). `pnpm lint` (`os lint --strict`) is what catches it,
 * as `hook-body/not-lowerable`.
 *
 * So the arithmetic is inlined per handler, the same way `account_protection`
 * inlines the territory table rather than importing `_territory.ts`. The
 * duplication is NOT trusted: `test/campaign-member-lifecycle.test.ts` lowers
 * all five bodies and asserts the recompute block is character-identical across
 * them, so a fix landing on one copy and skipping four fails a test instead of
 * shipping five definitions of `num_sent`. Splitting them across three
 * files by owning object changed none of that — the suite reads them by hook
 * name, not by file.
 *
 * ⚠️ WHY THE RECOMPUTE LOOPS (#2816). The hooks are `async: true`, all
 * but the one for new members (once an insert, inside it, since #3109), so
 * the write that fires one returns before it runs, and a bulk change starts
 * one run per row, overlapping (Enroll Members adding 11 leads did then). A run
 * that read before the last row landed could write last: measured on a dev
 * server, 13 member rows under a campaign showing Number Sent 12, until the
 * next membership change. The platform offers nothing to serialize them on
 * the pinned version: a hook declares no concurrency or debounce, and a
 * `summary` roll-up cannot express the block (`num_converted_leads` reads
 * the lead's `is_converted`; a roll-up has no distinct count). So each run
 * writes its reading, reads again, and writes again while the reading still
 * moves. The last write any run makes is then followed by a read of its own
 * writer that agreed with it, and a change landing after that read starts a
 * run of its own. `test/campaign-metrics-converge.test.ts` stages the losing
 * interleaving and asserts the counters end equal to the member rows.
 */

const campaignValidation: Hook = {
  name: 'campaign_validation',
  object: 'crm_campaign',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 200,
  description: 'Validate campaign date range and required fields per status.',
  refusals: {
    VALIDATION_FAILED: {
      message: "The campaign's Start Date ({{start}}) must not be after its End Date ({{end}}).",
      status: 400,
      params: ['start', 'end'],
      reasons: {
        in_progress_dates: { message: 'A campaign cannot be In Progress without both a Start Date and an End Date.' },
      },
    },
  },
  handler: async (ctx: HookContext) => {
    // The refusal envelope (#1075). Mirrored from `src/sales/objects/_refusal.ts` because a
    // lowered body has no module scope and `extractHookBody` THROWS on an
    // import; `test/refusal-envelope.test.ts` pins every copy against it.
    function refuse(
      message: string,
      code: string,
      status: number,
      userMessage: string = message,
    ): Error {
      const err = new Error(message) as Error & {
        code: string;
        status: number;
        userMessage: string;
      };
      err.code = code;
      err.status = status;
      err.userMessage = userMessage;
      return err;
    }
    const { input } = ctx;
    const previous = ctx.previous;
    const start =
      (typeof input.start_date === 'string' && input.start_date) ||
      (typeof previous?.start_date === 'string' && (previous.start_date as string)) ||
      undefined;
    const end =
      (typeof input.end_date === 'string' && input.end_date) ||
      (typeof previous?.end_date === 'string' && (previous.end_date as string)) ||
      undefined;
    // The refusals name each field by its label, as the form shows it, never
    // by its API key (#2060 item 12, C-11: "Campaign start_date (…) must not
    // be after end_date (…)"). A lowered body cannot read the object's
    // metadata, so the labels are written out here;
    // `test/hooks-runtime-service.test.ts` reads them off `crm_campaign` and
    // fails when a label and its refusal part ways.
    if (start && end && start > end) {
      throw Object.assign(refuse(
        `The campaign's Start Date (${start}) must not be after its End Date (${end}).`,
        'VALIDATION_FAILED',
        400,
      ), { params: { start, end } });
    }
    const status =
      (typeof input.status === 'string' && input.status) ||
      (typeof previous?.status === 'string' && (previous.status as string)) ||
      undefined;
    if (status === 'in_progress' && (!start || !end)) {
      throw Object.assign(refuse(
        'A campaign cannot be In Progress without both a Start Date and an End Date.',
        'VALIDATION_FAILED',
        400,
      ), { reason: 'in_progress_dates' });
    }
  },
};

/**
 * Recompute this campaign's metrics when its own status moves.
 *
 * ⚠️ RECURSION. This hook writes to the object it listens on, so its trigger
 * has to be a condition its own write cannot satisfy. It is: the write carries
 * the metric block and nothing else, and this fires only on a `status`
 * TRANSITION — `input.status` present AND different from `previous.status`. A
 * metric-only write has no `status` key at all, so the re-entry ends at the
 * first guard. `CAMPAIGN_METRIC_WRITE_KEYS` at the bottom of this file states
 * the other half of that contract as data the runtime test checks the recorded
 * write against, so a future writer that adds a non-metric key to the refresh
 * write fails a test instead of looping in production.
 *
 * The old `campaign_snapshot_metrics` fired on `→ completed` and nothing else,
 * which meant a campaign reported zeros for its entire useful life and became
 * accurate on the day everybody stopped looking at it. Completion is now simply
 * one of the transitions this catches.
 *
 * `runAs: 'system'` (#2366 row 4, AGENTS.md rule 9), as its three siblings
 * have been since #2014 and for their reason: a rollup must not depend on who
 * fired it — run as the marketer moving the status, it counted only the deals
 * that marketer may see. It is also what lets its write land since the metric
 * block became `readonly` (`campaign.object.ts`): a readonly field is stripped
 * from a non-system write. Organization (rule 10): every read is keyed to this
 * campaign's id (and the leads its members name), and the elevated `ctx.api`
 * keeps the trigger's tenant. The campaign's own status write stays the
 * caller's.
 */
const campaignMetricsRefresh: Hook = {
  name: 'campaign_metrics_refresh',
  object: 'crm_campaign',
  events: ['afterUpdate'],
  priority: 800,
  async: true,
  onError: 'log',
  runAs: 'system',
  description: 'Recompute the campaign metric block whenever the campaign status moves.',
  handler: async (ctx: HookContext) => {
    const { input } = ctx;
    const previous = ctx.previous;
    // The recursion guard, stated positively: only a status TRANSITION runs.
    if (typeof input.status !== 'string') return;
    if (previous && input.status === previous.status) return;
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const campaignId =
      (typeof input.id === 'string' && input.id) ||
      (typeof previous?.id === 'string' ? (previous.id as string) : '');
    if (!campaignId) return;
    for (const id of [campaignId]) {
      // ── recompute ── identical in all five refresh hooks; see the header.
      // It converges rather than writing once (#2816): these runs are async
      // and overlap, so a run that read before a later change can write last.
      // Each run writes, then reads again, and writes again while the reading
      // still moves, so the last write is always one checked after it landed.
      let metricsWritten = '';
      for (let pass = 0; pass < 10; pass += 1) {
        const memberRows = await api.object('crm_campaign_member').find({
          where: { crm_campaign: id }, fields: ['crm_lead', 'has_responded'], top: 5000,
        });
        const leadIds = Array.from(new Set(
          memberRows.map((r) => (typeof r.crm_lead === 'string' ? r.crm_lead : '')).filter(Boolean),
        ));
        const convertedLeads = leadIds.length > 0
          ? await api.object('crm_lead').count({ where: { id: { $in: leadIds }, is_converted: true } })
          : 0;
        const numOpportunities = await api.object('crm_opportunity').count({ where: { crm_campaign: id } });
        const numWon = await api.object('crm_opportunity').count({ where: { crm_campaign: id, stage: 'closed_won' } });
        const wonRows = await api.object('crm_opportunity').find({
          where: { crm_campaign: id, stage: 'closed_won' }, fields: ['amount'], top: 5000,
        });
        const actualRevenue = wonRows.reduce(
          (sum, row) => sum + (typeof row.amount === 'number' ? row.amount : Number(row.amount) || 0), 0,
        );
        const metrics = {
          num_sent: memberRows.length,
          num_responses: memberRows.filter((r) => r.has_responded === true).length,
          num_leads: leadIds.length,
          num_converted_leads: convertedLeads,
          num_opportunities: numOpportunities,
          num_won_opportunities: numWon,
          actual_revenue: actualRevenue,
        };
        const reading = JSON.stringify(metrics);
        if (reading === metricsWritten) break;
        await api.object('crm_campaign').update({ id, ...metrics }, { where: { id } });
        metricsWritten = reading;
      }
      // ── /recompute ──
    }
  },
};

/**
 * The metric block these hooks own. Nothing else may write these columns.
 *
 * Module scope, deliberately OUTSIDE every handler: this is read by the tests,
 * never by a sandboxed body — a body that referenced it would stop lowering
 * (see the header).
 */
export const CAMPAIGN_METRIC_FIELDS: readonly string[] = [
  'num_sent',
  'num_responses',
  'num_leads',
  'num_converted_leads',
  'num_opportunities',
  'num_won_opportunities',
  'actual_revenue',
];

/**
 * The recursion contract of `campaign_metrics_refresh`, asserted rather than
 * described: the refresh write may carry the metric block and `id`, nothing
 * else. A comment cannot fail; this is checked against the recorded write.
 */
export const CAMPAIGN_METRIC_WRITE_KEYS: readonly string[] = ['id', ...CAMPAIGN_METRIC_FIELDS];

export default [campaignValidation, campaignMetricsRefresh];
