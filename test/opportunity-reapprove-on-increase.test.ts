// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, submitDealForApproval, committedFile, QUOTE_APPROVED, predicateUpdate, systemInsert, type Person } from './helpers/verify-stack';

/**
 * An approved deal raised above its approved amount goes back for approval
 * (hotcrm#2944, ruling Q1 = A, 2026-12-06).
 *
 * The card's reproduction: a 260,000 deal is approved by its Sales Manager
 * alone (260,000 is not over the 500,000 director line). The rep then adds
 * product lines, 4 × 50,000 and 14 × 75,000, and the rollup takes the deal to
 * 1,250,000. Before this change nothing happened: the start condition of
 * `opportunity_approval` admitted only `not_required`, unset and `rejected`,
 * so the deal stayed `approved`, no request opened, no director ever signed,
 * and the rep went on to close it won.
 *
 * Now `mark_approved` writes `approved_amount`, a rise above it re-enters the
 * flow on the new amount (the director tier applies above 500,000), the
 * close-won gate and the quote acceptance gate compare the amount with it, a
 * decrease never re-enters, and a deal approved before the field existed
 * takes its amount as it stood (the ruling's backfill), carried in on its next
 * write. Quotes already sent are not voided; while the re-approval is pending,
 * the existing lock refuses their acceptance.
 *
 * hotcrm#3206 supersedes the automatic re-entry: "No automatic re-approval,
 * and following up is not affected." A rise above the Approved Amount opens
 * nothing and leaves the deal Approved; the close-won gate and the quote
 * acceptance gate still compare the amount with the Approved Amount and refuse
 * above it ("The opportunity's Amount is above its Approved Amount. Submit it
 * for approval again."), and Submit for Approval sends the deal again, on its
 * new amount (the director tier applies above 500,000).
 */

type Rec = Record<string, any>;

/**
 * Each case waits on real approval runs: a request opening, one or two
 * decisions, the rollup and the flow's own writes, each polled up to 15 s.
 * Measured: the card's case takes about 3 s locally and passed the default
 * 5 s budget there, but timed out at 5 s on a CI shard (#2956, shard 6). The
 * budget is the sum of the waits a case can make, not padding.
 */
const CASE_BUDGET = 60_000;

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let director: Person;
let accountId: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@opportunity-reapprove-on-increase.test', {
    name: 'Reapprove Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  manager = await signUpPerson(verify, 'manager@opportunity-reapprove-on-increase.test', {
    name: 'Reapprove Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  director = await signUpPerson(verify, 'director@opportunity-reapprove-on-increase.test', {
    name: 'Reapprove Director', positions: ['crm_sales_director'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Reapprove Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
}, 180_000);

const as = (p: Person) => ({ as: p.token });
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_opportunity', { id }))[0]!;
const requests = (id: string): Promise<Rec[]> => verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id });
const pending = async (id: string): Promise<Rec[]> => (await requests(id)).filter((r) => r.status === 'pending');
const refusalOf = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);
/** The lock envelope: the platform's lock carries `statusCode`, the app's refusal `status`. */
const expectLocked = (err: Rec | null): void => {
  expect(err, 'the write went through').toBeTruthy();
  expect([err!.code, err!.status ?? err!.statusCode]).toEqual(['RECORD_LOCKED', 409]);
};
/** The close-won gate's refusal above the Approved Amount, read off the card's sentence (hotcrm#3206). */
const expectAboveApproved = (err: Rec | null): void => {
  expectLocked(err);
  expect(String(err!.userMessage ?? err!.message)).toBe("The opportunity's Amount is above its Approved Amount. Submit it for approval again.");
};
const submit = (id: string): Promise<unknown> => submitDealForApproval(verify, id, rep.token);
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 750));
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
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
  await settle();
};

const closeWon = (id: string, extra: Rec = {}): Promise<unknown> =>
  verify.hooks.run('crm_opportunity', 'update', { id, stage: 'closed_won', win_reason: 'best_fit', ...extra }, as(rep));

/** A rep's deal raised to 260,000 and approved by the manager alone. */
const approvedAt260k = async (): Promise<string> => {
  const [deal] = await verify.seed('crm_opportunity', [{
    name: `Reapprove Deal ${++k}`, stage: 'proposal', amount: 42_000, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id,
  }]);
  const id = String(deal!.id);
  await verify.hooks.run('crm_opportunity', 'update', { id, amount: 260_000 }, as(rep));
  await submit(id);
  const request = await pendingRequest(id);
  expect(slate(request)).toEqual([manager.id]);
  await decide(id, manager, 'approve');
  await vi.waitFor(async () => {
    const row = await stored(id);
    expect(row.approval_status).toBe('approved');
    expect(row.approved_amount, 'the approval writes the amount it granted').toBe(260_000);
  }, { timeout: 15_000, interval: 100 });
  expect(await pending(id), 'no director step at 260,000').toHaveLength(0);
  return id;
};

