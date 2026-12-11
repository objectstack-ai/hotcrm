// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ExpressionEngine } from '@objectstack/formula';
import { AccountApprovalFlow, AccountResubmitApprovalFlow } from '../src/sales/flows/account-approval.flow';
import { ResubmitAccountApprovalAction } from '../src/sales/actions/account.actions';
import { hotcrmStack, signUpPerson, notificationsTo, type Person } from './helpers/verify-stack';

/**
 * A rejected account can be corrected and sent back for approval (#2979).
 *
 * Measured on `origin/main` caa1e79 (`@objectstack/*` 19.0.0-next.6) before this
 * change, on the booted app: a manager rejects a rep's new account, the rep
 * edits it, and it stays `rejected` with no request. `account_approval` starts
 * on create only and `approval_status` is readonly to people, so nothing could
 * ever send it back, and #2978's deal-step block would hold it for good.
 *
 * Now **Resubmit for Approval** (`resubmit_account_approval`), offered on a
 * rejected account only, launches `account_resubmit_approval`, which opens a
 * new request in the same review. A save alone still sends nothing: the
 * button is the submission (the reasons are on the flow).
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@account-approval-resubmit.test', {
    name: 'Resubmit Account Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  // The bench `account_review` routes to, so every decision is a real approver's.
  manager = await signUpPerson(verify, 'manager@account-approval-resubmit.test', {
    name: 'Resubmit Account Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 180_000);

const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_account', { id }))[0]!;
const requests = (id: string): Promise<Rec[]> => verify.rows('sys_approval_request', { object_name: 'crm_account', record_id: id });
const pending = async (id: string): Promise<Rec[]> => (await requests(id)).filter((r) => r.status === 'pending');
/** The "approval requested" notices the manager holds — this file's only approver, and its tests run one at a time. */
const requested = (): Promise<Rec[]> => notificationsTo(verify, manager.id, 'approval.requested');

/** Long enough for a flow the last write fired to have opened its request, so "nothing opened" is read after it. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 750));

/** A rep's new account from the New form (a REST create): pending, with its one request. */
const newAccount = async (): Promise<string> => {
  const res = await verify.apiAs(rep.token, 'POST', '/data/crm_account', { name: `Resubmit Account ${++k}` });
  expect(res.status, await res.clone().text()).toBe(201);
  const body: Rec = await res.json();
  const id = String((body.record ?? body.data ?? body).id);
  expect((await stored(id)).approval_status).toBe('pending');
  return id;
};

