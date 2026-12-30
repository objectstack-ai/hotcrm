// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import { REFUSAL_CODES } from '../src/sales/objects/_refusal';
import { QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../src/sales/objects/_thresholds';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * A quote's discount approval (#2751, the maintainer's ruling A of 2026-11-25,
 * card comment 7157473292).
 *
 * The product owner measured three p1 symptoms on hosted HotCRM 6.6.0: Submit
 * for Review set a quote to In Review and nothing else, so
 *
 *  1. **no approver** — no approval request was opened, and no manager's
 *     approvals Inbox held the quote;
 *  2. **self-release** — whoever could edit the quote, its submitter included,
 *     could Mark Presented, Reject or Revise it, and a quote far over any
 *     discount line could be presented with nobody's approval;
 *  3. **price edits during review** — the quote's discount and its lines
 *     stayed editable while it was In Review.
 *
 * Each `describe` below pins one of them, against the real approval: a rep
 * submits through the action door the console posts to, the
 * `quote_discount_approval` flow opens the request, and a sales manager
 * decides through the approvals door. Every case in the three blocks was red
 * on `main` before this change (the quote opened no request, so there was
 * nothing pending, nothing locked and nothing refused), and is green after.
 *
 * The line lock is the platform's (ObjectStack 19, `bindDetailRowLockHook` in
 * `@objectstack/plugin-approvals`): on 18.6.0 a line write was refused only
 * through the subtotal roll-up, and removing or moving a quote's LAST line got
 * through. That is why this card waited for 19 (ruling 7158163459), and why
 * the last-line cases are here.
 */

type Rec = Record<string, any>;

const LINE = QUOTE_DISCOUNT_APPROVAL_PERCENT;
const OVER = LINE + 10;
const UNDER = LINE - 10;

const quoteObject: Rec = ((stack as Rec).objects as Rec[]).find((o) => o.name === 'crm_quote')!;
// hotcrm#3207 replaced the `discount_approval_before_presented` validation
// with the `quote_approval_status` hook's refusal (RECORD_LOCKED, 409).
const GATE_MESSAGE = 'must be approved before it can be presented';
const OVER_APPROVED_MESSAGE = 'above what was approved';

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let otherManager: Person;
let accountId: string;
let contactId: string;
let productId: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@quote-discount-approval.test', {
    name: 'Discount Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  manager = await signUpPerson(verify, 'manager@quote-discount-approval.test', {
    name: 'Discount Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  // A second manager, so a manager's own quote has someone on the bench who
  // is not its submitter.
  otherManager = await signUpPerson(verify, 'other.manager@quote-discount-approval.test', {
    name: 'Other Discount Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Discount Co', owner_id: rep.id }]);
  accountId = String(account!.id);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Dora', last_name: 'Discount', email: 'dora@quote-discount-approval.test', crm_account: accountId, owner_id: rep.id,
  }]);
  contactId = String(contact!.id);
  const [product] = await verify.seed('crm_product', [{ name: 'Discount Widget', product_code: 'DW-1', is_active: true, list_price: 1_000 }]);
  productId = String(product!.id);
}, 180_000);

const as = (p: Person) => ({ as: p.token });
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_quote', { id }))[0]!;
const linesOf = (quoteId: string): Promise<Rec[]> => verify.rows('crm_quote_line_item', { crm_quote: quoteId });
const requestsOf = (quoteId: string, status = 'pending'): Promise<Rec[]> =>
  verify.rows('sys_approval_request', { object_name: 'crm_quote', record_id: quoteId, status });
const refusalOf = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);

