// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { LARGE_DEAL_AMOUNT, QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../src/sales/objects/_thresholds';
import { REFUSAL_CODES } from '../src/sales/objects/_refusal';
import approvalHooks from '../src/revenue/objects/quote.approval.hook';
import { RevenueTranslations } from '../src/revenue/translations';
import { committedFile, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * Quote approval by discount and by the excess over the opportunity's
 * approved amount (hotcrm#3207), the discount read against the list price
 * (hotcrm#3208), on the booted app: `quote_approval_status`
 * (`src/revenue/objects/quote.approval.hook.ts`) decides, and
 * `quote_discount_approval` approves. Each case is one acceptance line of the
 * two cards. A rep's writes go through the REST data door or the action door,
 * as the rep; the setting-up writes (accounts, deals, products, lines) are the
 * system's.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let rep: Person;
let manager: Person;
let director: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}@quote-approval.test`, { name, positions, permissionSets });

let accountId = '';
let contactId = '';
let productId = '';
let noListProductId = '';

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await person('Quote Rep', ['crm_sales_rep'], ['sales_rep']);
  manager = await person('Quote Manager', ['crm_sales_manager'], ['sales_manager']);
  director = await person('Quote Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
  const [account] = await verify.seed('crm_account', [{ name: 'Quote Approval Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
  const [contact] = await verify.seed('crm_contact', [{ first_name: 'Quinn', last_name: 'Approval', crm_account: accountId, owner_id: rep.id }]);
  contactId = String(contact!.id);
  const [product, bare] = await verify.seed('crm_product', [
    { name: 'Approval Widget', product_code: 'QA-1', is_active: true, list_price: 1_000 },
    { name: 'Approval Service (no list price)', product_code: 'QA-2', is_active: true, list_price: 0 },
  ]);
  productId = String(product!.id);
  noListProductId = String(bare!.id);
}, 180_000);

const CASE = { timeout: 60_000 };
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const quiet = (): Promise<void> => new Promise((r) => setTimeout(r, 750));
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_quote', { id }))[0]!;
const deal = async (id: string): Promise<Rec> => (await verify.rows('crm_opportunity', { id }))[0]!;
const requestsOf = async (id: string): Promise<Rec[]> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_quote', record_id: id })).filter((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  return Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};

/** A rep's open deal at `amount`, approved for `approved` when given (end-state fixture data). */
const openDeal = async (amount: number, approved?: number): Promise<string> => {
  const [d] = await verify.seed('crm_opportunity', [{
    name: `Quote Approval Deal ${++k}`, stage: approved === undefined ? 'qualification' : 'proposal', amount,
    close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id, primary_contact: contactId,
    ...(approved === undefined ? {} : { approval_status: 'approved', approved_amount: approved }),
  }]);
  return String(d!.id);
};

/** A Draft quote of `owner`'s on `dealId` at header `discount`, with `lines` (quantity, unit price, line discount, product). */
const draftQuote = async (
  dealId: string | null,
  discount: number,
  lines: Array<{ quantity: number; unitPrice?: number; discount?: number; product?: string }>,
): Promise<string> => {
  const [q] = await verify.seed('crm_quote', [{
    name: `Quote Approval ${++k}`, crm_account: accountId, crm_contact: contactId, owner_id: rep.id, status: 'draft', discount,
    ...(dealId ? { crm_opportunity: dealId } : {}),
  }]);
  const id = String(q!.id);
  for (const l of lines) {
    await verify.seed('crm_quote_line_item', [{
      crm_quote: id, crm_product: l.product ?? productId, quantity: l.quantity, unit_price: l.unitPrice ?? 1_000, discount: l.discount ?? 0,
    }]);
  }
  return id;
};

/** A person's PATCH through the REST data door; answers status and body. */
const patch = async (who: Person, id: string, doc: Rec, locale = 'en'): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/crm_quote/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}`, 'accept-language': locale },
    body: JSON.stringify(doc),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const submit = (id: string, who: Person = rep, locale = 'en') => patch(who, id, { status: 'in_review' }, locale);
const said = (body: Rec): string => JSON.stringify(body);

const step = (id: string): Promise<Rec> => settle(async () => {
  const [open] = await requestsOf(id);
  expect(open, `an open approval step on quote ${id}`).toBeTruthy();
  return open!;
});
const decide = async (who: Person, id: string, verb: 'approve' | 'reject' = 'approve'): Promise<void> => {
  const open = await step(id);
  expect(slate(open)).toContain(who.id);
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open.id}/${verb}`, { comment: `${verb} in test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await settle(async () => expect((await requestsOf(id)).map((r) => r.id)).not.toContain(open.id));
};
/** Submitted, and a request opened on it. */
const sentForApproval = async (id: string, who: Person = rep): Promise<Rec> => {
  const res = await submit(id, who);
  expect(res.status, said(res.body)).toBe(200);
  expect(res.body.notice, said(res.body)).toBe('The quote has been submitted for approval and cannot be changed while it is pending.');
  await step(id);
  return stored(id);
};
/** Submitted, and nothing opened. */
const noApproval = async (id: string): Promise<void> => {
  const res = await submit(id);
  expect(res.status, said(res.body)).toBe(200);
  expect(res.body.notice, said(res.body)).toBe('This quote needs no approval. Once you send it to the customer, mark it Presented.');
  await quiet();
  expect(await requestsOf(id)).toHaveLength(0);
};
const present = (id: string) => patch(rep, id, { status: 'presented' });
const expectRefused = (res: { status: number; body: Rec }, sentence: string): void => {
  expect(res.status, said(res.body)).toBe(REFUSAL_CODES.locked.status);
  expect(said(res.body)).toContain(sentence);
};
const MUST_APPROVE = 'This quote must be approved before it can be presented to the customer.';
const EXCEEDED = "The quote's amount or discount is above what was approved. Submit it for review again.";

