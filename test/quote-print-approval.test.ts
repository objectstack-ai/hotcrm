// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ExpressionEngine } from '@objectstack/formula';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { QUOTE_PRINT_SYNC_LIMIT, QuotePrintStatusSyncFlow } from '../src/revenue/flows/quote-print-status-sync.flow';
import { conditionHolds, hotcrmStack, predicateUpdate, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * A quote is not printed before its approval, or its opportunity's, is
 * through (hotcrm#3209, Part of #3205), on the booted app.
 *
 * As ruled (2026-12-30, 「页面和列表上看不到打印按钮就够了」): Print Quote is not offered
 * on the record page or in the list. The button's `visible` reads the quote's
 * Print Status (`print_status`), which `quote_approval_status` writes and
 * `quote_print_status_sync` brings up to date when the opportunity changes.
 * The print door itself is not refused (acceptance item 2 waived), so nothing
 * here calls it.
 *
 * Each case reads the quote through the REST data door as the rep, the record
 * the console binds, and judges the button's own predicate on it with the
 * platform's CEL engine. Setting-up writes are the system's; the approvals
 * are decided for real by the approvers.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let rep: Person;
let manager: Person;
let admin: Person;
let accountId = '';
let contactId = '';
let productId = '';
let k = 0;

const OPPORTUNITY_SENTENCE = 'The opportunity this quote belongs to must be approved before the quote can be printed.';
const QUOTE_SENTENCE = 'This quote must be approved before it can be printed.';

beforeAll(async () => {
  verify = await hotcrmStack();
  const person = (name: string, positions: string[], permissionSets: string[]) =>
    signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}@quote-print.test`, { name, positions, permissionSets });
  rep = await person('Print Rep', ['crm_sales_rep'], ['sales_rep']);
  manager = await person('Print Manager', ['crm_sales_manager'], ['sales_manager']);
  admin = await person('Print Admin', [], ['system_admin']);
  const [account] = await verify.seed('crm_account', [{ name: 'Quote Print Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
  const [contact] = await verify.seed('crm_contact', [{ first_name: 'Pat', last_name: 'Print', crm_account: accountId, owner_id: rep.id }]);
  contactId = String(contact!.id);
  const [product] = await verify.seed('crm_product', [{ name: 'Print Widget', product_code: 'QP-1', is_active: true, list_price: 1_000 }]);
  productId = String(product!.id);
}, 180_000);

const CASE = { timeout: 90_000 };
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });

/** The quote as the console binds it: read by the rep through the REST door. */
const asRead = async (id: string, who: Person = rep): Promise<Rec> => {
  const res = await verify.apiAs(who.token, 'GET', `/data/crm_quote/${id}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as Rec).record;
};
/** Whether Print Quote is offered on `record`, by its own predicate. */
const offered = (record: Rec, who: Person = rep): boolean => {
  const result = ExpressionEngine.evaluate<boolean>(PrintQuoteAction.visible as never, { record, user: { id: who.id, positions: [] } } as never) as Rec;
  expect(result.ok, JSON.stringify(result)).toBe(true);
  return result.value === true;
};
const printable = async (id: string): Promise<{ status: unknown; offered: boolean }> => {
  const record = await asRead(id);
  return { status: record.print_status, offered: offered(record) };
};

const patch = async (who: Person, id: string, doc: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, 'PATCH', `/data/crm_quote/${id}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};

const openDeal = async (amount: number): Promise<string> => {
  const [d] = await verify.seed('crm_opportunity', [{
    name: `Print Deal ${++k}`, stage: 'qualification', amount, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id, primary_contact: contactId,
  }]);
  return String(d!.id);
};
const draftQuote = async (dealId: string, discount: number, lines: Array<{ quantity: number; unitPrice?: number; discount?: number }>): Promise<string> => {
  const [q] = await verify.seed('crm_quote', [{
    name: `Print Quote ${++k}`, crm_account: accountId, crm_contact: contactId, owner_id: rep.id, status: 'draft', discount, crm_opportunity: dealId,
  }]);
  const id = String(q!.id);
  for (const l of lines) {
    await verify.seed('crm_quote_line_item', [{ crm_quote: id, crm_product: productId, quantity: l.quantity, unit_price: l.unitPrice ?? 1_000, discount: l.discount ?? 0 }]);
  }
  return id;
};

const pendingOn = async (object: string, id: string): Promise<Rec[]> =>
  (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).filter((r) => r.status === 'pending');
const decide = async (object: string, id: string, who: Person, verb: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const [open] = await settle(async () => {
    const rows = await pendingOn(object, id);
    expect(rows.length, `a pending request on ${object} ${id}`).toBeGreaterThan(0);
    return rows;
  });
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open!.id}/${verb}`, { comment: `${verb} in test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await settle(async () => expect((await pendingOn(object, id)).map((r) => r.id)).not.toContain(open!.id));
};
const approve = (object: string, id: string, who: Person): Promise<void> => decide(object, id, who, 'approve');
const submitDeal = (d: string): Promise<unknown> =>
  verify.actions.run('crm_opportunity', 'submit_opportunity_approval', { as: rep.token, recordId: d, params: {} });

describe('Print Quote reads the quote alone, the same for everyone', () => {
  it('its predicate names no user and no permission: an administrator is bound the same way', () => {
    expect(String((PrintQuoteAction.visible as Rec).source)).not.toMatch(/current_user|user\.|permissions/);
    const held = { id: 'q', print_status: 'quote_unapproved' };
    expect(offered(held, rep)).toBe(false);
    expect(offered(held, admin)).toBe(false);
  });

  it('a quote saved before Print Status existed keeps its button; a first render with no record offers nothing', () => {
    expect(offered({ id: 'q' })).toBe(true);
    expect(offered({ id: 'q', print_status: null })).toBe(true);
    expect(offered({})).toBe(false);
  });

  it('a quote saved before Print Status existed whose quote approval is pending offers nothing', () => {
    expect(offered({ id: 'q', discount_approval_status: 'pending' })).toBe(false);
    expect(offered({ id: 'q', print_status: null, discount_approval_status: 'pending' })).toBe(false);
    expect(offered({ id: 'q', discount_approval_status: 'approved' })).toBe(true);
    // Print Status, once written, is the answer: a pending quote has it written as held.
    expect(offered({ id: 'q', print_status: 'printable', discount_approval_status: 'pending' })).toBe(true);
  });

  it('the reason is the card\'s sentence, in every locale', async () => {
    for (const [locale, sentences] of [
      ['zh-CN', ['报价单所属的商机需审批通过后才能打印。', '该报价单需审批通过后才能打印。']],
      ['en', [OPPORTUNITY_SENTENCE, QUOTE_SENTENCE]],
    ] as const) {
      const res = await verify.raw(`/api/v1/meta/objects/crm_quote?locale=${locale}`, { headers: { authorization: `Bearer ${rep.token}`, 'accept-language': locale } });
      const text = await res.text();
      for (const s of sentences) expect(text, locale).toContain(s);
    }
  });
});

describe('hotcrm#3209: the rules, on the booted app', CASE, () => {
  it('neither needs approval (50,000, no discount): printable from the Draft on', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 50 }]);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
    expect((await asRead(q)).opportunity_needs_approval).toBe(false);
  });

  it('the quote needs approval (35% discount): not printable, also as an administrator; printable once approved', async () => {
    const q = await draftQuote(await openDeal(50_000), 35, [{ quantity: 10 }]);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false }));
    expect(offered(await asRead(q, admin), admin)).toBe(false);
    expect((await patch(rep, q, { status: 'in_review' })).status).toBe(200);
    await settle(async () => expect((await asRead(q)).discount_approval_status).toBe('pending'));
    expect((await printable(q)).offered, 'pending is not approved').toBe(false);
    await approve('crm_quote', q, manager);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
  });

  it('a Draft write that deepens the discount past the line hides the button at once, before any submission', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 10 }]);
    await settle(async () => expect((await printable(q)).offered).toBe(true));
    expect((await patch(rep, q, { discount: 40 })).status).toBe(200);
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
    expect((await patch(rep, q, { discount: 10 })).status).toBe(200);
    expect(await printable(q)).toEqual({ status: 'printable', offered: true });
  });

  it('a line priced below the list price (65%, discount 0) holds the quote, through the line write alone', async () => {
    const q = await draftQuote(await openDeal(50_000), 0, [{ quantity: 10 }]);
    await settle(async () => expect((await printable(q)).offered).toBe(true));
    const [line] = await verify.rows('crm_quote_line_item', { crm_quote: q });
    const res = await verify.apiAs(rep.token, 'PATCH', `/data/crm_quote_line_item/${line!.id}`, { unit_price: 650 });
    expect(res.status, await res.clone().text()).toBe(200);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false }));
  });

  it('the opportunity needs approval (300,000, 10%): not printable until the opportunity is approved, then printable', async () => {
    // The opportunity's approval reaches the quote through this flow (its
    // ablation, a start condition that never holds, turns this case red).
    expect(QuotePrintStatusSyncFlow.name).toBe('quote_print_status_sync');
    const d = await openDeal(300_000);
    const q = await draftQuote(d, 10, [{ quantity: 300 }]);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'opportunity_unapproved', offered: false }));
    expect((await asRead(q)).opportunity_needs_approval).toBe(true);
    await verify.actions.run('crm_opportunity', 'submit_opportunity_approval', { as: rep.token, recordId: d, params: {} });
    await approve('crm_opportunity', d, manager);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
    expect((await asRead(q)).opportunity_needs_approval).toBe(false);
  });

  it('both need approval: the opportunity\'s sentence first, then the quote\'s, then printable', async () => {
    const d = await openDeal(300_000);
    const q = await draftQuote(d, 40, [{ quantity: 300 }]);
    await settle(async () => expect((await printable(q)).status).toBe('opportunity_unapproved'));
    await verify.actions.run('crm_opportunity', 'submit_opportunity_approval', { as: rep.token, recordId: d, params: {} });
    await approve('crm_opportunity', d, manager);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false }));
    expect((await patch(rep, q, { status: 'in_review' })).status).toBe(200);
    await approve('crm_quote', q, manager);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
  });

  it('changed above the approved range after approval: not printable until approved again', async () => {
    const q = await draftQuote(await openDeal(50_000), 35, [{ quantity: 10 }]);
    expect((await patch(rep, q, { status: 'in_review' })).status).toBe(200);
    await approve('crm_quote', q, manager);
    await settle(async () => expect((await printable(q)).offered).toBe(true));
    expect((await patch(rep, q, { status: 'draft' })).status).toBe(200);
    expect((await patch(rep, q, { discount: 32 })).status, 'within the approval').toBe(200);
    expect(await printable(q)).toEqual({ status: 'printable', offered: true });
    expect((await patch(rep, q, { discount: 45 })).status).toBe(200);
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
    // Submitted again and approved again: printable at the new discount.
    expect((await patch(rep, q, { status: 'in_review' })).status).toBe(200);
    await settle(async () => expect((await asRead(q)).discount_approval_status).toBe('pending'));
    expect((await printable(q)).offered).toBe(false);
    await approve('crm_quote', q, manager);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
  });

  it('a person\'s payload cannot approve the quote for printing', async () => {
    const q = await draftQuote(await openDeal(50_000), 40, [{ quantity: 10 }]);
    await settle(async () => expect((await printable(q)).offered).toBe(false));
    const res = await patch(admin, q, { discount_approval_status: 'approved', approved_discount: 50, approved_subtotal: 999_999, print_status: 'printable' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
  });

  it('a quote with no Print Status (saved before the field) keeps its button until its next change', async () => {
    const q = await draftQuote(await openDeal(50_000), 40, [{ quantity: 10 }]);
    // The upgrade's starting point: a row stored with no verdict. A write of
    // Print Status alone is no write the hook judges, so it lands as written.
    await systemUpdate(verify, 'crm_quote', { id: q, print_status: null });
    const before = await printable(q);
    expect(before.offered, JSON.stringify(before)).toBe(true);
    await systemUpdate(verify, 'crm_quote', { id: q, discount: 41 });
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
  });
});

describe('hotcrm#3209: every way in, and every way an approval ends', CASE, () => {
  it('the sync ends refused, never silently, when it reads as many open quotes as one run reads', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === 'quote_print_status_sync')!;
    const read = flow.nodes.find((n: Rec) => n.id === 'find_quotes');
    const edge = flow.edges.find((e: Rec) => e.target === 'end_truncated');
    expect(read.config.limit).toBe(QUOTE_PRINT_SYNC_LIMIT);
    expect(flow.nodes.find((n: Rec) => n.id === 'end_truncated').config.outcome).toBe('refused');
    expect(conditionHolds(verify, edge.condition, { openQuotes: new Array(QUOTE_PRINT_SYNC_LIMIT).fill({}) })).toBe(true);
    expect(conditionHolds(verify, edge.condition, { openQuotes: new Array(QUOTE_PRINT_SYNC_LIMIT - 1).fill({}) })).toBe(false);
  });

  it('a quote created by a person through REST is judged on its create, and again when its line lands', async () => {
    const d = await openDeal(50_000);
    const res = await verify.apiAs(rep.token, 'POST', '/data/crm_quote', {
      name: `Print Quote ${++k}`, crm_account: accountId, crm_contact: contactId, crm_opportunity: d, status: 'draft', discount: 0,
    });
    expect(res.status, await res.clone().text()).toBe(201);
    const q = String(((await res.json()) as Rec).id);
    // No lines yet: the discount cannot be judged (hotcrm#3208 rule 4).
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
    const line = await verify.apiAs(rep.token, 'POST', '/data/crm_quote_line_item', { crm_quote: q, crm_product: productId, quantity: 10, unit_price: 1_000 });
    expect(line.status, await line.clone().text()).toBe(201);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
  });

  it('a batch create (an array POST) writes Print Status on every row', async () => {
    const d = await openDeal(50_000);
    const row = () => ({ name: `Print Quote ${++k}`, crm_account: accountId, crm_contact: contactId, crm_opportunity: d, status: 'draft', discount: 0 });
    const large = await openDeal(300_000);
    const res = await verify.apiAs(rep.token, 'POST', '/data/crm_quote/createMany', [row(), { ...row(), crm_opportunity: large }]);
    expect(res.status, await res.clone().text()).toBe(201);
    const records = ((await res.json()) as Rec).records as Rec[];
    expect(records).toHaveLength(2);
    // Each row judged on its own input: no lines yet on the first (its
    // discount cannot be judged), the second's opportunity unapproved.
    expect((await asRead(String(records[0]!.id))).print_status).toBe('quote_unapproved');
    expect((await asRead(String(records[1]!.id))).print_status).toBe('opportunity_unapproved');
  });

  it('a quote approval rejected: not printable', async () => {
    const q = await draftQuote(await openDeal(50_000), 35, [{ quantity: 10 }]);
    expect((await patch(rep, q, { status: 'in_review' })).status).toBe(200);
    await decide('crm_quote', q, manager, 'reject');
    await settle(async () => expect((await asRead(q)).discount_approval_status).toBe('rejected'));
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
  });

  it('a quote approval recalled by its submitter: not printable', async () => {
    const q = await draftQuote(await openDeal(50_000), 35, [{ quantity: 10 }]);
    expect((await patch(rep, q, { status: 'in_review' })).status).toBe(200);
    await decide('crm_quote', q, rep, 'recall');
    await settle(async () => expect((await asRead(q)).discount_approval_status).not.toBe('pending'));
    expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false });
  });

  it('an opportunity approval rejected: its quote is still held by the opportunity', async () => {
    const d = await openDeal(300_000);
    const q = await draftQuote(d, 10, [{ quantity: 300 }]);
    await settle(async () => expect((await printable(q)).status).toBe('opportunity_unapproved'));
    await submitDeal(d);
    await decide('crm_opportunity', d, manager, 'reject');
    await settle(async () => expect((await verify.rows('crm_opportunity', { id: d }))[0]!.approval_status).toBe('rejected'));
    expect(await printable(q)).toEqual({ status: 'opportunity_unapproved', offered: false });
  });

  it('a 50,000 deal with a printable quote, raised to 300,000: the button goes', async () => {
    const d = await openDeal(50_000);
    const q = await draftQuote(d, 0, [{ quantity: 50 }]);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
    const res = await verify.apiAs(rep.token, 'PATCH', `/data/crm_opportunity/${d}`, { amount: 300_000 });
    expect(res.status, await res.clone().text()).toBe(200);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'opportunity_unapproved', offered: false }));
  });

  it('an opportunity closed, then reopened: released while closed, held again when reopened', async () => {
    const d = await openDeal(300_000);
    const q = await draftQuote(d, 10, [{ quantity: 300 }]);
    await settle(async () => expect((await printable(q)).status).toBe('opportunity_unapproved'));
    await systemUpdate(verify, 'crm_opportunity', { id: d, stage: 'closed_lost', loss_reason: 'competitor' });
    await settle(async () => expect((await printable(q)).status).not.toBe('opportunity_unapproved'));
    await systemUpdate(verify, 'crm_opportunity', { id: d, stage: 'qualification' });
    await settle(async () => expect(await printable(q)).toEqual({ status: 'opportunity_unapproved', offered: false }));
  });

  it('a deal approved before Approved Amount existed, lowered by a bulk update: its quotes are judged again', async () => {
    // Approved with no Approved Amount: the Amount is what was approved. A
    // by-id write carries the Amount into Approved Amount first
    // (`opportunity.hook.ts`), which the Approved Amount arm sees; a bulk
    // (predicate) write does not, so only the Amount arm for such a deal does.
    const d1 = await openDeal(300_000);
    const d2 = await openDeal(300_000);
    for (const d of [d1, d2]) await systemUpdate(verify, 'crm_opportunity', { id: d, approval_status: 'approved', approved_amount: null });
    const q = await draftQuote(d1, 0, [{ quantity: 200 }]);
    await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
    // 300,000 to 150,000: still over the line and still approved; the
    // quote's 200,000 is now above what was approved.
    await predicateUpdate(verify, 'crm_opportunity', { amount: 150_000 }, { id: { $in: [d1, d2] } }, admin.token);
    const [deal] = await verify.rows('crm_opportunity', { id: d1 });
    expect(deal).toMatchObject({ amount: 150_000, approval_status: 'approved', approved_amount: null });
    await settle(async () => expect(await printable(q)).toEqual({ status: 'quote_unapproved', offered: false }));
  });

  it('a predicate (bulk) update of a price field does not re-judge Print Status', async () => {
    const d = await openDeal(50_000);
    const q1 = await draftQuote(d, 0, [{ quantity: 10 }]);
    const q2 = await draftQuote(d, 0, [{ quantity: 10 }]);
    for (const q of [q1, q2]) await settle(async () => expect(await printable(q)).toEqual({ status: 'printable', offered: true }));
    await predicateUpdate(verify, 'crm_quote', { discount: 40 }, { id: { $in: [q1, q2] } }, admin.token);
    for (const q of [q1, q2]) {
      const after = await asRead(q);
      expect(Number(after.discount)).toBe(40);
      // As documented in the hook: one payload for every row, so nothing is
      // derived; the quote's next by-id write brings it up to date.
      expect(after.print_status).toBe('printable');
    }
    await systemUpdate(verify, 'crm_quote', { id: q1, discount: 40 });
    expect((await printable(q1)).status).toBe('quote_unapproved');
  });
});


describe('hotcrm#3209: the demo quotes, as the seed leaves them after install', () => {
  // Read on the booted, seeded app (`revenue.seed.ts`). The Accepted Acme
  // renewal (subtotal 220,000, at or over the large-deal line) is printable
  // because its deal is seeded approved at 220,000 (`sales.seed.ts`, #3271):
  // an Accepted quote is frozen, so no later approval could reach it. The two
  // quotes on open, unapproved large deals stay held on purpose, the demo's
  // pending and expired cases.
  it('each of the six reads the Print Status its own facts give it', async () => {
    const expected: Record<string, string> = {
      'Initech Cloud Migration Estimate': 'printable', // Draft, 80,000
      'Globex Manufacturing Suite Proposal': 'printable', // Presented, 95,000
      'Stark Medical Pilot Quote': 'printable', // Rejected, 45,000, no opportunity
      'Acme Annual Renewal 2025 Quote': 'printable', // Accepted, 220,000, deal closed won and approved at 220,000
      'Acme Platform Upgrade Quote': 'opportunity_unapproved', // Expired, deal 150,000 still open
      'Wayne Enterprise License Quote': 'opportunity_unapproved', // In Review, deal 1,200,000
    };
    for (const [name, status] of Object.entries(expected)) {
      const [q] = await verify.rows('crm_quote', { name });
      expect(q, name).toBeDefined();
      expect(q!.print_status, name).toBe(status);
    }
  });

  it('the won Acme renewal carries its Large Deal Approval at the amount it was won at (#3271)', async () => {
    const [deal] = await verify.rows('crm_opportunity', { name: 'Acme Annual Renewal 2025' });
    expect(deal).toMatchObject({ stage: 'closed_won', amount: 220_000, approval_status: 'approved', approved_amount: 220_000 });
    // The realistic pending and expired cases keep no approval.
    for (const name of ['Wayne Enterprise License', 'Acme Platform Upgrade']) {
      const [open] = await verify.rows('crm_opportunity', { name });
      expect(open?.approval_status, name).not.toBe('approved');
    }
  });
});
