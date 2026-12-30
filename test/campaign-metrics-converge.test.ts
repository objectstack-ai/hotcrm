// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  hotcrmStack, signUpPerson, systemInsert, daysFromNow, type Person,
} from './helpers/verify-stack';
import { submitAndConfirm } from './helpers/enroll-members';

type Rec = Record<string, any>;

/**
 * The campaign metric block converges after overlapping refreshes (#2816).
 *
 * The four refresh hooks (`campaign_member_metrics_refresh`,
 * `campaign_attribution_refresh`, `campaign_lead_conversion_refresh`,
 * `campaign_metrics_refresh`) are `async: true`: each write that fires one
 * returns before it runs, so a bulk enrolment starts one refresh per member and
 * they overlap. Measured on a dev server: after Enroll Members added 11 leads to
 * a campaign of 2, the member list held 13 rows and the campaign showed Number
 * Sent 12 and Number of Leads 11, until the next membership change. A refresh
 * that read before the last insert landed had written last.
 *
 * On this test stack the race does not happen by itself: the in-process engine
 * answers the overlapping reads in order (measured, 0 stale endings in 10
 * Enroll Members runs and 10 batches of 11 concurrent inserts, before the fix).
 * So each case STAGES the losing interleaving instead: it holds the first
 * metric write a batch produces until every other refresh has written, then
 * lets it land. That write carries a reading taken before the batch finished.
 * Before #2816 it stayed the campaign's numbers; now the run that wrote it reads
 * again and corrects them. Each case first checks that the write it held really
 * was stale, so a case that staged nothing fails instead of passing.
 */

let verify: VerifyStack;
let marketer: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  marketer = await signUpPerson(verify, 'marketer@campaign-metrics-converge.test', {
    name: 'Marketing User', positions: ['crm_marketing_user'], permissionSets: ['marketing_user'],
  });
}, 120_000);

const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const settlesAt = (campaignId: string, expected: Rec) =>
  vi.waitFor(async () => expect(await stored('crm_campaign', campaignId)).toMatchObject(expected), { timeout: 10_000, interval: 50 });

const campaignOf = async (): Promise<Rec> =>
  (await verify.seed('crm_campaign', [{
    name: `Converge ${++k}`, status: 'in_progress', start_date: daysFromNow(-7), end_date: daysFromNow(30), owner_id: marketer.id,
  }]))[0]!;

const leads = async (n: number): Promise<Rec[]> => {
  const out: Rec[] = [];
  for (let i = 0; i < n; i += 1) {
    const j = ++k;
    out.push((await verify.seed('crm_lead', [{
      first_name: 'Rae', last_name: `Converge ${j}`, company: `Converge Co ${j}`, email: `rae${j}@campaign-metrics-converge.test`,
      status: 'new', is_converted: false, email_opt_out: false, owner_id: marketer.id,
    }]))[0]!);
  }
  return out;
};

const enroll = (campaign: Rec, lead: Rec): Promise<Rec> =>
  verify.hooks.run('crm_campaign_member', 'insert', { crm_campaign: campaign.id, status: 'sent', crm_lead: lead.id }, { as: marketer.token });

/**
 * Hold the first metric write the engine receives for `campaignId` until
 * `release()`. `held` resolves with what that write carried once it is held.
 * Every later write passes straight through, including the engine's own
 * re-entry of the held call once it is let go.
 */
function holdFirstMetricWrite(campaignId: string) {
  const ql = verify.kernel.getService<Rec>('objectql');
  const real = ql.update.bind(ql) as (...args: unknown[]) => Promise<unknown>;
  let open!: () => void;
  const gate = new Promise<void>((r) => { open = r; });
  let onHeld!: (doc: Rec) => void;
  const held = new Promise<Rec>((r) => { onHeld = r; });
  let landed: Promise<unknown> = Promise.resolve();
  let taken = false;
  const spy = vi.spyOn(ql, 'update').mockImplementation(((...args: unknown[]) => {
    const doc = args[1] as Rec | undefined;
    if (!taken && args[0] === 'crm_campaign' && doc?.id === campaignId && 'num_sent' in doc) {
      taken = true;
      onHeld({ ...doc });
      landed = gate.then(() => real(...args));
      return landed;
    }
    return real(...args);
  }) as never);
  return {
    held,
    /** Let the held write land, and wait until the engine has stored it. */
    release: async () => { open(); await landed.catch(() => undefined); },
    restore: () => spy.mockRestore(),
  };
}

/** What the campaign's members add up to, counted off the rows themselves. */
const countedFrom = async (campaignId: string) => {
  const rows = await verify.rows('crm_campaign_member', { crm_campaign: campaignId });
  return {
    num_sent: rows.length,
    num_leads: new Set(rows.map((r) => r.crm_lead).filter(Boolean)).size,
    num_responses: rows.filter((r) => r.has_responded === true).length,
  };
};

