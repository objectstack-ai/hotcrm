// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { OpportunityApprovedAdvanceFlow } from '../src/revenue/flows/opportunity-approved-advance.flow';

/**
 * Large Deal Approval is submitted by the rep with Submit for Approval, and
 * the deal is not locked while it is pending (hotcrm#3206, Part of #3205).
 *
 * Driven on the booted app, through the real hooks, flows and the action
 * door, against the card's acceptance:
 *  - saving a deal over 100,000 opens no request and locks nothing;
 *  - Submit for Approval reaches the sales manager, and over 500,000 the
 *    director after the manager;
 *  - while pending, lines and the Amount still change, and the Approved Amount
 *    is the amount at submission;
 *  - before approval a quote draft is generated and the stage stays; the deal
 *    cannot move to Proposal or close won, and its quote cannot go to review;
 *  - approved, a deal with a quote moves to Proposal by itself
 *    (`opportunity_approved_advance`);
 *  - a deal with no quote closes won after approval, and above its Approved
 *    Amount it is refused;
 *  - a sales manager's deal goes to their direct manager.
 */

type Rec = Record<string, any>;

const CASE_BUDGET = 60_000;

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let manager2: Person;
let director: Person;
let accountId: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@opportunity-manual-approval.test', {
    name: 'Manual Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  manager = await signUpPerson(verify, 'manager@opportunity-manual-approval.test', {
    name: 'Manual Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  manager2 = await signUpPerson(verify, 'manager2@opportunity-manual-approval.test', {
    name: 'Manual Manager Two', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  director = await signUpPerson(verify, 'director@opportunity-manual-approval.test', {
    name: 'Manual Director', positions: ['crm_sales_director'], permissionSets: ['sales_leadership', 'sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Manual Approval Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
}, 180_000);

const as = (p: Person) => ({ as: p.token });
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_opportunity', { id }))[0]!;
const requests = (id: string): Promise<Rec[]> => verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id });
const pending = async (id: string): Promise<Rec[]> => (await requests(id)).filter((r) => r.status === 'pending');
const refusalOf = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 750));
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
const expectRefused = (err: Rec | null, code: string, status: number, reason?: string): void => {
  expect(err, 'the write went through').toBeTruthy();
  expect([err!.code, err!.status ?? err!.statusCode]).toEqual([code, status]);
  // The sentence the console shows, by its reason's English (the card quotes
  // each one; the other packs translate the same reason).
  if (reason) expect(String(err!.userMessage ?? err!.message)).toContain(SENTENCES[reason]!);
};

const SENTENCES: Record<string, string> = {
  large_stage: 'This opportunity must be approved before it can move to this stage.',
  large_pending: 'An opportunity of 100,000 or more must be approved before it can be Closed Won.',
  large_above_approved: "The opportunity's Amount is above its Approved Amount. Submit it for approval again.",
  submit_pending: 'This opportunity is already pending approval.',
  submit_under_line: 'An opportunity under 100,000 needs no approval.',
  submit_closed: 'A closed opportunity cannot be submitted for approval.',
  submit_approved: 'This opportunity is already approved for 150,000',
  submit_other_pending: 'This opportunity has a Qualification or Status Change approval pending.',
  deal_unapproved: 'The opportunity this quote belongs to must be approved before the quote can be submitted for review.',
};

/** The deal's one pending request, once it has opened. */
const pendingRequest = (id: string): Promise<Rec> => vi.waitFor(async () => {
  const open = await pending(id);
  expect(open, 'one pending request').toHaveLength(1);
  expect((await stored(id)).approval_status).toBe('pending');
  return open[0]!;
}, { timeout: 15_000, interval: 100 });

const decide = async (id: string, who: Person, verb: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const [open] = await pending(id);
  expect(open, 'no pending request to act on').toBeTruthy();
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open!.id}/${verb}`, { comment: `${verb} by test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await vi.waitFor(async () => expect((await pending(id)).map((r) => r.id)).not.toContain(open!.id), { timeout: 15_000, interval: 100 });
  await settle();
};

/** Submit for Approval, through the real action door, as `who`. */
const submit = (id: string, who: Person = rep): Promise<unknown> =>
  verify.actions.run('crm_opportunity', 'submit_opportunity_approval', { as: who.token, recordId: id, params: {} });

const deal = async (amount: number, extra: Rec = {}): Promise<string> => {
  const [d] = await verify.seed('crm_opportunity', [{
    name: `Manual Deal ${++k}`, stage: 'prospecting', amount: 10_000, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id, ...extra,
  }]);
  const id = String(d!.id);
  if (amount !== 10_000) await verify.hooks.run('crm_opportunity', 'update', { id, amount }, as(rep));
  return id;
};

const closeWon = (id: string, who: Person = rep, extra: Rec = {}): Promise<unknown> =>
  verify.hooks.run('crm_opportunity', 'update', { id, stage: 'closed_won', win_reason: 'best_fit', ...extra }, as(who));

