// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  hotcrmStack, signUpPerson, systemUpdate, committedFile, QUOTE_APPROVED, type Person,
} from './helpers/verify-stack';
import { RevenueTranslations } from '../src/revenue/translations';
import quoteHooks from '../src/revenue/objects/quote.hook';

type Rec = Record<string, any>;

/**
 * One accepted quote per opportunity (hotcrm#3256): `quote_one_accepted`
 * (`src/revenue/objects/quote.hook.ts`). A person's acceptance is refused
 * while another quote of the same opportunity is Accepted, naming it to
 * somebody who can open it (who cannot:
 * `test/3069-accept-on-unowned-deal.test.ts`), and
 * while the opportunity is Closed Lost. Closed Won alone is no refusal, a
 * system write passes, and a quote with no opportunity is not judged.
 *
 * Driven on the booted app, the acceptance through the REST door as a sales
 * rep. The fixture (accounts, deals, presented and approved quotes) is seeded
 * as the system: it is not the subject.
 */

let verify: VerifyStack;
let rep: Person;
beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@quote-one-accepted.test', {
    name: 'One Accept Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

let n = 0;

/** An account with a contact and, unless `stage` is null, a deal of the rep's at `stage`. */
const deal = async (stage: string | null = 'proposal', extra: Rec = {}) => {
  const k = ++n;
  const [account] = await verify.seed('crm_account', [{ name: `One Accept Co ${k}`, owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Una', last_name: `Accept ${k}`, email: `una${k}@quote-one-accepted.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [opp] = stage === null ? [undefined] : await verify.seed('crm_opportunity', [{
    name: `One Accept deal ${k}`, crm_account: account!.id, stage, amount: 5_000, close_date: '2030-06-30', owner_id: rep.id, ...extra,
  }]);
  return { account: String(account!.id), contact: String(contact!.id), opportunity: opp ? String(opp.id) : undefined };
};

/** A presented, approved, signed quote of `subtotal` on `d`'s deal. */
const presented = async (d: Awaited<ReturnType<typeof deal>>, name: string, subtotal: number): Promise<string> => {
  const [quote] = await verify.seed('crm_quote', [{
    name, status: 'presented', crm_account: d.account, crm_contact: d.contact,
    ...(d.opportunity ? { crm_opportunity: d.opportunity } : {}),
    quote_date: '2026-01-01', expiration_date: '2030-12-31', subtotal, owner_id: rep.id,
    signed_copy: await committedFile(verify, rep.id), ...QUOTE_APPROVED,
  }]);
  return String(quote!.id);
};

/** The rep's Accept through the REST door, in `locale`. */
const accept = async (id: string, locale = 'en') => {
  const res = await verify.raw(`/api/v1/data/crm_quote/${id}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}`, 'accept-language': locale },
    body: JSON.stringify({ status: 'accepted' }),
  });
  const text = await res.text();
  const parsed = (() => { try { return JSON.parse(text) as Rec; } catch { return {} as Rec; } })();
  return { status: res.status, code: parsed.code as string | undefined, message: String(parsed.error ?? ''), text };
};

const statusOf = async (id: string): Promise<string> => String((await verify.rows('crm_quote', { id }))[0]?.status);
const ordersOfDeal = (opportunity: string) => verify.rows('crm_sales_order', { crm_opportunity: opportunity });
const orderOf = (quote: string): Promise<Rec> => vi.waitFor(async () => {
  const orders = await verify.rows('crm_sales_order', { crm_quote: quote });
  expect(orders, 'the accepted quote created no order').toHaveLength(1);
  return orders[0]!;
}, { timeout: 15_000, interval: 50 });

const catalogue = (): Rec => (quoteHooks as Rec[]).find((h) => h.name === 'quote_one_accepted')?.refusals.VALIDATION_FAILED ?? {};
const packSentence = (locale: string, reason?: string): string => {
  const entry = (RevenueTranslations as Rec)[locale].hooks.quote_one_accepted.refusals.VALIDATION_FAILED;
  return String(reason ? entry.reasons[reason].message : entry.message);
};

