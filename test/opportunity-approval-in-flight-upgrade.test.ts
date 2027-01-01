// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, afterAll, vi } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { bootOptions, buildArtifactAgain, type Person } from './helpers/verify-stack';
import { OpportunityApprovalFlowBefore3206 } from './fixtures/opportunity-approval-flow-before-3206';

type Rec = Record<string, any>;

/**
 * A Large Deal Approval opened before hotcrm#3206 finishes and unlocks after
 * the upgrade (the card's STOP question: "After the flow change, can
 * approvals already pending finish and unlock normally?").
 *
 * How it is measured: two boots over ONE SQLite database file.
 *
 *   1. the install before the upgrade: the app with `opportunity_approval` as
 *      it shipped before #3206 (`./fixtures/`, sent on save, both levels
 *      `lockRecord: true`). A rep's save raises two deals over the line and
 *      each request opens, the deal locked;
 *   2. the upgrade: every package re-installed at a new version with the
 *      shipped flow, on the same database.
 *
 * After 2, each deal is still locked by its old request (the platform judges a
 * request's lock off the node configuration it was opened with), and its run
 * resumes on the node it suspended at: a 600,000 deal goes on from the manager
 * to the director and lands `approved` at the amount it was sent at; a
 * rejected one lands `rejected`. Either way the deal is unlocked: the rep's
 * next edit is written.
 */

const databaseFile = join(mkdtempSync(join(tmpdir(), 'hotcrm-opp-approval-upgrade-')), 'install.db');

/** The artifact with every package's manifest at `version`. */
const atVersion = (base: Rec, version: string): Rec => ({
  ...base,
  ...(base.manifest ? { manifest: { ...base.manifest, version } } : {}),
  packages: (base.packages as Rec[]).map((p) => ({ ...p, manifest: { ...p.manifest, version } })),
});

/** The artifact with the app package's `opportunity_approval` as it was before #3206. */
const beforeUpgrade = (base: Rec): Rec => ({
  ...base,
  packages: (base.packages as Rec[]).map((p) => (p.manifest?.id !== 'app.objectstack.hotcrm' ? p : {
    ...p,
    manifest: {
      ...p.manifest,
      flows: (p.manifest.flows as Rec[]).map((f) => (f.name === 'opportunity_approval' ? OpportunityApprovalFlowBefore3206 : f)),
    },
  })),
});

let live: VerifyStack | undefined;
const boot = async (artifact: Rec): Promise<VerifyStack> => {
  live = await bootStack(artifact as never, bootOptions({ databaseFile }));
  return live;
};
const stop = async (): Promise<void> => {
  await live?.stop();
  live = undefined;
};
afterAll(stop);

const EMAILS = { rep: 'rep@in-flight-upgrade.test', manager: 'manager@in-flight-upgrade.test', director: 'director@in-flight-upgrade.test' };
const PASSWORD = 'in-flight-upgrade-Pw1!';
let ids: { big: string; rejected: string } | undefined;
let people: Record<keyof typeof EMAILS, string> | undefined;

const stored = async (stack: VerifyStack, id: string): Promise<Rec> => (await stack.rows('crm_opportunity', { id }))[0]!;
const pendingOf = async (stack: VerifyStack, id: string): Promise<Rec[]> =>
  (await stack.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id })).filter((r) => r.status === 'pending');