describe('the two numbers the hook body states as literals', () => {
  it('match LARGE_DEAL_AMOUNT and QUOTE_DISCOUNT_APPROVAL_PERCENT', () => {
    const body = String((approvalHooks as Rec[])[0]!.handler);
    const literal = (name: string): number => Number(new RegExp(`${name} = ([^;\\n]+)`).exec(body)?.[1]);
    expect(literal('LARGE_DEAL_AMOUNT')).toBe(LARGE_DEAL_AMOUNT);
    expect(literal('DISCOUNT_LINE')).toBe(QUOTE_DISCOUNT_APPROVAL_PERCENT);
  });
});

describe('hotcrm#3207: which quotes are approved (quote_approval_status)', CASE, () => {
  it('opportunity approved at 300,000; quote 300,000 at 10%: no approval, and it is presented', async () => {
    const q = await draftQuote(await openDeal(300_000, 300_000), 10, [{ quantity: 300 }]);
    await noApproval(q);
    expect(await stored(q)).toMatchObject({ approval_reason: [], discount_approval_status: 'not_required', approval_discount: 10, opportunity_approved_amount: 300_000 });
    expect((await stored(q)).approval_amount ?? null).toBeNull();
    const res = await present(q);
    expect(res.status, said(res.body)).toBe(200);
  });

  it('opportunity approved at 300,000; quote 400,000 at 10%: the sales manager approves, the opportunity is not approved again', async () => {
    const d = await openDeal(300_000, 300_000);
    const q = await draftQuote(d, 10, [{ quantity: 400 }]);
    const submitted = await sentForApproval(q);
    expect(submitted).toMatchObject({ approval_reason: ['over_approved_amount'], approval_amount: 400_000, submitted_by: rep.id });
    expectRefused(await present(q), 'locked');
    await decide(manager, q);
    await settle(async () => expect(await stored(q)).toMatchObject({ discount_approval_status: 'approved', approved_subtotal: 400_000, approved_discount: 10 }));
    expect(await requestsOf(q)).toHaveLength(0);
    expect(await verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: d })).toHaveLength(0);
    const res = await present(q);
    expect(res.status, said(res.body)).toBe(200);
  });

  it('opportunity approved at 300,000; quote 300,000 at 35%: the sales manager approves once', async () => {
    const q = await draftQuote(await openDeal(300_000, 300_000), 35, [{ quantity: 300 }]);
    expect((await sentForApproval(q)).approval_reason).toEqual(['discount_over']);
    await decide(manager, q);
    await settle(async () => expect((await stored(q)).discount_approval_status).toBe('approved'));
    await quiet();
    expect(await requestsOf(q), 'no second step under 500,000').toHaveLength(0);
  });

  it('subtotal over 500,000 and discount over 30%: after the manager it goes to the director', async () => {
    const q = await draftQuote(await openDeal(800_000, 800_000), 40, [{ quantity: 770 }]);
    expect((await sentForApproval(q)).approval_reason).toEqual(['discount_over']);
    await decide(manager, q);
    const second = await step(q);
    expect(slate(second)).toContain(director.id);
    expect((await stored(q)).discount_approval_status).toBe('pending');
    await decide(director, q);
    await settle(async () => expect((await stored(q)).discount_approval_status).toBe('approved'));
  });

  it('opportunity at 80,000 never approved, quote 120,000: approval needed (approved amount 0)', async () => {
    const q = await draftQuote(await openDeal(80_000), 0, [{ quantity: 120 }]);
    expect(await sentForApproval(q)).toMatchObject({ approval_reason: ['over_approved_amount'], opportunity_approved_amount: 0 });
  });

  it('the interim gap #3211 left is closed: a 100,000-plus quote on a deal under the line is not presented unapproved', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 150 }]);
    // Moved to In Review by the system, so no submission was judged.
    await systemUpdate(verify, 'crm_quote', { id: q, status: 'in_review' });
    await quiet();
    expect(await requestsOf(q), 'a system write opens no request').toHaveLength(0);
    expectRefused(await present(q), MUST_APPROVE);
    expect((await stored(q)).status).toBe('in_review');
  });

  it('opportunity not approved: a draft can be made, it cannot be submitted for review', async () => {
    const q = await draftQuote(await openDeal(300_000), 0, [{ quantity: 10 }]);
    const res = await submit(q);
    expect(res.status, said(res.body)).toBe(REFUSAL_CODES.locked.status);
    expect(said(res.body)).toContain('must be approved before the quote can be submitted for review');
  });

  it('not approved: it cannot be marked Presented, nor accepted', async () => {
    const q = await draftQuote(await openDeal(50_000), 40, [{ quantity: 10 }]);
    expectRefused(await present(q), MUST_APPROVE);
    // A quote already Presented before the card (system write) that needs approval under it.
    await systemUpdate(verify, 'crm_quote', { id: q, status: 'presented' });
    expectRefused(await patch(rep, q, { status: 'accepted' }), MUST_APPROVE);
    expect((await stored(q)).status).toBe('presented');
  });

  it('a manager\'s own quote goes to their direct manager', async () => {
    await systemUpdate(verify, 'sys_user', { id: manager.id, manager_id: director.id });
    try {
      const [q] = await verify.seed('crm_quote', [{
        name: `Quote Approval ${++k}`, crm_account: accountId, crm_contact: contactId, owner_id: manager.id, status: 'draft', discount: 40,
        crm_opportunity: await openDeal(50_000),
      }]);
      const id = String(q!.id);
      await verify.seed('crm_quote_line_item', [{ crm_quote: id, crm_product: productId, quantity: 10, unit_price: 1_000, discount: 0 }]);
      await sentForApproval(id, manager);
      const open = await step(id);
      expect(open.current_step).toBe('direct_manager_review');
      expect(slate(open)).toEqual([director.id]);
    } finally {
      await systemUpdate(verify, 'sys_user', { id: manager.id, manager_id: null });
    }
  });
});