/** A product at `price` in the standard book. */
const productAt = async (price: number): Promise<string> => {
  const [product] = await verify.seed('crm_product', [{
    name: `Reapprove Product ${++k}`, product_code: `RA-${k}`, is_active: true, list_price: price,
  }]);
  return String(product!.id);
};

describe('the card: 260,000 approved, lines take it to 1,250,000', () => {
  it('opens nothing on the rise; Closed Won is refused until it is submitted again and both approve', async () => {
    const id = await approvedAt260k();
    const fifty = await productAt(50_000);
    const seventyFive = await productAt(75_000);

    // 4 × 50,000: the rollup takes the deal to 200,000, under the approved 260,000.
    await verify.hooks.run('crm_opportunity_line_item', 'insert', { crm_opportunity: id, crm_product: fifty, quantity: 4 }, as(rep));
    await vi.waitFor(async () => expect((await stored(id)).amount).toBe(200_000), { timeout: 10_000, interval: 50 });
    await settle();
    expect(await pending(id), 'a decrease opens no request').toHaveLength(0);
    expect((await stored(id)).approval_status).toBe('approved');
    expect((await stored(id)).approved_amount, 'the approved amount stays as the ceiling').toBe(260_000);

    // 14 × 75,000 more: 1,250,000.
    await verify.hooks.run('crm_opportunity_line_item', 'insert', { crm_opportunity: id, crm_product: seventyFive, quantity: 14 }, as(rep));
    await vi.waitFor(async () => expect((await stored(id)).amount).toBe(1_250_000), { timeout: 10_000, interval: 50 });
    await settle();
    expect(await pending(id), 'no automatic re-approval (hotcrm#3206)').toHaveLength(0);
    expect(await stored(id)).toMatchObject({ approval_status: 'approved', approved_amount: 260_000 });
    expectAboveApproved(await refusalOf(closeWon(id)));

    await submit(id);
    const request = await pendingRequest(id);
    expect(slate(request), 'the new request starts at the manager').toEqual([manager.id]);
    expect(await requests(id)).toHaveLength(2);
    expectLocked(await refusalOf(closeWon(id)));

    await decide(id, manager, 'approve');
    const directorStep = await vi.waitFor(async () => {
      const [open] = await pending(id);
      expect(open, 'over 500,000 the director signs too').toBeTruthy();
      expect(slate(open!)).toEqual([director.id]);
      return open!;
    }, { timeout: 15_000, interval: 100 });
    expect(directorStep).toBeTruthy();
    expect((await stored(id)).approval_status).toBe('pending');
    expectLocked(await refusalOf(closeWon(id)));

    await decide(id, director, 'approve');
    await vi.waitFor(async () => {
      const row = await stored(id);
      expect(row.approval_status).toBe('approved');
      expect(row.approved_amount).toBe(1_250_000);
    }, { timeout: 15_000, interval: 100 });
    expect(await refusalOf(closeWon(id)), 'approved for 1,250,000, it closes won').toBeNull();
    expect((await stored(id)).stage).toBe('closed_won');
  }, CASE_BUDGET);
});

describe('the approved amount is a ceiling', () => {
  it('a decrease, a rise back up to it, and one more cent open nothing; Submit for Approval is refused until it is above', async () => {
    const id = await approvedAt260k();
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 180_000 }, as(rep));
    await settle();
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 260_000 }, as(rep));
    await settle();
    expect(await pending(id)).toHaveLength(0);
    expect((await stored(id))).toMatchObject({ approval_status: 'approved', approved_amount: 260_000 });
    const refused = await refusalOf(submit(id));
    expect([refused?.code, refused?.status], 'approved for its Amount, there is nothing to submit').toEqual(['VALIDATION_FAILED', 400]);

    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 260_000.01 }, as(rep));
    await settle();
    expect(await pending(id)).toHaveLength(0);
    await submit(id);
    const request = await pendingRequest(id);
    expect(slate(request)).toEqual([manager.id]);
  }, CASE_BUDGET);

  it('a raise and Closed Won in the same save is refused, and nothing is stored', async () => {
    const id = await approvedAt260k();
    expectAboveApproved(await refusalOf(closeWon(id, { amount: 300_000 })));
    expect(await stored(id)).toMatchObject({ stage: 'proposal', amount: 260_000, approval_status: 'approved' });
  }, CASE_BUDGET);

  it('a recalled re-approval goes back to Approved and still cannot close won above the approved amount', async () => {
    const id = await approvedAt260k();
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 300_000 }, as(rep));
    await submit(id);
    await pendingRequest(id);
    await decide(id, rep, 'recall');
    await vi.waitFor(async () => expect((await stored(id)).approval_status).toBe('approved'), { timeout: 15_000, interval: 100 });
    expect(await pending(id), 'the recall opens nothing').toHaveLength(0);
    expectAboveApproved(await refusalOf(closeWon(id)));
  }, CASE_BUDGET);
});