/** A draft quote of `owner`'s at `discount` %. */
const draftQuote = async (discount: number, owner: Person = rep, status = 'draft'): Promise<string> => {
  const row = await verify.hooks.run('crm_quote', 'insert', {
    name: `Discount Quote ${++k}`, crm_account: accountId, crm_contact: contactId, owner_id: owner.id, status, discount,
  }, as(owner));
  return String((row as Rec).id);
};
const addLine = (quoteId: string, discount: number, who: Person = rep) => verify.hooks.run('crm_quote_line_item', 'insert', {
  crm_quote: quoteId, crm_product: productId, quantity: 1, unit_price: 1_000, discount,
}, as(who)) as Promise<Rec>;
const run = (id: string, action: string, who: Person = rep) => verify.actions.run('crm_quote', action, { as: who.token, recordId: id });

/** The rollup is `async`: wait for the quote's Highest Line Discount % to read `max`. */
const maxLineReaches = (quoteId: string, max: number): Promise<void> =>
  vi.waitFor(async () => expect((await stored(quoteId)).max_line_discount).toBe(max), { timeout: 10_000, interval: 50 });

/** Submit for Review as `who`, and wait until the request is open and mirrored on the quote. */
const submitted = async (quoteId: string, who: Person = rep): Promise<Rec> => {
  await run(quoteId, 'submit_quote_for_review', who);
  return vi.waitFor(async () => {
    const [request] = await requestsOf(quoteId);
    expect(request, 'no pending approval request on the quote').toBeTruthy();
    expect((await stored(quoteId)).discount_approval_status).toBe('pending');
    return request!;
  }, { timeout: 15_000, interval: 100 });
};

/** A decision through the approvals door, as the console's Approve / Reject posts it. */
const decide = (request: Rec, verb: 'approve' | 'reject', who: Person = manager) =>
  verify.apiAs(who.token, 'POST', `/approvals/requests/${request.id}/${verb}`, { comment: `${verb} in test.` });

const decided = async (quoteId: string, request: Rec, verb: 'approve' | 'reject'): Promise<Rec> => {
  const res = await decide(request, verb);
  expect(res.status, await res.clone().text()).toBe(200);
  const verdict = verb === 'approve' ? 'approved' : 'rejected';
  return vi.waitFor(async () => {
    const q = await stored(quoteId);
    expect(q.discount_approval_status).toBe(verdict);
    if (verb === 'approve') expect(q.approved_discount).not.toBeNull();
    else expect(q.status).toBe('draft');
    return q;
  }, { timeout: 15_000, interval: 100 });
};

/**
 * Each case waits on the approval's own writes (the request, its mirror on the
 * quote, the decision's closing write) for up to 15 s, so a case gets twice
 * that: a request that never opens fails on the wait's own message, not on the
 * 5 s default.
 */
const CASE = { timeout: 30_000 };

/** Long enough for an `async` rollup or a flow a stored write would have scheduled to land. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 750));

/** The approval lock's envelope. */
const expectLocked = (err: Rec | null, what: string): void => {
  expect(err, `${what} went through on a quote waiting for its discount approval`).toBeTruthy();
  expect([err!.code, err!.status ?? err!.statusCode], JSON.stringify(err)).toEqual([REFUSAL_CODES.locked.code, REFUSAL_CODES.locked.status]);
};

/** `quote_approval_status`'s refusal, and no other rule's. */
const expectGate = (err: Rec | null, message = GATE_MESSAGE): void => {
  expect(err, 'an over-the-line quote no manager approved was presented').toBeTruthy();
  expect([err!.code, err!.status ?? err!.statusCode], JSON.stringify(err)).toEqual([REFUSAL_CODES.locked.code, REFUSAL_CODES.locked.status]);
  // The action door answers with the code alone; the data door carries the sentence.
  const said = [err!.userMessage, err!.message].filter((m) => typeof m === 'string');
  if (said.some((m) => m.includes('approv'))) {
    expect(said.some((m) => m.includes(message)), JSON.stringify(err)).toBe(true);
  }
};