/** Decide the account's one pending request as the manager, through the approvals door. */
const decide = async (id: string, verb: 'approve' | 'reject'): Promise<void> => {
  const [open] = await pending(id);
  expect(open, 'the account has no pending request to decide').toBeTruthy();
  const res = await verify.apiAs(manager.token, 'POST', `/approvals/requests/${open!.id}/${verb}`, { comment: `${verb} by test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await settle();
};

const rejectedAccount = async (): Promise<string> => {
  const id = await newAccount();
  await decide(id, 'reject');
  expect((await stored(id)).approval_status).toBe('rejected');
  return id;
};

/** Press Resubmit for Approval on the account, through the action door the console posts to. */
const resubmit = (id: string, who: Person = rep): Promise<Rec> =>
  verify.actions.run('crm_account', ResubmitAccountApprovalAction.name, { as: who.token, recordId: id }) as Promise<Rec>;

/** Whether the button is offered on `record` — the action's `visible`, through the platform's own evaluator. */
const offered = (record: Rec, allowEdit = true): boolean => {
  const result = ExpressionEngine.evaluate<boolean>(ResubmitAccountApprovalAction.visible as never, {
    record,
    user: { id: rep.id, positions: ['crm_sales_rep'] },
    permissions: { crm_account: { allowRead: true, allowEdit } } as never,
  } as never);
  expect(result.ok, `resubmit_account_approval.visible did not evaluate: ${JSON.stringify(result)}`).toBe(true);
  return (result as Rec).value === true;
};

describe('the dead end this closes', () => {
  it('saving a rejected account sends nothing: it stays rejected with no request', async () => {
    const id = await rejectedAccount();
    await verify.hooks.run('crm_account', 'update', { id, phone: '555-0100' }, { as: rep.token });
    await settle();
    expect((await stored(id)).approval_status).toBe('rejected');
    expect(await pending(id), 'a plain save re-opened the approval').toHaveLength(0);
  });
});

describe('Resubmit for Approval (#2979 acceptance 1)', () => {
  it('reject → edit → Resubmit: Pending, a NEW request the manager is told of, the rejection kept; approve → Approved', async () => {
    const id = await rejectedAccount();
    const before = (await requested()).length;
    await verify.hooks.run('crm_account', 'update', { id, phone: '555-0101' }, { as: rep.token });

    await resubmit(id);
    await vi.waitFor(async () => {
      expect((await stored(id)).approval_status).toBe('pending');
      expect(await pending(id), 'the resubmission opened no request').toHaveLength(1);
    }, { timeout: 15_000, interval: 100 });
    // The history keeps the earlier rejection beside the new request.
    expect((await requests(id)).map((r) => r.status).sort()).toEqual(['pending', 'rejected']);
    // The approver is asked as on create.
    await vi.waitFor(async () => {
      expect((await requested()).length, 'the manager was not told of the new request').toBeGreaterThan(before);
    }, { timeout: 15_000, interval: 100 });
    // A pending account is not offered the button again.
    expect(offered(await stored(id))).toBe(false);

    await decide(id, 'approve');
    expect((await stored(id)).approval_status).toBe('approved');
    expect((await requests(id)).map((r) => r.status).sort()).toEqual(['approved', 'rejected']);
    // The owner hears the verdict through the review's own notice.
    await vi.waitFor(async () => {
      const told = (await notificationsTo(verify, rep.id, 'account_approved'))
        .filter((n) => n.payload?.actionUrl === `/crm_account/${id}`);
      expect(told, 'the owner was not told of the approval').toHaveLength(1);
    }, { timeout: 15_000, interval: 100 });
  }, 60_000);

  it('a resubmission rejected again can be resubmitted again', async () => {
    const id = await rejectedAccount();
    await resubmit(id);
    await vi.waitFor(async () => expect(await pending(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
    await decide(id, 'reject');
    expect((await stored(id)).approval_status).toBe('rejected');
    expect(offered(await stored(id))).toBe(true);
    await resubmit(id);
    await vi.waitFor(async () => expect(await pending(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
    expect(await requests(id)).toHaveLength(3);
  }, 60_000);
});

describe('nothing else is offered it, and nothing else is resubmitted (#2979 acceptance 2)', () => {
  it('the button is drawn on a rejected account, to a person who may edit accounts, only', () => {
    expect(offered({ approval_status: 'rejected' })).toBe(true);
    expect(offered({ approval_status: 'rejected' }, false), 'offered to a person who cannot edit accounts').toBe(false);
    // Blank (older accounts, Convert Lead's, #2285) in every shape, approved, and pending.
    expect(offered({})).toBe(false);
    expect(offered({ approval_status: null })).toBe(false);
    expect(offered({ approval_status: '' })).toBe(false);
    expect(offered({ approval_status: 'approved' })).toBe(false);
    expect(offered({ approval_status: 'pending' })).toBe(false);
  });

  it.each([
    ['a blank account (an older one, or one Convert Lead created)', undefined],
    ['an approved account', 'approved'],
  ])('%s pressed past the button is refused, with nothing opened', async (_label, status) => {
    // Seeded: a seed row fires no flow and may state the readonly column, so
    // the account is exactly the shape named, with no request behind it.
    const [row] = await verify.seed('crm_account', [{ name: `Resubmit Account ${++k}`, owner_id: rep.id, ...(status ? { approval_status: status } : {}) }]);
    const id = String(row!.id);
    const run = await resubmit(id).catch((e: Rec) => e);
    expect(JSON.stringify(run)).toContain('Only a rejected account can be resubmitted');
    await settle();
    expect((await stored(id)).approval_status ?? null).toBe(status ?? null);
    expect(await requests(id)).toHaveLength(0);
  });

  it('a pending account pressed past the button keeps its one request', async () => {
    const id = await newAccount();
    const run = await resubmit(id).catch((e: Rec) => e);
    expect(JSON.stringify(run)).toContain('Only a rejected account can be resubmitted');
    await settle();
    expect(await requests(id)).toHaveLength(1);
    expect((await stored(id)).approval_status).toBe('pending');
  });
});

describe('the resubmission is the same review, not a copy of it', () => {
  const byId = (flow: typeof AccountApprovalFlow) => new Map((flow.nodes as Rec[]).map((n) => [n.id, n]));

  it('the review\'s nodes and edges are account_approval\'s own, after a re-check of the status', () => {
    const review = byId(AccountApprovalFlow);
    const resubmission = byId(AccountResubmitApprovalFlow);
    for (const [id, node] of review) {
      if (id === 'start' || id === 'get_account') continue;
      expect(resubmission.get(id), `the resubmission lost ${id}`).toBe(node);
    }
    const reviewEdges = (AccountApprovalFlow.edges as Rec[]).filter((e) => e.source !== 'start' && e.source !== 'get_account');
    for (const edge of reviewEdges) expect(AccountResubmitApprovalFlow.edges).toContain(edge);
    // Into the review only through the re-check.
    const into = (AccountResubmitApprovalFlow.edges as Rec[]).filter((e) => e.target === 'account_review');
    expect(into.map((e) => e.source)).toEqual(['check_rejected']);
  });

  it('runs as the person, started by the action; the create-time review stays insert-only', () => {
    expect(ResubmitAccountApprovalAction.type).toBe('flow');
    expect(AccountResubmitApprovalFlow.name).toBe('account_resubmit_approval');
    expect(ResubmitAccountApprovalAction.target).toBe(AccountResubmitApprovalFlow.name);
    expect(AccountResubmitApprovalFlow.runAs).toBe('user');
    const start = (AccountApprovalFlow.nodes as Rec[]).find((n) => n.id === 'start');
    expect(start?.config?.triggerType).toBe('record-after-create');
  });
});