describe('backfill: a deal approved before the Approved Amount existed', () => {
  /** Approved, with no Approved Amount: as every approved deal stood before #2944. A seed fires no flow. */
  const legacyApproved = async (amount: number): Promise<string> => {
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Legacy Approved ${++k}`, stage: 'proposal', amount, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id,
      approval_status: 'approved', approved_date: '2026-10-01T00:00:00.000Z',
    }]);
    const id = String(deal!.id);
    expect((await stored(id)).approved_amount ?? null).toBeNull();
    return id;
  };

  it('takes its current amount on its next write, and opens nothing', async () => {
    const id = await legacyApproved(260_000);
    await verify.hooks.run('crm_opportunity', 'update', { id, description: 'Touched.' }, as(rep));
    await settle();
    expect(await stored(id)).toMatchObject({ approval_status: 'approved', approved_amount: 260_000 });
    expect(await pending(id)).toHaveLength(0);
  }, CASE_BUDGET);

  it('a raise is the write that carries it; it opens nothing, and the deal is submitted with the button', async () => {
    const id = await legacyApproved(260_000);
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 1_250_000 }, as(rep));
    await settle();
    expect(await pending(id)).toHaveLength(0);
    expect((await stored(id)).approved_amount, 'the amount as it stood before the raise').toBe(260_000);
    await submit(id);
    await pendingRequest(id);
  }, CASE_BUDGET);

  it('closes won at the amount it was approved at', async () => {
    const id = await legacyApproved(260_000);
    expect(await refusalOf(closeWon(id))).toBeNull();
    expect(await stored(id)).toMatchObject({ stage: 'closed_won', approved_amount: 260_000 });
  }, CASE_BUDGET);

  it('a hand-typed Approved Amount is stripped (read-only)', async () => {
    const id = await legacyApproved(260_000);
    await verify.hooks.run('crm_opportunity', 'update', { id, approved_amount: 9_999_999, description: 'Typed.' }, as(rep));
    expect((await stored(id)).approved_amount).toBe(260_000);
  }, CASE_BUDGET);
});

describe('quotes on a deal raised above its approved amount', () => {
  const presentedOn = async (dealId: string): Promise<string> => {
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Quinn', last_name: `Reapprove ${++k}`, email: `quinn${k}@opportunity-reapprove-on-increase.test`, crm_account: accountId, owner_id: rep.id,
    }]);
    const [quote] = await verify.seed('crm_quote', [{
      name: `Reapprove Q-${k}`, status: 'presented', crm_account: accountId, crm_contact: contact!.id, crm_opportunity: dealId,
      quote_date: '2026-12-01', expiration_date: '2030-12-31', owner_id: rep.id, signed_copy: await committedFile(verify, rep.id),
    }]);
    return String(quote!.id);
  };
  const quoteStatus = async (id: string): Promise<string> => (await verify.rows('crm_quote', { id }))[0]!.status;
  const accept = (id: string): Promise<unknown> => verify.hooks.run('crm_quote', 'update', { id, status: 'accepted' }, as(rep));

  it('a quote already presented is not voided; while the re-approval is pending its acceptance is refused', async () => {
    const id = await approvedAt260k();
    const quote = await presentedOn(id);
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 1_250_000 }, as(rep));
    await submit(id);
    await pendingRequest(id);
    expect(await quoteStatus(quote), 'the presented quote is left as it was').toBe('presented');
    const refusal = await refusalOf(accept(quote));
    expectLocked(refusal);
    expect(String(refusal!.message)).toContain('Approval Status is Pending');
    expect(await quoteStatus(quote)).toBe('presented');
  }, CASE_BUDGET);

  it('approved but above the approved amount (no request open): the close-won is refused, and a quote is refused until the quote is approved', async () => {
    // Since hotcrm#3206 every raise leaves the deal in this state: no request
    // opens, and both gates still hold until it is submitted again.
    const id = await approvedAt260k();
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 300_000 }, as(rep));
    await settle();
    expect(await stored(id)).toMatchObject({ approval_status: 'approved', approved_amount: 260_000, amount: 300_000 });
    expectAboveApproved(await refusalOf(closeWon(id)));
    const quote = await presentedOn(id);
    const refusal = await refusalOf(accept(quote));
    expectLocked(refusal);
    // hotcrm#3207: the excess is approved on the QUOTE, so what refuses this
    // never-approved quote is its own approval, not a hold on the deal.
    expect(String((refusal as { userMessage?: unknown }).userMessage)).toContain('must be approved before it can be presented');
    expect(await quoteStatus(quote)).toBe('presented');
  }, CASE_BUDGET);
});

describe('under the large-deal line, and on the bulk path (review of #2956)', () => {
  /** Approved with no Approved Amount, as every approved deal stood before #2944. A seed fires no flow. */
  const legacy = async (amount: number): Promise<string> => {
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Legacy Deal ${++k}`, stage: 'proposal', amount, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id,
      approval_status: 'approved', approved_date: '2026-10-01T00:00:00.000Z',
    }]);
    return String(deal!.id);
  };

  it('a legacy 80,000 approval raised to 95,000 opens nothing and still closes won: under the line no approval can be sent', async () => {
    const id = await legacy(80_000);
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 95_000 }, as(rep));
    await settle();
    expect(await stored(id)).toMatchObject({ approval_status: 'approved', approved_amount: 80_000, amount: 95_000 });
    expect(await pending(id), 'under the line the flow never enters').toHaveLength(0);
    expect(await refusalOf(closeWon(id)), 'refusing it would leave the deal nothing to wait for').toBeNull();
    expect((await stored(id)).stage).toBe('closed_won');
  }, CASE_BUDGET);

  it('…and an approved quote on such a deal is accepted', async () => {
    const id = await legacy(80_000);
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 95_000 }, as(rep));
    await settle();
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Una', last_name: `Under ${++k}`, email: `una${k}@opportunity-reapprove-on-increase.test`, crm_account: accountId, owner_id: rep.id,
    }]);
    const [quote] = await verify.seed('crm_quote', [{
      ...QUOTE_APPROVED, name: `Under Q-${k}`, status: 'presented', crm_account: accountId, crm_contact: contact!.id, crm_opportunity: id,
      quote_date: '2026-12-01', expiration_date: '2030-12-31', owner_id: rep.id, signed_copy: await committedFile(verify, rep.id),
    }]);
    expect(await refusalOf(verify.hooks.run('crm_quote', 'update', { id: quote!.id, status: 'accepted' }, as(rep)))).toBeNull();
  }, CASE_BUDGET);

  it('a bulk (multi: true) raise of an approved deal with no Approved Amount is refused, and nothing is stored', async () => {
    const id = await legacy(260_000);
    const twin = await legacy(270_000);
    // Two rows, so the engine takes the predicate path (`dispatch.mode: 'per-row'`).
    const refusal = await refusalOf(predicateUpdate(verify, 'crm_opportunity', { amount: 1_250_000 }, { id: { $in: [id, twin] } }, rep.token));
    expectLocked(refusal);
    expect(String(refusal!.userMessage ?? refusal!.message)).toContain('cannot be raised by a bulk update');
    for (const [row, amount] of [[id, 260_000], [twin, 270_000]] as const) {
      expect(await stored(row)).toMatchObject({ amount, approval_status: 'approved' });
      expect((await stored(row)).approved_amount ?? null).toBeNull();
    }
    // Raised by itself, the same deal is carried; Submit for Approval sends it.
    await verify.hooks.run('crm_opportunity', 'update', { id, amount: 1_250_000 }, as(rep));
    expect((await stored(id)).approved_amount).toBe(260_000);
    await submit(id);
    await pendingRequest(id);
  }, CASE_BUDGET);

  it('a bulk write that does not raise the amount is let through', async () => {
    const id = await legacy(260_000);
    const twin = await legacy(270_000);
    const both = { id: { $in: [id, twin] } };
    expect(await refusalOf(predicateUpdate(verify, 'crm_opportunity', { description: 'Bulk note.' }, both, rep.token))).toBeNull();
    expect(await refusalOf(predicateUpdate(verify, 'crm_opportunity', { amount: 200_000 }, both, rep.token))).toBeNull();
    expect((await stored(id)).amount).toBe(200_000);
    expect((await stored(twin)).amount).toBe(200_000);
  }, CASE_BUDGET);

  it('a SYSTEM line write that raises an approved deal opens nothing either (hotcrm#3206)', async () => {
    const id = await approvedAt260k();
    const product = await productAt(500_000);
    await systemInsert(verify, 'crm_opportunity_line_item', { crm_opportunity: id, crm_product: product, quantity: 1 });
    await vi.waitFor(async () => expect((await stored(id)).amount).toBe(500_000), { timeout: 10_000, interval: 50 });
    await settle();
    expect(await pending(id)).toHaveLength(0);
    expect(await stored(id)).toMatchObject({ approval_status: 'approved', approved_amount: 260_000 });
    expectAboveApproved(await refusalOf(closeWon(id)));
  }, CASE_BUDGET);
});
