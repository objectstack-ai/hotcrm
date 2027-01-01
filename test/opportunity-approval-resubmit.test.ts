// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { REFUSAL_CODES } from '../src/sales/objects/_refusal';
import { LARGE_DEAL_AMOUNT } from '../src/sales/objects/_thresholds';
import { OpportunityApprovalFlow } from '../src/sales/flows/opportunity-approval.flow';
import { hotcrmStack, signUpPerson, systemUpdate, submitDealForApproval, conditionHolds as holdsOn, type Person } from './helpers/verify-stack';

/**
 * The Large Deal Approval after a request ENDS without approval (#2334).
 *
 * Two holes, one predicate. Measured on 18.2.0 before this change, both through
 * real writes and real decisions on the booted app:
 *
 * - **Reject.** `opportunity_approval` entered only from `not_required`/null, so
 *   once an approver rejected a deal no later save could open a new request,
 *   and nothing refused the rep's direct move to `closed_won`: one rejection
 *   followed by any save let a large deal close won with no approval at all.
 * - **Recall (#2320 Sales D5).** The platform's recall restores the status the
 *   deal held before it entered approval (`not_required`), and that write
 *   re-fired the same start condition, so a fresh request opened in the same
 *   second and the deal stayed locked: a rep could never take a deal back.
 *
 * The start condition now tells a write that ENDS a request apart from a later
 * save: the platform writes the end of a request (recall, reject) onto a deal
 * that was `pending` a moment before, and nothing else does. From `rejected`,
 * the next save is the resubmission. `opportunity_lifecycle` refuses a user's
 * move to `closed_won` at or above `LARGE_DEAL_AMOUNT` unless the verdict is
 * `approved` (#2350, ruling B: `pending`, `rejected`, `not_required` and an
 * unset verdict alike), with the sibling gates' envelope.
 *
 * Since hotcrm#3206 no save sends a deal for approval: Submit for Approval does
 * (`approval_requested` false to true), and the deal is not locked while the
 * request is open. The two holes stay closed on the new start: the write that
 * ends a request does not tick the request flag, so it opens nothing; a
 * resubmission is the button pressed again.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let accountId: string;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@opportunity-approval-resubmit.test', {
    name: 'Resubmit Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  // The bench `manager_review` routes to, so a decision is a real approver's.
  manager = await signUpPerson(verify, 'manager@opportunity-approval-resubmit.test', {
    name: 'Resubmit Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Resubmit Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
}, 180_000);

const as = (p: Person) => ({ as: p.token });
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_opportunity', { id }))[0]!;
const requests = (id: string): Promise<Rec[]> => verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id });
const pending = async (id: string): Promise<Rec[]> => (await requests(id)).filter((r) => r.status === 'pending');
const refusalOf = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);

/**
 * Long enough for a record-change flow the last write fired to have opened its
 * request, so "nothing opened" is read after it, not before it.
 */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 750));

/** A rep's open deal under the line, raised across it by the rep and submitted: the request is theirs, pending. */
const dealInApproval = async (amount = 120_000): Promise<string> => {
  const [deal] = await verify.seed('crm_opportunity', [{
    name: `Resubmit Deal ${++k}`, stage: 'proposal', amount: 42_000, close_date: '2030-06-30',
    crm_account: accountId, owner_id: rep.id,
  }]);
  const id = String(deal!.id);
  await verify.hooks.run('crm_opportunity', 'update', { id, amount }, as(rep));
  await submitDealForApproval(verify, id, rep.token);
  await vi.waitFor(async () => {
    expect(await pending(id)).toHaveLength(1);
    expect((await stored(id)).approval_status).toBe('pending');
  }, { timeout: 15_000, interval: 100 });
  return id;
};

/** Act on the deal's one pending request through the approvals door. */
const act = async (id: string, who: Person, verb: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const [open] = await pending(id);
  expect(open, 'the deal has no pending request to act on').toBeTruthy();
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open!.id}/${verb}`, { comment: `${verb} by test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await settle();
};

const closeWon = (id: string, who: Person = rep): Promise<unknown> =>
  verify.hooks.run('crm_opportunity', 'update', { id, stage: 'closed_won', win_reason: 'best_fit' }, as(who));