const quoteFor = async (id: string, status = 'draft'): Promise<string> => {
  const [q] = await verify.seed('crm_quote', [{
    name: `Manual Quote ${++k}`, crm_opportunity: id, crm_account: accountId, status, subtotal: 300_000, owner_id: rep.id,
  }]);
  return String(q!.id);
};

describe('a save never submits, and nothing locks', () => {
  it('the card: 10,000 raised to 772,000 by a save opens no request and the deal stays editable', async () => {
    const id = await deal(772_000);
    await settle();
    expect(await requests(id), 'a save opens no request').toHaveLength(0);
    expect(await stored(id)).toMatchObject({ amount: 772_000, approval_status: 'not_required' });
    expect(await refusalOf(verify.hooks.run('crm_opportunity', 'update', { id, amount: 780_000, stage: 'needs_analysis' }, as(rep)))).toBeNull();
    await settle();
    expect(await requests(id)).toHaveLength(0);
  }, CASE_BUDGET);

  it('Submit for Approval reaches the manager; pending, the deal is still edited; over 500,000 the director follows', async () => {
    const id = await deal(772_000);
    await submit(id);
    const request = await pendingRequest(id);
    expect(slate(request)).toEqual(expect.arrayContaining([manager.id, manager2.id]));
    expect(slate(request)).not.toContain(rep.id);
    expect(await stored(id)).toMatchObject({ approval_amount: 772_000, submitted_by: rep.id, approval_requested: false });

    // Not locked: the rep raises the amount and moves between the early stages.
    expect(await refusalOf(verify.hooks.run('crm_opportunity', 'update', { id, amount: 800_000, stage: 'qualification' }, as(rep)))).toBeNull();
    expect((await stored(id)).amount).toBe(800_000);
    // …but not into Proposal, and not to Closed Won.
    expectRefused(await refusalOf(verify.hooks.run('crm_opportunity', 'update', { id, stage: 'proposal' }, as(rep))), 'RECORD_LOCKED', 409, 'large_stage');
    expectRefused(await refusalOf(closeWon(id)), 'RECORD_LOCKED', 409, 'large_pending');
    // A second submission while pending is refused with a sentence.
    expectRefused(await refusalOf(submit(id)), 'VALIDATION_FAILED', 400, 'submit_pending');

    await decide(id, manager, 'approve');
    const directorStep = await pendingRequest(id);
    expect(slate(directorStep)).toContain(director.id);
    await decide(id, director, 'approve');
    await vi.waitFor(async () => {
      const row = await stored(id);
      expect(row.approval_status).toBe('approved');
      expect(row.approved_amount, 'the amount at submission, not at approval').toBe(772_000);
    }, { timeout: 15_000, interval: 100 });
    expect((await stored(id)).stage, 'no quote: the stage is kept').toBe('qualification');
    // 800,000 is above the 772,000 approved: Closed Won asks for a new submission.
    expectRefused(await refusalOf(closeWon(id)), 'RECORD_LOCKED', 409, 'large_above_approved');
    expect(await refusalOf(closeWon(id, rep, { amount: 772_000 })), 'at the approved amount it closes won').toBeNull();
  }, CASE_BUDGET);

  it('a 300,000 deal is the manager\'s alone; a rejection is resubmitted with the button, never by a save', async () => {
    const id = await deal(300_000);
    await submit(id);
    await pendingRequest(id);
    await decide(id, manager, 'reject');
    await vi.waitFor(async () => expect((await stored(id)).approval_status).toBe('rejected'), { timeout: 15_000, interval: 100 });
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 310_000 }, as(rep));
    await settle();
    expect(await pending(id), 'a save after a rejection opens nothing').toHaveLength(0);
    await submit(id);
    await pendingRequest(id);
    await decide(id, manager2, 'approve');
    await vi.waitFor(async () => expect(await stored(id)).toMatchObject({ approval_status: 'approved', approved_amount: 310_000 }), { timeout: 15_000, interval: 100 });
    expect(await pending(id), 'no director step at 310,000').toHaveLength(0);
    expect(await refusalOf(closeWon(id))).toBeNull();
  }, CASE_BUDGET);

  it('the submitter recalls; the deal is handed back and submitted again', async () => {
    const id = await deal(200_000);
    await submit(id);
    await pendingRequest(id);
    await decide(id, rep, 'recall');
    await vi.waitFor(async () => expect((await stored(id)).approval_status).not.toBe('pending'), { timeout: 15_000, interval: 100 });
    await submit(id);
    await pendingRequest(id);
  }, CASE_BUDGET);
});

