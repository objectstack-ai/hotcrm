// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Opportunity } from '../src/sales/objects/opportunity.object';
import { OpportunityLineTotalFields } from '../src/revenue/extensions/opportunity-line-total.extension';
import { LARGE_DEAL_AMOUNT } from '../src/sales/objects/_thresholds';
import { packFor } from './helpers/composed-stack';
import { committedFile, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * What the deal's Amount and Pre-Discount Amount say about who sets Amount is
 * what sets it (hotcrm#3027; the maintainer's ruling A, 「都按推荐」,
 * 2026-12-21, comment 7903785476).
 *
 * A rep who priced a deal on its quote saw the deal still at its typed Amount,
 * with no lines and Pre-Discount Amount 0, and nothing on the deal said this is
 * how the product works. The help now states four facts and no more:
 *
 *  1. Amount is typed, or the sum of the deal's own product lines once it has
 *     them (Amount's own help: the app package's field, shown with the
 *     quote-and-product module disabled, so it names no quote);
 *  2. a quote's lines and subtotal stay on the quote;
 *  3. accepting a quote sets Amount to the quote's subtotal less its discount;
 *  4. what a quote is above the deal's approved amount is approved on the
 *     quote, not by raising Amount (hotcrm#3207, which replaced "raise
 *     Amount to the quote's subtotal and submit the deal").
 *
 * Facts 2 to 4 ride the revenue module's own field, Pre-Discount Amount, so
 * they leave with the module. Each sentence is held here twice: to its words in
 * all four packs (each pack's own labels), and to the behaviour it names, on
 * one deal driven through the real hooks and flows.
 */

type Rec = Record<string, any>;

const LOCALES = ['en', 'zh-CN', 'es-ES', 'ja-JP'] as const;
type Locale = (typeof LOCALES)[number];

const pack = (locale: Locale): Rec => {
  const p = packFor(locale);
  if (!p) throw new Error(`no ${locale} pack`);
  return p;
};
const field = (locale: Locale, name: string): Rec => pack(locale).objects?.crm_opportunity?.fields?.[name] ?? {};
const amountHelp = (locale: Locale): string => String(field(locale, 'amount').help ?? '');
const preDiscountHelp = (locale: Locale): string => String(field(locale, 'pre_discount_amount').help ?? '');
const quoteLabel = (locale: Locale, name: string): string => String(pack(locale).objects?.crm_quote?.fields?.[name]?.label ?? '');
const quoteObjectLabel = (locale: Locale): string => String(pack(locale).objects?.crm_quote?.label ?? '');
const flowLabel = (locale: Locale): string => String(pack(locale).flows?.opportunity_approval?.label ?? '');
const digits = (s: string): number[] => (s.match(/\d[\d.,]*/g) ?? []).map((n) => Number(n.replace(/[.,]/g, '')));

/**
 * Each fact's words, per pack. The labels are read from the pack rather than
 * written here, so a relabel moves the help with it or turns this red.
 */
const WORDS: Record<Locale, { typed: RegExp; ownLines: RegExp; notBack: RegExp; accepting: RegExp; excess: RegExp }> = {
  en: { typed: /Typed here/, ownLines: /product lines of its own, the sum of those lines/, notBack: /stay on the quote: they are not copied back/, accepting: /Accepting a quote sets Amount to/, excess: /What a quote is above this opportunity's approved amount is approved on the quote/ },
  'zh-CN': { typed: /在此手工填写/, ownLines: /自己的产品行之后，为这些产品行之和/, notBack: /只留在报价单上，不会回写本商机/, accepting: /接受报价单时，「金额」改为/, excess: /报价单超出本商机批准金额的部分，在报价单上审批/ },
  'es-ES': { typed: /Se escribe aquí/, ownLines: /sus propias líneas de producto, es la suma de esas líneas/, notBack: /se quedan en la cotización: no se copian/, accepting: /Al aceptar una cotización, el Monto pasa a ser/, excess: /Lo que una cotización supere el importe aprobado de esta oportunidad se aprueba en la cotización/ },
  'ja-JP': { typed: /ここに手入力します/, ownLines: /独自の商品明細があるときは、その明細の合計/, notBack: /見積に残り、この商談には書き戻されません/, accepting: /見積で受注を確定すると、「金額」は/, excess: /この商談で認められた金額を超える見積は、見積の側で審査されます/ },
};

describe('the help says the four facts, in all four packs (hotcrm#3027)', () => {
  it('the English packs are the source, word for word', () => {
    expect(amountHelp('en')).toBe((Opportunity as Rec).fields.amount.description);
    expect(preDiscountHelp('en')).toBe(OpportunityLineTotalFields.pre_discount_amount.description);
  });

  for (const locale of LOCALES) {
    describe(locale, () => {
      const w = WORDS[locale];

      it('fact 1, on Amount: typed, or the sum of the deal\'s own product lines', () => {
        expect(amountHelp(locale)).toMatch(w.typed);
        expect(amountHelp(locale)).toMatch(w.ownLines);
      });

      it('Amount\'s help reads true with the quote module off: it names no quote', () => {
        const quote = quoteObjectLabel(locale);
        expect(quote, 'the pack labels the quote').not.toBe('');
        expect(amountHelp(locale)).not.toContain(quote);
      });

      it('fact 2, on Pre-Discount Amount: a quote\'s lines and subtotal stay on the quote', () => {
        expect(preDiscountHelp(locale)).toMatch(w.notBack);
      });

      it('fact 3: accepting sets Amount to the quote\'s Subtotal less its Discount Amount, by the pack\'s labels', () => {
        const help = preDiscountHelp(locale);
        expect(help).toMatch(w.accepting);
        for (const label of [quoteLabel(locale, 'subtotal'), quoteLabel(locale, 'discount_amount')]) {
          expect(label).not.toBe('');
          expect(help).toContain(label);
        }
      });

      it('fact 4: what a quote is above the approved amount is approved on the quote (hotcrm#3207)', () => {
        const help = preDiscountHelp(locale);
        expect(help).toMatch(w.excess);
        // It no longer tells the rep to raise Amount and submit the deal.
        expect(digits(help)).toEqual([]);
        expect(flowLabel(locale)).not.toBe('');
        expect(help).not.toContain(flowLabel(locale));
      });
    });
  }

  it('ja-JP calls accepting a quote 受注, never 承認 (the pack\'s Accept dialog, #3025)', () => {
    const help = preDiscountHelp('ja-JP');
    expect(help).toContain('受注');
    expect(help).not.toContain('承認');
  });
});

describe('each fact is what the deal does (hotcrm#3027)', () => {
  /**
   * Waits on a real approval run: the request opening and the manager's
   * decision, each polled up to 15 s, then the close-won the acceptance sets
   * off. The budget is the sum of those waits.
   */
  const CASE_BUDGET = 60_000;

  let verify: VerifyStack;
  let rep: Person;
  let manager: Person;
  let accountId: string;
  let contactId: string;
  let k = 0;

  beforeAll(async () => {
    verify = await hotcrmStack();
    rep = await signUpPerson(verify, 'rep@opportunity-amount-help.test', {
      name: 'Amount Help Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    manager = await signUpPerson(verify, 'manager@opportunity-amount-help.test', {
      name: 'Amount Help Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
    });
    const [account] = await verify.seed('crm_account', [{ name: 'Amount Help Co', owner_id: rep.id, approval_status: 'approved' }]);
    accountId = String(account!.id);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Ana', last_name: 'Buyer', email: 'ana@opportunity-amount-help.test', crm_account: accountId, owner_id: rep.id,
    }]);
    contactId = String(contact!.id);
  }, 180_000);

  const deal = async (amount: number): Promise<string> => {
    const [d] = await verify.seed('crm_opportunity', [{
      name: `Amount Help Deal ${++k}`, amount, stage: 'negotiation', close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id,
      primary_contact: contactId,
    }]);
    return String(d!.id);
  };
  const product = async (price: number): Promise<string> => {
    const [p] = await verify.seed('crm_product', [{ name: `Amount Help Product ${++k}`, product_code: `AH-${k}`, is_active: true, list_price: price }]);
    return String(p!.id);
  };
  const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

  it('fact 1: a typed Amount stands until the deal has lines; then it is their sum', async () => {
    const id = await deal(25_000);
    expect(Number((await stored('crm_opportunity', id)).amount)).toBe(25_000);
    await verify.seed('crm_opportunity_line_item', [{ crm_opportunity: id, crm_product: await product(18_000), quantity: 2, unit_price: 18_000 }]);
    expect(Number((await stored('crm_opportunity', id)).amount)).toBe(36_000);
  });

  it('facts 2 to 4: a 120,000 quote on a 25,000 deal stays on the quote, is approved on the quote, not by raising Amount, and is won at its net', async () => {
    const id = await deal(25_000);
    const [q] = await verify.seed('crm_quote', [{
      name: `Amount Help Quote ${k}`, crm_account: accountId, crm_contact: contactId, crm_opportunity: id, owner_id: rep.id,
      status: 'draft', quote_date: '2030-01-01', expiration_date: '2030-12-31', discount: 10, tax: 0, shipping_handling: 0,
    }]);
    const quoteId = String(q!.id);
    await verify.seed('crm_quote_line_item', [{ crm_quote: quoteId, crm_product: await product(120_000), quantity: 1, unit_price: 120_000 }]);
    await systemUpdate(verify, 'crm_quote', { id: quoteId, discount: 10 });
    await systemUpdate(verify, 'crm_quote', { id: quoteId, status: 'presented', signed_copy: await committedFile(verify, rep.id) });
    const quote = await stored('crm_quote', quoteId);
    expect([Number(quote.subtotal), Number(quote.discount_amount)]).toEqual([120_000, 12_000]);

    // Fact 2: the quote's line and subtotal stay on the quote.
    expect(await verify.rows('crm_opportunity_line_item', { crm_opportunity: id })).toHaveLength(0);
    expect(Number((await stored('crm_opportunity', id)).amount)).toBe(25_000);

    // Fact 4: the 120,000 is above what the deal was approved for (nothing),
    // so Accept is refused until the QUOTE is approved (hotcrm#3207) ...
    const accept = (): Promise<Rec | null> => verify.hooks
      .run('crm_quote', 'update', { id: quoteId, status: 'accepted' }, { as: rep.token })
      .then(() => null, (e: unknown) => e as Rec);
    const refused = await accept();
    expect(refused).toMatchObject({ code: 'RECORD_LOCKED', status: 409 });
    expect(String(refused?.userMessage)).toContain('must be approved before it can be presented');
    expect(120_000).toBeGreaterThanOrEqual(LARGE_DEAL_AMOUNT);

    // ... on the quote: revised, submitted, approved by a manager. Amount is
    // not raised and the deal is not submitted.
    await verify.hooks.run('crm_quote', 'update', { id: quoteId, status: 'draft' }, { as: rep.token });
    await verify.hooks.run('crm_quote', 'update', { id: quoteId, status: 'in_review' }, { as: rep.token });
    const request = await vi.waitFor(async () => {
      const open = (await verify.rows('sys_approval_request', { object_name: 'crm_quote', record_id: quoteId }))
        .filter((r) => r.status === 'pending');
      expect(open, 'one pending request').toHaveLength(1);
      return open[0]!;
    }, { timeout: 15_000, interval: 100 });
    const res = await verify.apiAs(manager.token, 'POST', `/approvals/requests/${request.id}/approve`, { comment: 'approve by test.' });
    expect(res.status, await res.clone().text()).toBe(200);
    await vi.waitFor(async () => {
      expect((await stored('crm_quote', quoteId)).discount_approval_status).toBe('approved');
    }, { timeout: 15_000, interval: 100 });
    await verify.hooks.run('crm_quote', 'update', { id: quoteId, status: 'presented' }, { as: rep.token });
    expect(Number((await stored('crm_opportunity', id)).amount)).toBe(25_000);
    expect((await stored('crm_opportunity', id)).approval_status ?? 'not_required').not.toBe('approved');

    // Fact 3: accepting sets Amount to the Subtotal less the Discount Amount.
    expect(await accept()).toBeNull();
    const won = await vi.waitFor(async () => {
      const d = await stored('crm_opportunity', id);
      if (d.stage !== 'closed_won') throw new Error(`deal still ${d.stage}`);
      return d;
    }, { timeout: 10_000, interval: 50 });
    expect(Number(won.amount)).toBe(120_000 - 12_000);
  }, CASE_BUDGET);
});