describe('reject: the flow\'s own write opens nothing, Submit for Approval is the resubmission', () => {
  it('the rejection leaves the deal rejected with no new request', async () => {
    const id = await dealInApproval();
    await act(id, manager, 'reject');
    expect((await stored(id)).approval_status).toBe('rejected');
    expect(await pending(id), 'the rejection\'s own status write re-opened the approval').toHaveLength(0);
    expect(await requests(id)).toHaveLength(1);
  });

  it('a revised save after the rejection opens nothing; Submit for Approval opens a NEW request', async () => {
    const id = await dealInApproval(600_000);
    await act(id, manager, 'reject');
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 550_000 }, as(rep));
    await settle();
    expect(await pending(id), 'a save sent the deal for approval').toHaveLength(0);
    await submitDealForApproval(verify, id, rep.token);
    await vi.waitFor(async () => {
      expect(await pending(id), 'the revised deal was not sent back for approval').toHaveLength(1);
      expect((await stored(id)).approval_status).toBe('pending');
    }, { timeout: 15_000, interval: 100 });
    expect(await requests(id)).toHaveLength(2);
    // ...and the resubmission is decided like any other request.
    await act(id, manager, 'approve');
    expect((await stored(id)).approval_status).not.toBe('rejected');
  });
});

describe('recall (#2320 Sales D5): the deal is handed back, unlocked, with no request', () => {
  it('opens no new request on the recall\'s own status write', async () => {
    const id = await dealInApproval();
    await act(id, rep, 'recall');
    const after = await stored(id);
    expect(after.approval_status, 'the recall did not hand the deal back').toBe('not_required');
    expect(await pending(id), 'the recall re-submitted the deal in the same breath').toHaveLength(0);
    expect((await requests(id)).map((r) => r.status)).toEqual(['recalled']);
  });

  it('the recalled deal is handed back: the rep\'s edit lands, and Submit for Approval sends it again', async () => {
    const id = await dealInApproval();
    await act(id, rep, 'recall');
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 110_000, next_step: 'Revised after recall' }, as(rep));
    expect(await stored(id)).toMatchObject({ amount: 110_000, next_step: 'Revised after recall' });
    await settle();
    expect(await pending(id)).toHaveLength(0);
    await submitDealForApproval(verify, id, rep.token);
    await vi.waitFor(async () => expect(await pending(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
  });

  it('recalling a RESUBMISSION hands the deal back as rejected — still refused at close', async () => {
    const id = await dealInApproval();
    await act(id, manager, 'reject');
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 115_000 }, as(rep));
    await submitDealForApproval(verify, id, rep.token);
    await vi.waitFor(async () => expect(await pending(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
    await act(id, rep, 'recall');
    // The platform restores the status the request was submitted from.
    expect((await stored(id)).approval_status).toBe('rejected');
    expect(await pending(id)).toHaveLength(0);
    const err = await refusalOf(closeWon(id));
    expect(err, 'a recalled resubmission closed won with no approval').toBeTruthy();
    expect([err!.code, err!.status]).toEqual([REFUSAL_CODES.locked.code, REFUSAL_CODES.locked.status]);
  });
});

describe('closing won — opportunity_lifecycle refuses a large deal its approval has not granted', () => {
  it('refuses a rejected deal moving to closed_won, and nothing is stored', async () => {
    const id = await dealInApproval();
    await act(id, manager, 'reject');
    const err = await refusalOf(closeWon(id));
    expect(err, 'a rejected large deal closed won with no approval').toBeTruthy();
    // ADR-0112 envelope: the CODE and the STATUS are the contract.
    expect([err!.code, err!.status]).toEqual([REFUSAL_CODES.locked.code, REFUSAL_CODES.locked.status]);
    expect((await stored(id)).stage).toBe('proposal');
  });

  it('the card\'s steps 3 and 4: revise, move to Negotiation, then Closed Won — refused, the revision is in approval', async () => {
    const id = await dealInApproval(600_000);
    await act(id, manager, 'reject');
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 550_000 }, as(rep));
    await submitDealForApproval(verify, id, rep.token);
    await vi.waitFor(async () => expect(await pending(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
    // The resubmission is pending, so neither move lands (hotcrm#3206: the
    // stage gate holds Negotiation; the deal itself is not locked).
    expect(await refusalOf(verify.hooks.run('crm_opportunity', 'update', { id, stage: 'negotiation' }, as(rep)))).toBeTruthy();
    const err = await refusalOf(closeWon(id));
    expect(err, 'the resubmitted deal closed won with no approval').toBeTruthy();
    expect(err!.code).toBe(REFUSAL_CODES.locked.code);
    expect((await stored(id)).stage).toBe('proposal');
  });

  it('lets an APPROVED large deal close won', async () => {
    const id = await dealInApproval();
    await act(id, manager, 'approve');
    expect((await stored(id)).approval_status).toBe('approved');
    await expect(closeWon(id)).resolves.toBeTruthy();
    expect((await stored(id)).stage).toBe('closed_won');
  });

  it('lets closed_lost through from rejected — losing a deal needs no approval', async () => {
    const id = await dealInApproval();
    await act(id, manager, 'reject');
    await expect(verify.hooks.run('crm_opportunity', 'update', { id, stage: 'closed_lost', loss_reason: 'price' }, as(rep))).resolves.toBeTruthy();
  });

  it('leaves a deal under the line untouched, whatever its verdict says', async () => {
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Small Deal ${++k}`, stage: 'proposal', amount: LARGE_DEAL_AMOUNT - 1, close_date: '2030-06-30',
      crm_account: accountId, owner_id: rep.id,
    }]);
    const id = String(deal!.id);
    await systemUpdate(verify, 'crm_opportunity', { id, approval_status: 'rejected' });
    await expect(closeWon(id)).resolves.toBeTruthy();
    expect((await stored(id)).stage).toBe('closed_won');
    expect(await requests(id)).toHaveLength(0);
  });

  it('judges only USER writes — a system close of a rejected deal is not refused', async () => {
    const id = await dealInApproval();
    await act(id, manager, 'reject');
    await expect(systemUpdate(verify, 'crm_opportunity', { id, stage: 'closed_won', win_reason: 'best_fit' })).resolves.toBeTruthy();
  });
});

/**
 * #2350, ruling B: a deal at or over the line is won only once its approval
 * is `approved`. Before it, the refusal held `pending` and `rejected` only, and
 * a rep alone could still win a large deal with no approval by two routes:
 * recall the request and close, or raise the amount and close in one save.
 */
describe('closing won at or over the line needs an APPROVED verdict (#2350)', () => {
  const expectLocked = (err: Rec | null, what: string): void => {
    expect(err, what).toBeTruthy();
    expect([err!.code, err!.status]).toEqual([REFUSAL_CODES.locked.code, REFUSAL_CODES.locked.status]);
  };

  it('recall, then close won: refused, and the deal stays open and handed back', async () => {
    const id = await dealInApproval();
    await act(id, rep, 'recall');
    expect((await stored(id)).approval_status, 'fixture: the recall hands the deal back').toBe('not_required');
    expectLocked(await refusalOf(closeWon(id)), 'a recalled large deal closed won with no approval');
    const after = await stored(id);
    expect(after.stage).toBe('proposal');
    expect(after.approval_status).toBe('not_required');
  });

  it('raise the amount over the line and close won in ONE save: refused, and nothing of the save is stored', async () => {
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Raise And Close ${++k}`, stage: 'proposal', amount: 42_000, close_date: '2030-06-30',
      crm_account: accountId, owner_id: rep.id,
    }]);
    const id = String(deal!.id);
    expect((await stored(id)).approval_status, 'fixture: a deal under the line needs no approval').toBe('not_required');
    expectLocked(
      await refusalOf(verify.hooks.run('crm_opportunity', 'update', {
        id, amount: LARGE_DEAL_AMOUNT, stage: 'closed_won', win_reason: 'best_fit',
      }, as(rep))),
      'a deal raised over the line closed won in the same save',
    );
    await settle();
    expect(await stored(id)).toMatchObject({ stage: 'proposal', amount: 42_000, approval_status: 'not_required' });
    expect(await requests(id), 'the refused save opened a request').toHaveLength(0);
  });

  it('a large deal no request ever held (a seed or an import): refused, and Submit for Approval sends it', async () => {
    // A seed write fires no record flow, so the deal stands at the default.
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Imported Large ${++k}`, stage: 'negotiation', amount: 250_000, close_date: '2030-06-30',
      crm_account: accountId, owner_id: rep.id,
    }]);
    const id = String(deal!.id);
    expect((await stored(id)).approval_status).toBe('not_required');
    expectLocked(await refusalOf(closeWon(id)), 'an imported large deal closed won with no approval');
    // A save sends nothing (hotcrm#3206); the way forward is the button.
    await verify.hooks.run('crm_opportunity', 'update', { id, next_step: 'Send for approval' }, as(rep));
    await settle();
    expect(await pending(id), 'a save sent the deal for approval').toHaveLength(0);
    await submitDealForApproval(verify, id, rep.token);
    await vi.waitFor(async () => expect(await pending(id), 'Submit for Approval did not send the deal').toHaveLength(1),
      { timeout: 15_000, interval: 100 });
  });

  it('an approved large deal closes won', async () => {
    const id = await dealInApproval(LARGE_DEAL_AMOUNT);
    await act(id, manager, 'approve');
    expect((await stored(id)).approval_status).toBe('approved');
    await expect(closeWon(id)).resolves.toBeTruthy();
    expect((await stored(id)).stage).toBe('closed_won');
  });

  it.each([['not_required'], ['pending'], ['rejected'], ['approved'], [null]] as const)(
    'a deal under the line closes won as before, whatever its verdict (%s)',
    async (verdict) => {
      const [deal] = await verify.seed('crm_opportunity', [{
        name: `Small Deal ${++k}`, stage: 'proposal', amount: LARGE_DEAL_AMOUNT - 1, close_date: '2030-06-30',
        crm_account: accountId, owner_id: rep.id,
      }]);
      const id = String(deal!.id);
      // The verdict column is readonly, so the fixture writes it as the system;
      // no request is opened, so nothing locks the record.
      await systemUpdate(verify, 'crm_opportunity', { id, approval_status: verdict });
      expect((await stored(id)).approval_status ?? null).toBe(verdict);
      await expect(closeWon(id)).resolves.toBeTruthy();
      expect((await stored(id)).stage).toBe('closed_won');
    },
  );
});

describe('opportunity_approval — start condition, as a truth table (hotcrm#3206)', () => {
  const update = (OpportunityApprovalFlow.nodes as Rec[]).find((n) => n.id === 'start')!.config.condition;
  const holds = (condition: unknown, record: Rec, previous?: Rec | null): boolean =>
    holdsOn(verify, condition, previous === undefined ? { record } : { record, previous });
  const big = { amount: LARGE_DEAL_AMOUNT, stage: 'proposal' };
  const asked = { ...big, approval_requested: true };

  it('opens on the press of Submit for Approval, from any verdict but pending', () => {
    for (const approval_status of ['not_required', 'rejected', 'approved']) {
      expect(holds(update, { ...asked, approval_status }, { ...big, approval_requested: false, approval_status })).toBe(true);
    }
  });

  it('opens nothing on a save, however it moves the Amount or the verdict', () => {
    expect(holds(update, { ...big, approval_requested: false, approval_status: 'not_required' }, { amount: 1, approval_requested: false })).toBe(false);
    expect(holds(update, { ...big, approval_status: 'rejected' }, { ...big, approval_status: 'rejected' })).toBe(false);
  });

  it('opens nothing on the write that ENDS a request, or that clears the flag', () => {
    expect(holds(update, { ...big, approval_requested: false, approval_status: 'not_required' }, { ...big, approval_status: 'pending' })).toBe(false);
    expect(holds(update, { ...big, approval_requested: false, approval_status: 'rejected' }, { ...asked, approval_status: 'pending' })).toBe(false);
    expect(holds(update, { ...asked, approval_status: 'pending' }, { ...asked, approval_status: 'pending' })).toBe(false);
  });

  it('opens nothing while pending, under the line, or on a settled deal', () => {
    expect(holds(update, { ...asked, approval_status: 'pending' }, { ...big, approval_requested: false })).toBe(false);
    expect(holds(update, { ...asked, amount: LARGE_DEAL_AMOUNT - 1 }, { ...big, approval_requested: false })).toBe(false);
    expect(holds(update, { ...asked, stage: 'closed_won' }, { ...big, approval_requested: false })).toBe(false);
  });

  it('is TOTAL — no prior flag visible reads as a press, never an abort', () => {
    expect(holds(update, { ...asked, approval_status: 'rejected' }, {})).toBe(true);
    expect(holds(update, { ...asked }, {})).toBe(true);
    expect(holds(update, { ...asked }, null)).toBe(true);
  });
});