describe('no approver: a quote over the discount line is sent to a sales manager when submitted', CASE, () => {
  it('opens a request for the sales managers, and it is in their approvals Inbox', async () => {
    const id = await draftQuote(OVER);
    const request = await submitted(id);
    expect(request).toMatchObject({ process_name: 'flow:quote_discount_approval', submitter_id: rep.id, current_step: 'manager_review' });
    const inbox = async (who: Person): Promise<string[]> => {
      const res = await verify.apiAs(who.token, 'GET', `/approvals/requests?status=pending&approverId=${who.id}`);
      expect(res.status, await res.clone().text()).toBe(200);
      return (((await res.json()) as Rec).data as Rec[] ?? []).map((r) => String(r.record_id));
    };
    expect(await inbox(manager)).toContain(id);
    expect(await inbox(otherManager)).toContain(id);
    expect(await inbox(rep)).not.toContain(id);
    expect((await stored(id)).status).toBe('in_review');
  });

  it('reads every line: a quote with no discount of its own and one line over the line is sent too', async () => {
    const id = await draftQuote(0);
    await addLine(id, UNDER);
    await addLine(id, OVER);
    await maxLineReaches(id, OVER);
    await submitted(id);
  });

  it('a quote created already In Review over the line is sent on its first save', async () => {
    const id = await draftQuote(OVER, rep, 'in_review');
    await vi.waitFor(async () => expect(await requestsOf(id)).toHaveLength(1), { timeout: 15_000, interval: 100 });
  });

  it('a quote AT the line, on a line priced at list, needs no one: no request, and it is presented as before', async () => {
    // hotcrm#3208: the discounts compound against the list price, so the
    // quote's own 30% on a line at 30% would be 51%; the line alone is 30%.
    const id = await draftQuote(0);
    await addLine(id, LINE);
    await maxLineReaches(id, LINE);
    await run(id, 'submit_quote_for_review');
    await settle();
    expect(await requestsOf(id)).toHaveLength(0);
    expect((await stored(id)).discount_approval_status).toBe('not_required');
    await run(id, 'mark_quote_presented');
    expect((await stored(id)).status).toBe('presented');
  });
});