const refusalOf = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);
const waitPending = (stack: VerifyStack, id: string): Promise<Rec> => vi.waitFor(async () => {
  const open = await pendingOf(stack, id);
  expect(open).toHaveLength(1);
  return open[0]!;
}, { timeout: 15_000, interval: 100 });
const decide = async (stack: VerifyStack, token: string, id: string, verb: 'approve' | 'reject'): Promise<void> => {
  const open = await waitPending(stack, id);
  const res = await stack.apiAs(token, 'POST', `/approvals/requests/${open.id}/${verb}`, { comment: `${verb} after the upgrade.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await vi.waitFor(async () => expect((await pendingOf(stack, id)).map((r) => r.id)).not.toContain(open.id), { timeout: 15_000, interval: 100 });
};

describe('a request opened before #3206 finishes and unlocks after the upgrade', { timeout: 300_000 }, () => {
  it('before the upgrade: a save sends each deal for approval and locks it', async () => {
    const stack = await boot(beforeUpgrade((await buildArtifactAgain()) as Rec));
    const signUp = async (email: string, name: string, positions: string[], permissionSets: string[]): Promise<Person> => {
      const token = await stack.signUp(email, PASSWORD, name);
      const id = String((await stack.contextFor(token)).userId);
      const org = (await stack.contextFor(token)).tenantId;
      for (const position of positions) await stack.seed('sys_user_position', [{ user_id: id, position, ...(org ? { organization_id: String(org) } : {}) }]);
      for (const set of permissionSets) await stack.seed('sys_user_permission_set', [{ user_id: id, permission_set: set }]);
      return { token, id };
    };
    const rep = await signUp(EMAILS.rep, 'Upgrade Rep', ['crm_sales_rep'], ['sales_rep']);
    const manager = await signUp(EMAILS.manager, 'Upgrade Manager', ['crm_sales_manager'], ['sales_manager']);
    const director = await signUp(EMAILS.director, 'Upgrade Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
    people = { rep: rep.id, manager: manager.id, director: director.id };
    const [account] = await stack.seed('crm_account', [{ name: 'Upgrade Co', owner_id: rep.id, approval_status: 'approved' }]);
    const [big, rejected] = await stack.seed('crm_opportunity', [
      { name: 'Upgrade Big Deal', stage: 'prospecting', amount: 10_000, close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id },
      { name: 'Upgrade Rejected Deal', stage: 'prospecting', amount: 10_000, close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id },
    ]);
    ids = { big: String(big!.id), rejected: String(rejected!.id) };
    await stack.hooks.run('crm_opportunity', 'update', { id: ids.big, amount: 600_000 }, { as: rep.token });
    await stack.hooks.run('crm_opportunity', 'update', { id: ids.rejected, amount: 200_000 }, { as: rep.token });
    for (const id of [ids.big, ids.rejected]) {
      await waitPending(stack, id);
      expect((await stored(stack, id)).approval_status).toBe('pending');
      const locked = await refusalOf(stack.hooks.run('crm_opportunity', 'update', { id, description: 'edit while pending' }, { as: rep.token }));
      expect(locked?.code, 'the old request locks the deal').toBe('RECORD_LOCKED');
    }
    await stop();
  });

  it('after the upgrade: still locked until decided, then decided as before and unlocked', async () => {
    const stack = await boot(atVersion((await buildArtifactAgain()) as Rec, '7.99.0'));
    expect(ids && people).toBeTruthy();
    const rep = await stack.signIn(EMAILS.rep, PASSWORD);
    const manager = await stack.signIn(EMAILS.manager, PASSWORD);
    const director = await stack.signIn(EMAILS.director, PASSWORD);

    for (const id of [ids!.big, ids!.rejected]) {
      expect(await pendingOf(stack, id), 'the request survived the upgrade').toHaveLength(1);
      const locked = await refusalOf(stack.hooks.run('crm_opportunity', 'update', { id, description: 'edit after the upgrade' }, { as: rep }));
      expect(locked?.code, 'the old request still locks the deal').toBe('RECORD_LOCKED');
    }

    // 600,000: the manager approves, the run goes on to the director, the director approves.
    await decide(stack, manager, ids!.big, 'approve');
    const directorStep = await waitPending(stack, ids!.big);
    expect(String(directorStep.pending_approvers ?? '')).toContain(people!.director);
    await decide(stack, director, ids!.big, 'approve');
    await vi.waitFor(async () => expect(await stored(stack, ids!.big)).toMatchObject({ approval_status: 'approved', approved_amount: 600_000 }),
      { timeout: 15_000, interval: 100 });
    expect(await refusalOf(stack.hooks.run('crm_opportunity', 'update', { id: ids!.big, description: 'unlocked' }, { as: rep })),
      'approved: the deal is unlocked').toBeNull();

    // 200,000: the manager rejects; the deal is handed back unlocked.
    await decide(stack, manager, ids!.rejected, 'reject');
    await vi.waitFor(async () => expect((await stored(stack, ids!.rejected)).approval_status).toBe('rejected'), { timeout: 15_000, interval: 100 });
    expect(await refusalOf(stack.hooks.run('crm_opportunity', 'update', { id: ids!.rejected, description: 'unlocked' }, { as: rep })),
      'rejected: the deal is unlocked').toBeNull();
    expect(await pendingOf(stack, ids!.rejected), 'a save after the upgrade sends nothing').toHaveLength(0);
    await stop();
  });
});
