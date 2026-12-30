// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ExpressionEngine } from '@objectstack/formula';
import { PrintQuoteAction } from '../src/revenue/actions/quote.actions';
import { QuotePrintStatusSyncFlow } from '../src/revenue/flows/quote-print-status-sync.flow';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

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
const approve = async (object: string, id: string, who: Person): Promise<void> => {
  const [open] = await settle(async () => {
    const rows = await pendingOn(object, id);
    expect(rows.length, `a pending request on ${object} ${id}`).toBeGreaterThan(0);
    return rows;
  });
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open!.id}/approve`, { comment: 'approve in test.' });
  expect(res.status, await res.clone().text()).toBe(200);
  await settle(async () => expect((await pendingOn(object, id)).map((r) => r.id)).not.toContain(open!.id));
};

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