describe('self-release: only a sales manager who is not the submitter lets the quote move on', CASE, () => {
  it.each(['mark_quote_presented', 'reject_quote', 'revise_quote'])('refuses the submitter %s while the approval is pending', async (action) => {
    const id = await draftQuote(OVER);
    await submitted(id);
    expectLocked(await refusalOf(run(id, action)), action);
    expect((await stored(id)).status).toBe('in_review');
  });

  // The control is the approval's record lock, pinned above through the
  // action door the console posts to. Hiding the three buttons while the
  // approval is pending is the courtesy half (#2850), pinned here.
  it('does not offer Mark Presented, Reject or Revise while the approval is pending, and offers them once it is decided', () => {
    const actions: Rec[] = (stack as Rec).actions ?? [];
    const offered = (name: string, record: Rec): boolean => {
      const result = ExpressionEngine.evaluate<boolean>(actions.find((a) => a.name === name)!.visible, {
        user: { id: 'u1', positions: [] }, record, permissions: { crm_quote: { allowRead: true, allowEdit: true } } as never,
      });
      expect(result.ok, JSON.stringify(result)).toBe(true);
      return (result as Rec).value === true;
    };
    // Every verdict the field declares, read off the object, plus an absent one
    // (a quote saved before the field existed): only Pending hides the three.
    const verdicts: string[] = (quoteObject.fields.discount_approval_status.options as Rec[]).map((o) => o.value);
    expect(verdicts).toContain('pending');
    for (const name of ['mark_quote_presented', 'reject_quote', 'revise_quote']) {
      for (const verdict of verdicts) {
        expect(offered(name, { status: 'in_review', discount_approval_status: verdict }), `${name} / ${verdict}`).toBe(verdict !== 'pending');
      }
      expect(offered(name, { status: 'in_review' }), `${name} / absent`).toBe(true);
    }
  });

  it('a manager who submits their own quote is no approver of it: another manager decides', async () => {
    const id = await draftQuote(OVER, manager);
    const request = await submitted(id, manager);
    expect(request.submitter_id).toBe(manager.id);
    const own = await decide(request, 'approve', manager);
    expect(own.status, await own.clone().text()).toBe(REFUSAL_CODES.prohibited.status);
    expect((await stored(id)).discount_approval_status).toBe('pending');
    const res = await decide(request, 'approve', otherManager);
    expect(res.status, await res.clone().text()).toBe(200);
  });

  it('refuses to present an over-the-line Draft that was never sent for approval (Edit and the REST door)', async () => {
    const id = await draftQuote(OVER);
    expectGate(await refusalOf(verify.hooks.run('crm_quote', 'update', { id, status: 'presented' }, as(rep))));
    const res = await verify.apiAs(rep.token, 'PATCH', `/data/crm_quote/${id}`, { status: 'presented' });
    expect(res.status, await res.clone().text()).toBe(REFUSAL_CODES.locked.status);
    expect((await stored(id)).status).toBe('draft');
  });

  it('once a manager approves, the quote is presented, for the discount approved', async () => {
    const id = await draftQuote(UNDER);
    await addLine(id, OVER);
    await maxLineReaches(id, OVER);
    const request = await submitted(id);
    const approved = await decided(id, request, 'approve');
    // hotcrm#3208: 20% on the quote and 40% on the line is 52% off list.
    expect(approved.approved_discount).toBe(52);
    expect(approved.status).toBe('in_review');
    await run(id, 'mark_quote_presented');
    expect((await stored(id)).status).toBe('presented');
  });

  it('a discount deepened after the approval is not presented on it', async () => {
    const id = await draftQuote(OVER);
    const request = await submitted(id);
    await decided(id, request, 'approve');
    await verify.hooks.run('crm_quote', 'update', { id, discount: OVER + 5 }, as(rep));
    expectGate(await refusalOf(run(id, 'mark_quote_presented')), OVER_APPROVED_MESSAGE);
    expectGate(await refusalOf(verify.hooks.run('crm_quote', 'update', { id, status: 'presented' }, as(rep))), OVER_APPROVED_MESSAGE);
    expect((await stored(id)).status).toBe('in_review');
  });

  it('a rejection keeps what the submitting save changed (#3035)', async () => {
    const id = await draftQuote(OVER);
    await verify.hooks.run('crm_quote', 'update', { id, status: 'in_review', discount: OVER + 5, description: 'Typed with the submit' }, as(rep));
    const request = await vi.waitFor(async () => {
      const [open] = await requestsOf(id);
      expect(open).toBeTruthy();
      return open!;
    }, { timeout: 15_000, interval: 100 });
    const quote = await decided(id, request, 'reject');
    expect([quote.status, quote.discount, quote.description]).toEqual(['draft', OVER + 5, 'Typed with the submit']);
  });

  it('a rejection sends the quote back to Draft, and it is not presented', async () => {
    const id = await draftQuote(OVER);
    const request = await submitted(id);
    await decided(id, request, 'reject');
    expectGate(await refusalOf(verify.hooks.run('crm_quote', 'update', { id, status: 'presented' }, as(rep))));
    expect((await stored(id)).status).toBe('draft');
  });
});