/**
 * Stage the race on `campaignId` around `batch`, and return the counters the
 * campaign ends on next to what its member rows add up to.
 */
async function raced(campaignId: string, batch: (held: Promise<Rec>) => Promise<unknown>) {
  const hold = holdFirstMetricWrite(campaignId);
  try {
    await batch(hold.held);
    const stale = await hold.held;
    const counted = await countedFrom(campaignId);
    // Every other refresh has written: the newest reading is stored.
    await settlesAt(campaignId, counted);
    expect(stale.num_sent, 'the held write already counted every member, so nothing was staged').toBeLessThan(counted.num_sent);
    await hold.release();
    return { stale, counted };
  } finally {
    hold.restore();
  }
}

describe('the campaign counters converge after a bulk enrolment (#2816)', () => {
  it('11 members enrolled at once: the counters end equal to the member rows', async () => {
    const campaign = await campaignOf();
    for (const lead of await leads(2)) await enroll(campaign, lead);
    await settlesAt(campaign.id, { num_sent: 2, num_leads: 2 });
    const batch = await leads(11);

    // The first member's refresh is held at its write before the other ten are
    // enrolled at once. Launching all eleven together left it to timing whether
    // that refresh read before the last insert landed: when it read after, the
    // held write was not stale and the case staged nothing (measured on the
    // hotcrm#3214 branch: 4 of 9 runs). The deal case below stages it the same way.
    const [first, ...rest] = batch;
    const { counted } = await raced(campaign.id, async (held) => {
      await enroll(campaign, first!);
      await held;
      await Promise.all(rest.map((lead) => enroll(campaign, lead)));
    });

    expect(counted).toMatchObject({ num_sent: 13, num_leads: 13 });
    await settlesAt(campaign.id, counted);
    // And it stays there: no write still in flight puts an older reading back.
    await new Promise((r) => setTimeout(r, 300));
    expect(await stored('crm_campaign', campaign.id)).toMatchObject(counted);
  }, 60_000);

  it('Enroll Members, as the console runs it: the counters end equal to the member rows', async () => {
    const campaign = await campaignOf();
    for (const lead of await leads(2)) await enroll(campaign, lead);
    await settlesAt(campaign.id, { num_sent: 2, num_leads: 2 });
    await leads(11);

    const { counted } = await raced(campaign.id, async () => {
      const run = await verify.flows.run('campaign_enrollment', { recordId: campaign.id }, { as: marketer.token });
      expect(run.status, 'campaign_enrollment did not pause on its screen').toBe('paused');
      await submitAndConfirm(verify, run, { memberSource: 'leads', leadStatus: 'new', contactDepartment: 'engineering' }, marketer.token);
    });

    // Every lead this marketer sees in status New joins, the 11 above among them.
    expect(counted.num_sent).toBeGreaterThanOrEqual(13);
    await settlesAt(campaign.id, counted);
    await new Promise((r) => setTimeout(r, 300));
    expect(await stored('crm_campaign', campaign.id)).toMatchObject(counted);
  }, 60_000);

  /**
   * The same recompute block runs in the opportunity-side refresh, so the fix
   * holds there too: two deals won back to back, the first one's refresh
   * held at its write until the second one's refresh has written.
   */
  it('two deals won back to back: the won count and revenue end complete', async () => {
    const campaign = await campaignOf();
    const [account] = await verify.seed('crm_account', [{ name: `Converge Account ${++k}`, owner_id: marketer.id }]);
    const deal = (amount: number) => systemInsert(verify, 'crm_opportunity', {
      name: `Converge Deal ${++k}`, amount, stage: 'closed_won', win_reason: 'better_price', close_date: daysFromNow(-1),
      crm_account: account!.id, crm_campaign: campaign.id, owner_id: marketer.id,
    });
    const hold = holdFirstMetricWrite(campaign.id);
    try {
      await deal(100);
      const stale = await hold.held;
      await deal(1_000);
      await settlesAt(campaign.id, { num_opportunities: 2, num_won_opportunities: 2, actual_revenue: 1_100 });
      expect(stale.num_won_opportunities, 'the held write already counted both deals, so nothing was staged').toBeLessThan(2);
      await hold.release();
    } finally {
      hold.restore();
    }
    await settlesAt(campaign.id, { num_opportunities: 2, num_won_opportunities: 2, actual_revenue: 1_100 });
    await new Promise((r) => setTimeout(r, 300));
    expect(await stored('crm_campaign', campaign.id)).toMatchObject({ num_won_opportunities: 2, actual_revenue: 1_100 });
  }, 60_000);
});