describe('hotcrm#3207: revising and resubmitting', CASE, () => {
  it('after a revision within the approved subtotal and discount: no new approval; beyond it: approved again', async () => {
    const q = await draftQuote(await openDeal(50_000), 35, [{ quantity: 10 }]);
    await sentForApproval(q);
    await decide(manager, q);
    await settle(async () => expect(await stored(q)).toMatchObject({ discount_approval_status: 'approved', approved_discount: 35 }));
    expect((await present(q)).status).toBe(200);
    // Presented: the price cannot go beyond what was approved.
    expectRefused(await patch(rep, q, { discount: 40 }), EXCEEDED);
    // Revise: back to Draft; a smaller discount is submitted with no new approval.
    expect((await patch(rep, q, { status: 'draft' })).status).toBe(200);
    expect((await patch(rep, q, { discount: 32 })).status).toBe(200);
    await noApproval(q);
    expect((await stored(q)).discount_approval_status).toBe('approved');
    expect((await present(q)).status).toBe(200);
    // Deeper than approved: a new approval.
    expect((await patch(rep, q, { status: 'draft' })).status).toBe(200);
    expect((await patch(rep, q, { discount: 45 })).status).toBe(200);
    await sentForApproval(q);
  });

  it('a rejection sends the quote back to Draft; it is not presented', async () => {
    const q = await draftQuote(await openDeal(50_000), 40, [{ quantity: 10 }]);
    await sentForApproval(q);
    await decide(manager, q, 'reject');
    await settle(async () => expect(await stored(q)).toMatchObject({ status: 'draft', discount_approval_status: 'rejected' }));
    expectRefused(await present(q), MUST_APPROVE);
  });
});