describe('price edits during review: the quote and its lines are held while the approval is pending', CASE, () => {
  /** A rep's quote with one line at `lineDiscount`, submitted and waiting for its approval. */
  const heldQuote = async (headerDiscount: number, lineDiscount: number): Promise<{ id: string; line: Rec }> => {
    const id = await draftQuote(headerDiscount);
    const line = await addLine(id, lineDiscount);
    await maxLineReaches(id, lineDiscount);
    await submitted(id);
    return { id, line };
  };

  it('refuses an edit of the quote\'s own discount, and keeps it', async () => {
    const { id } = await heldQuote(OVER, 0);
    expectLocked(await refusalOf(verify.hooks.run('crm_quote', 'update', { id, discount: 5 }, as(rep))), 'the discount edit');
    expect((await stored(id)).discount).toBe(OVER);
  });

  it('refuses adding a line', async () => {
    const { id } = await heldQuote(0, OVER);
    expectLocked(await refusalOf(addLine(id, 5)), 'the new line');
    expect(await linesOf(id)).toHaveLength(1);
  });

  it.each([
    ['discount', { discount: 50 }],
    ['unit price', { unit_price: 10 }],
    ['quantity', { quantity: 9 }],
  ] as const)('refuses changing a line\'s %s, and keeps the stored line', async (_label, change) => {
    const { id, line } = await heldQuote(0, OVER);
    expectLocked(await refusalOf(verify.hooks.run('crm_quote_line_item', 'update', { id: line.id, ...change }, as(rep))), 'the line edit');
    expect((await linesOf(id))[0]).toMatchObject({ discount: OVER, unit_price: 1_000, quantity: 1 });
  });

  it('refuses removing the quote\'s last line, and keeps it', async () => {
    // The gap 18.6.0 left: the roll-up skips a quote with no lines, so this
    // delete got through. The platform's detail-row lock refuses it.
    const { id, line } = await heldQuote(OVER, 0);
    expectLocked(await refusalOf(verify.hooks.run('crm_quote_line_item', 'delete', { id: line.id }, as(rep))), 'the line delete');
    expect(await linesOf(id)).toHaveLength(1);
  });

  it('refuses moving the quote\'s only line onto another quote, and a line onto it', async () => {
    const held = await heldQuote(OVER, 0);
    const open = await draftQuote(0);
    const openLine = await addLine(open, 0);
    expectLocked(await refusalOf(verify.hooks.run('crm_quote_line_item', 'update', { id: held.line.id, crm_quote: open }, as(rep))), 'the move off');
    expectLocked(await refusalOf(verify.hooks.run('crm_quote_line_item', 'update', { id: openLine.id, crm_quote: held.id }, as(rep))), 'the move onto');
    expect((await linesOf(held.id)).map((l) => l.id)).toEqual([held.line.id]);
    expect((await linesOf(open)).map((l) => l.id)).toEqual([openLine.id]);
  });

  it('answers the REST door with the lock\'s envelope, and stores nothing', async () => {
    const { id } = await heldQuote(0, OVER);
    const res = await verify.apiAs(rep.token, 'POST', '/data/crm_quote_line_item', {
      crm_quote: id, crm_product: productId, quantity: 1, unit_price: 1_000, discount: 0,
    });
    const body = (await res.json()) as Rec;
    expect({ status: res.status, code: body.code }, JSON.stringify(body)).toEqual({
      status: REFUSAL_CODES.locked.status, code: REFUSAL_CODES.locked.code,
    });
    expect(await linesOf(id)).toHaveLength(1);
  });

  it('a manager can still delete a quote waiting for its approval: the quote, its lines and its request go', async () => {
    // The platform's own carve-out from the line lock: deleting the held
    // record removes its master-detail lines and cancels the pending request.
    // Pinned here because the quote's line roll-up (`max_line_discount`) is
    // recomputed as each line goes.
    const { id, line } = await heldQuote(OVER, 0);
    const res = await verify.apiAs(manager.token, 'DELETE', `/data/crm_quote/${id}`);
    expect(res.status, await res.clone().text()).toBe(200);
    expect(await verify.rows('crm_quote', { id })).toHaveLength(0);
    expect(await verify.rows('crm_quote_line_item', { id: line.id })).toHaveLength(0);
    expect(await requestsOf(id)).toHaveLength(0);
  });

  it('control: once the approval is decided, the quote and its lines take edits again', async () => {
    const { id, line } = await heldQuote(OVER, 0);
    const [request] = await requestsOf(id);
    await decided(id, request!, 'reject');
    await verify.hooks.run('crm_quote_line_item', 'update', { id: line.id, discount: 5 }, as(rep));
    await verify.hooks.run('crm_quote', 'update', { id, discount: 5 }, as(rep));
    expect((await stored(id)).discount).toBe(5);
    expect((await linesOf(id))[0]!.discount).toBe(5);
  });
});