describe('what Submit for Approval refuses', () => {
  it('under the line, closed, or already approved for at least its Amount', async () => {
    const small = await deal(50_000);
    expectRefused(await refusalOf(submit(small)), 'VALIDATION_FAILED', 400, 'submit_under_line');
    const lost = await deal(150_000);
    await verify.hooks.run('crm_opportunity', 'update', { id: lost, stage: 'closed_lost', loss_reason: 'price' }, as(rep));
    expectRefused(await refusalOf(submit(lost)), 'VALIDATION_FAILED', 400, 'submit_closed');
    const approved = await deal(150_000);
    await systemUpdate(verify, 'crm_opportunity', { id: approved, approval_status: 'approved', approved_amount: 150_000 });
    expectRefused(await refusalOf(submit(approved)), 'VALIDATION_FAILED', 400, 'submit_approved');
    expect(await requests(small)).toHaveLength(0);
  }, CASE_BUDGET);

  it('a Status Change approval pending: refused with a sentence, nothing opened', async () => {
    const id = await deal(150_000);
    await systemUpdate(verify, 'crm_opportunity', { id, status_change_approval_status: 'pending' });
    expectRefused(await refusalOf(submit(id)), 'VALIDATION_FAILED', 400, 'submit_other_pending');
    await settle();
    expect(await requests(id)).toHaveLength(0);
  }, CASE_BUDGET);
});

describe('quotes before and after the approval', () => {
  it('a draft is kept, its review waits for the deal, and approval moves the deal to Proposal', async () => {
    const id = await deal(300_000, { stage: 'needs_analysis' });
    const quote = await quoteFor(id);
    expectRefused(
      await refusalOf(verify.hooks.run('crm_quote', 'update', { id: quote, status: 'in_review' }, as(rep))),
      'RECORD_LOCKED', 409, 'deal_unapproved',
    );
    expect((await stored(id)).stage).toBe('needs_analysis');
    await submit(id);
    await pendingRequest(id);
    expectRefused(
      await refusalOf(verify.hooks.run('crm_quote', 'update', { id: quote, status: 'in_review' }, as(rep))),
      'RECORD_LOCKED', 409, 'deal_unapproved',
    );
    await decide(id, manager, 'approve');
    await vi.waitFor(async () => expect(await stored(id)).toMatchObject({ approval_status: 'approved', stage: 'proposal' }), { timeout: 15_000, interval: 100 });
    expect(await refusalOf(verify.hooks.run('crm_quote', 'update', { id: quote, status: 'in_review' }, as(rep)))).toBeNull();
  }, CASE_BUDGET);

  it('approved with no quote yet: the deal keeps its stage', async () => {
    expect(OpportunityApprovedAdvanceFlow.name).toBe('opportunity_approved_advance');
    const id = await deal(300_000, { stage: 'needs_analysis' });
    await submit(id);
    await pendingRequest(id);
    await decide(id, manager, 'approve');
    await vi.waitFor(async () => expect((await stored(id)).approval_status).toBe('approved'), { timeout: 15_000, interval: 100 });
    await new Promise((r) => setTimeout(r, 750));
    expect((await stored(id)).stage).toBe('needs_analysis');
  }, CASE_BUDGET);

  it('a deal under the line: its quote goes to review as before', async () => {
    const id = await deal(50_000);
    const quote = await quoteFor(id);
    expect(await refusalOf(verify.hooks.run('crm_quote', 'update', { id: quote, status: 'in_review' }, as(rep)))).toBeNull();
  }, CASE_BUDGET);
});

describe('a sales manager\'s own deal', () => {
  it('goes to their direct manager, not to the other sales managers', async () => {
    await systemUpdate(verify, 'sys_user', { id: manager.id, manager_id: director.id });
    try {
      const [d] = await verify.seed('crm_opportunity', [{
        name: `Manager Deal ${++k}`, stage: 'prospecting', amount: 200_000, close_date: '2030-06-30', crm_account: accountId, owner_id: manager.id,
      }]);
      const id = String(d!.id);
      await submit(id, manager);
      const request = await pendingRequest(id);
      expect(slate(request)).toEqual([director.id]);
      // The director approved level 1 and the amount is under the director
      // line: one level.
      await decide(id, director, 'approve');
      await vi.waitFor(async () => expect((await stored(id)).approval_status).toBe('approved'), { timeout: 15_000, interval: 100 });
    } finally {
      await systemUpdate(verify, 'sys_user', { id: manager.id, manager_id: null });
    }
  }, CASE_BUDGET);

  it('over 500,000, a director who approved level 1 is not asked again', async () => {
    await systemUpdate(verify, 'sys_user', { id: manager.id, manager_id: director.id });
    try {
      const [d] = await verify.seed('crm_opportunity', [{
        name: `Manager Deal ${++k}`, stage: 'prospecting', amount: 600_000, close_date: '2030-06-30', crm_account: accountId, owner_id: manager.id,
      }]);
      const id = String(d!.id);
      await submit(id, manager);
      await pendingRequest(id);
      await decide(id, director, 'approve');
      await vi.waitFor(async () => expect((await stored(id)).approval_status).toBe('approved'), { timeout: 15_000, interval: 100 });
      expect(await pending(id)).toHaveLength(0);
    } finally {
      await systemUpdate(verify, 'sys_user', { id: manager.id, manager_id: null });
    }
  }, CASE_BUDGET);
});
