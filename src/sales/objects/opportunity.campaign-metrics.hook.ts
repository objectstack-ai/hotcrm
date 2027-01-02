// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * Campaign metric refresh, triggered by an OPPORTUNITY write.
 *
 * The hook is campaign arithmetic, but it is attached to `crm_opportunity`,
 * which the sales package owns — and since the ADR-0130 layout a hook lives
 * beside the object it names (plan item 6: R4 is enforced by co-location
 * rather than by reading). Its three siblings: `campaign_validation` and
 * `campaign_metrics_refresh` on `crm_campaign` in
 * `src/marketing/objects/campaign.hook.ts`, and
 * `campaign_lead_conversion_refresh` on `crm_lead` next door in
 * `lead.campaign-metrics.hook.ts`. The membership side of the same recompute
 * is `src/marketing/objects/campaign_member.hook.ts`.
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
 * So the arithmetic is inlined per handler. The duplication is NOT trusted:
 * `test/campaign-member-lifecycle.test.ts` lowers all five bodies and asserts
 * the recompute block is character-identical across them, so a fix landing on
 * one copy and skipping the others fails a test instead of shipping five definitions
 * of `num_sent`. Splitting them across three files by owning object changed
 * none of that — the suite reads them by hook name, not by file.
 */

/**
 * Recompute when an opportunity's campaign attribution changes.
 *
 * `num_opportunities`, `num_won_opportunities` and `actual_revenue` derive from
 * opportunities, not from members — so the membership trigger alone would leave
 * exactly the three metrics `roi` is built on stale. Insert / update / delete,
 * and both sides of a re-attribution (old and new campaign), the same way the
 * line-item rollup handles re-parenting.
 *
 * Declared here rather than in `opportunity.hook.ts` on purpose: it is campaign
 * arithmetic that happens to be triggered by an opportunity write, and the
 * hooks barrel flattens each `*.hook.ts` default export regardless of which
 * object each entry names.
 *
 * `runAs: 'system'` (#2014, AGENTS.md rule 9). The trigger is a sales write —
 * a rep winning their own deal, a manager winning one on a marketing-owned
 * campaign — and neither may edit the campaign, so the metric write was
 * refused, logged and swallowed: the deal was won and the campaign's revenue
 * stayed 0. The recompute is the campaign's writer, not the rep's, so the
 * hook elevates; the opportunity write stays the caller's. Organization
 * (rule 10): every read is keyed to the triggering deal's campaign (and the
 * leads its members name), and the elevated `ctx.api` keeps the trigger's
 * tenant.
 */
const campaignAttributionRefresh: Hook = {
  name: 'campaign_attribution_refresh',
  object: 'crm_opportunity',
  events: ['afterInsert', 'afterUpdate', 'afterDelete'],
  priority: 810,
  async: true,
  onError: 'log',
  runAs: 'system',
  description: 'Recompute campaign metrics when an opportunity’s campaign attribution changes.',
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const { input } = ctx;
    const previous = ctx.previous;
    const campaignIds = Array.from(new Set([
      typeof input?.crm_campaign === 'string' ? input.crm_campaign : '',
      typeof previous?.crm_campaign === 'string' ? (previous.crm_campaign as string) : '',
    ].filter(Boolean)));
    for (const id of campaignIds) {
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

export default [campaignAttributionRefresh];
