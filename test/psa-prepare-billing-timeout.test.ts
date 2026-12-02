// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { hotcrmStack, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';

/**
 * Prepare Billing cut off by the sandbox's wall clock (hotcrm#2621).
 *
 * A script body runs under a wall-clock ceiling: the larger of its own
 * `timeoutMs` (30 s here) and `OS_SANDBOX_WALL_CEILING_MS`, read when the
 * sandbox runner is built at boot. This file lowers both to 1.5 s, the action's
 * `timeoutMs` on this process's copy of the artifact, before the boot. A run on a
 * project with many unbilled rows can reach it while it is stamping them.
 * Measured on the first version of the action, which wrote with no
 * transaction, by the independent review of PR #2926 at this ceiling and this
 * size: the run answered 500 and left a full 18,000 step with 42 of its 120
 * rows stamped, and the retry billed the other 78 again on a second step.
 *
 * Its own file, so the lowered ceiling (1.5 s) reaches this boot only. The
 * stamps are now written in batches, so 120 rows no longer reach 1.5 s on
 * their own; a slow database is stood in for by an engine-registered hook
 * that holds each stamped row's write 50 ms while it is armed (the ceiling
 * counts that wait: it bounds wall time). The run commits in one platform
 * transaction, so the cut-off run leaves no step and no stamp, and a later
 * run bills each row once.
 */
process.env.OS_SANDBOX_WALL_CEILING_MS = '1500';

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let pm: Person;
let member: Person;
let k = 0;
const SLOW_PACKAGE = 'test.psa-prepare-billing-timeout';
const slow = { armed: false };

/** Every copy of Prepare Billing's declaration in the built artifact, its limit lowered to 1.5 s. */
const lowerLimit = (node: unknown, seen = new Set<unknown>()): number => {
  if (!node || typeof node !== 'object' || seen.has(node)) return 0;
  seen.add(node);
  const r = node as Rec;
  let n = 0;
  if (r.name === 'prepare_billing' && r.body && typeof r.body === 'object') {
    r.body.timeoutMs = 1500;
    n += 1;
  }
  for (const v of Object.values(r)) n += lowerLimit(v, seen);
  return n;
};

beforeAll(async () => {
  expect(lowerLimit(artifact), 'fixture: the action was found in the artifact').toBeGreaterThan(0);
  verify = await hotcrmStack();
  admin = await verify.signIn();
  pm = await signUpPerson(verify, 'pm@psa-prepare-billing-timeout.test', {
    name: 'Timeout PM', positions: ['crm_project_manager'], permissionSets: ['project_manager'],
  });
  member = await signUpPerson(verify, 'member@psa-prepare-billing-timeout.test', {
    name: 'Timeout Consultant', positions: ['crm_project_member'], permissionSets: ['project_member'],
  });
  verify.kernel.getService<Rec>('objectql').registerHook('beforeUpdate', async (ctx: Rec) => {
    const data = ctx.input?.data ?? ctx.input;
    if (!slow.armed || !data?.crm_billing_milestone) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }, { object: 'crm_time_entry', priority: 10, packageId: SLOW_PACKAGE });
}, 180_000);

afterAll(() => {
  verify?.kernel.getService<Rec>('objectql').unregisterHooksByPackage?.(SLOW_PACKAGE);
});

const prepare = async (projectId: string, through: string) => {
  const res = await verify.raw('/api/v1/actions/crm_project/prepare_billing', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${pm.token}` },
    body: JSON.stringify({ recordId: projectId, params: { through_date: through } }),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};

describe('a run cut off by the wall clock (hotcrm#2621)', () => {
  it('120 hours, a 1.5 s ceiling and a slow write: the run is cut off, no step and no stamp is left, and a smaller run then bills each row once', async () => {
    const [order] = await verify.rows('crm_sales_order', {});
    const rate = await verify.hooks.run('crm_rate_card', 'insert', {
      name: `Timeout rate ${++k}`, seniority: 'senior', unit: 'hour', cost_rate: 60, bill_rate: 150,
    }, { as: admin });
    const project = await verify.hooks.run('crm_project', 'insert', {
      name: `Timeout ${++k}`, kind: 'delivery', billing_type: 'time_and_materials', crm_account: order!.crm_account, crm_sales_order: order!.id,
    }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: pm.id, responsibility: 'project_manager', rate_card: rate.id }, { as: pm.token });
    await verify.hooks.run('crm_project_member', 'insert', { crm_project: project.id, person: member.id, responsibility: 'consultant', rate_card: rate.id }, { as: pm.token });
    const sheet = await systemInsert(verify, 'crm_timesheet', {
      owner_id: member.id, crm_project: project.id, period_start: '2026-03-02', period_end: '2026-03-08', status: 'approved',
    });
    const ids: string[] = [];
    for (let i = 0; i < 120; i++) {
      // 20 on Monday, 100 spread over the rest of the week.
      const date = i < 20 ? '2026-03-02' : `2026-03-0${3 + (i % 5)}`;
      ids.push((await systemInsert(verify, 'crm_time_entry', { crm_timesheet: sheet.id, entry_date: date, hours: 1, is_billable: true })).id);
    }
    const stamped = async (): Promise<Rec[]> =>
      (await verify.rows('crm_time_entry', { crm_timesheet: sheet.id })).filter((r) => r.crm_billing_milestone);

    slow.armed = true;
    let cut;
    try {
      cut = await prepare(project.id, '2026-03-08');
    } finally {
      slow.armed = false;
    }
    expect(cut.status, `the run did not reach the ceiling: ${JSON.stringify(cut.body)}`).not.toBe(200);
    expect(await verify.rows('crm_billing_milestone', { crm_project: project.id }), 'no step').toEqual([]);
    expect(await stamped(), 'no stamp').toEqual([]);

    // Monday's 20 then, at the database's own speed: billed once, the rest untouched.
    const small = await prepare(project.id, '2026-03-02');
    expect(small.status, JSON.stringify(small.body)).toBe(200);
    const steps = await verify.rows('crm_billing_milestone', { crm_project: project.id });
    expect(steps.map((s) => s.planned_amount)).toEqual([3000]);
    const on = await stamped();
    expect(on).toHaveLength(20);
    for (const r of on) expect(r.crm_billing_milestone).toBe(steps[0]!.id);
    // The cut-off run's held writes (120 × 50 ms) have long finished by now:
    // nothing of it surfaced after the fact either.
    await new Promise((resolve) => setTimeout(resolve, 7000));
    expect((await verify.rows('crm_billing_milestone', { crm_project: project.id })).map((s) => s.id)).toEqual([steps[0]!.id]);
    expect(await stamped()).toHaveLength(20);
    expect(ids).toHaveLength(120);
  }, 120_000);
});