describe('hotcrm#3208: the discount against the list price', CASE, () => {
  it('unit price at 65% of the list price, discount 0: approval needed', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 10, unitPrice: 650 }]);
    expect(await sentForApproval(q)).toMatchObject({ approval_reason: ['discount_over'], approval_discount: 35 });
  });

  it('line discount 20% plus header discount 20%: approval needed (36%)', async () => {
    const q = await draftQuote(await openDeal(50_000), 20, [{ quantity: 10, discount: 20 }]);
    expect(await sentForApproval(q)).toMatchObject({ approval_reason: ['discount_over'], approval_discount: 36 });
  });

  it('effective discount exactly 30%: no approval because of the discount', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 10, unitPrice: 700 }]);
    await noApproval(q);
    expect((await stored(q)).approval_discount).toBe(30);
  });

  it('a unit price above the list price counts as a 0 discount', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 10, unitPrice: 1_200 }]);
    await noApproval(q);
    expect((await stored(q)).approval_discount).toBe(0);
  });

  it('no list price: the sales manager approves and the reason is shown; no lines: the same', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 1, unitPrice: 500, product: noListProductId }]);
    const sent = await sentForApproval(q);
    expect(sent).toMatchObject({ approval_reason: ['discount_unknown'] });
    expect(sent.approval_discount ?? null).toBeNull();
    const open = await step(q);
    expect(slate(open)).toContain(manager.id);
    await decide(manager, q);
    await settle(async () => expect((await stored(q)).discount_approval_status).toBe('approved'));
    // Not judged: what was approved is the quote's own Discount % (0 here).
    expect((await stored(q)).approved_discount).toBe(0);
    expect((await present(q)).status).toBe(200);
    // …so a deeper Discount % on it is beyond what was approved.
    expectRefused(await patch(rep, q, { discount: 10 }), EXCEEDED);

    const empty = await draftQuote(await openDeal(50_000), 0, []);
    expect((await sentForApproval(empty)).approval_reason).toEqual(['discount_unknown']);
  });

  it('the reason is shown in the reader\'s language: zh-CN reads 「没有标准价，无法判断折扣」', async () => {
    const res = await verify.raw('/api/v1/meta/objects/crm_quote?locale=zh-CN', { headers: { authorization: `Bearer ${rep.token}`, 'accept-language': 'zh-CN' } });
    expect(await res.text()).toContain('没有标准价，无法判断折扣');
  });
});

describe('hotcrm#3207: accepting', CASE, () => {
  it('accepting an approved quote above the approved amount closes the opportunity won, with no new opportunity approval', async () => {
    const d = await openDeal(300_000, 300_000);
    const q = await draftQuote(d, 0, [{ quantity: 400 }]);
    await sentForApproval(q);
    await decide(manager, q);
    await settle(async () => expect((await stored(q)).discount_approval_status).toBe('approved'));
    expect((await present(q)).status).toBe(200);
    await systemUpdate(verify, 'crm_quote', { id: q, signed_copy: await committedFile(verify, rep.id) });
    const res = await patch(rep, q, { status: 'accepted' });
    expect(res.status, said(res.body)).toBe(200);
    await settle(async () => expect(await deal(d)).toMatchObject({ stage: 'closed_won', amount: 400_000 }));
    expect(await verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: d })).toHaveLength(0);
  });
});

// Both notices are shown to the person who submits and stored nowhere, so
// they read in THAT person's language (`locale: 'caller'`,
// objectstack#47157, hotcrm#3225), not the organization's.
describe('hotcrm#3225: the submit notices read in the submitting person\'s language', CASE, () => {
  const pack = (locale: string, key: 'submitted' | 'no_approval'): string =>
    (RevenueTranslations as Rec)[locale].hooks.quote_approval_status.texts[key].message;

  it.each(['zh-CN', 'ja-JP', 'es-ES'] as const)('%s', async (locale) => {
    const needs = await draftQuote(await openDeal(300_000, 300_000), 10, [{ quantity: 400 }]);
    const sent = await submit(needs, rep, locale);
    expect(sent.status, said(sent.body)).toBe(200);
    expect(sent.body.notice, said(sent.body)).toBe(pack(locale, 'submitted'));

    const fine = await draftQuote(await openDeal(300_000, 300_000), 10, [{ quantity: 300 }]);
    const none = await submit(fine, rep, locale);
    expect(none.status, said(none.body)).toBe(200);
    expect(none.body.notice, said(none.body)).toBe(pack(locale, 'no_approval'));
  });
});