describe('a second acceptance on one opportunity is refused, naming the accepted quote', () => {
  let d: Awaited<ReturnType<typeof deal>>;
  let a: string;
  let b: string;
  beforeAll(async () => {
    d = await deal();
    a = await presented(d, `Quote A ${n}`, 100_000);
    b = await presented(d, `Quote B ${n}`, 80_000);
  }, 60_000);

  it('A (100,000) is accepted and creates its order', async () => {
    const res = await accept(a);
    expect(res.status, res.text).toBe(200);
    await orderOf(a);
  }, 30_000);

  it('B (80,000) is refused with A\'s name, stays Presented, and the deal keeps one order', async () => {
    const res = await accept(b);
    expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(res.message).toContain(`quote Quote A ${n} of the same opportunity is already Accepted`);
    expect(res.message).toContain('create a new opportunity');
    expect(await statusOf(b)).toBe('presented');
    await new Promise((r) => setTimeout(r, 300));
    const orders = await ordersOfDeal(d.opportunity!);
    expect(orders.map((o) => o.crm_quote)).toEqual([a]);
  }, 30_000);

  it('the refusal answers in the caller\'s language, naming both quotes', async () => {
    const res = await accept(b, 'zh-CN');
    expect(res.status, res.text).toBe(400);
    expect(res.message).toBe(packSentence('zh-CN').replace('{{quote}}', `Quote B ${n}`).replace('{{other}}', `Quote A ${n}`));
  }, 30_000);

  it('a system write is not judged', async () => {
    await systemUpdate(verify, 'crm_quote', { id: b, status: 'accepted' });
    expect(await statusOf(b)).toBe('accepted');
  }, 30_000);
});

describe('an Accepted quote the rep cannot read still counts', () => {
  // A quote is its owner's (hotcrm#3069): quote A is another rep's, on the rep's
  // deal, so the rep cannot read it. `quote_one_accepted_unseen` finds it.
  it('B is refused without naming A, which is another rep\'s', async () => {
    const other = await signUpPerson(verify, 'other@quote-one-accepted.test', {
      name: 'Other Owner', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    const d = await deal();
    const [foreign] = await verify.seed('crm_account', [{ name: `Foreign Co ${n}`, owner_id: other.id }]);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Fay', last_name: `Foreign ${n}`, email: `fay${n}@quote-one-accepted.test`, crm_account: foreign!.id, owner_id: other.id,
    }]);
    const [hidden] = await verify.seed('crm_quote', [{
      name: `Hidden A ${n}`, status: 'accepted', crm_account: foreign!.id, crm_contact: contact!.id, crm_opportunity: d.opportunity,
      quote_date: '2026-01-01', expiration_date: '2030-12-31', subtotal: 50_000, owner_id: other.id,
      signed_copy: await committedFile(verify, other.id), ...QUOTE_APPROVED,
    }]);
    const unreadable = await verify.raw(`/api/v1/data/crm_quote/${String(hidden!.id)}`, {
      headers: { authorization: `Bearer ${rep.token}` },
    });
    expect(unreadable.status, 'the rep can read quote A, so this case proves nothing').not.toBe(200);
    const b = await presented(d, `Visible B ${n}`, 40_000);
    const res = await accept(b);
    expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(res.message).toContain('another quote of the same opportunity is already Accepted');
    expect(res.text).not.toContain('Hidden A');
    expect(await statusOf(b)).toBe('presented');
  }, 60_000);
});

describe('a Closed Lost opportunity takes no acceptance until it is reopened', () => {
  it('refused with the reopen sentence; reopened, the same quote is accepted', async () => {
    const d = await deal('closed_lost', { loss_reason: 'price' });
    const q = await presented(d, `Lost Quote ${n}`, 20_000);
    const res = await accept(q);
    expect({ status: res.status, code: res.code }, res.text).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(res.message).toBe(String(catalogue().reasons?.opportunity_closed_lost?.message).replace('{{subject}}', `Quote Lost Quote ${n}`));
    expect(await statusOf(q)).toBe('presented');
    await systemUpdate(verify, 'crm_opportunity', { id: d.opportunity, stage: 'negotiation', loss_reason: null });
    const again = await accept(q);
    expect(again.status, again.text).toBe(200);
    await orderOf(q);
  }, 60_000);
});

describe('what the rule leaves alone', () => {
  it('a deal closed won by hand, with no accepted quote, takes its first acceptance', async () => {
    const d = await deal('closed_won', { win_reason: 'other' });
    const q = await presented(d, `Won Quote ${n}`, 30_000);
    const res = await accept(q);
    expect(res.status, res.text).toBe(200);
    await orderOf(q);
  }, 60_000);

  it('quotes with no opportunity are each accepted', async () => {
    const d = await deal(null);
    const first = await presented(d, `Loose One ${n}`, 1_000);
    const second = await presented(d, `Loose Two ${n}`, 2_000);
    expect((await accept(first)).status).toBe(200);
    const res = await accept(second);
    expect(res.status, res.text).toBe(200);
  }, 60_000);
});
