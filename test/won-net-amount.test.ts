// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  committedFile, conditionHolds, flowRuns, hotcrmStack, landedFlowRuns, recordEngineWrites, runScheduledFlow, signUpPerson, switchFlow, systemUpdate, type Person,
} from './helpers/verify-stack';
import { WON_NET_SWEEP_LIMIT } from '../src/revenue/flows/won-net-amount-backfill.flow';
import quoteApprovalHooks from '../src/revenue/objects/quote.approval.hook';

/**
 * A deal won by accepting a quote is won at the quote's net amount (hotcrm#2945;
 * the maintainer's ruling of 2026-12-06 「按综合建议裁决」, comment 7450793853).
 *
 * - Q1 = B: on accept, the deal's Amount becomes the accepted quote's subtotal
 *   less its discount amount, tax and shipping excluded; the pre-discount
 *   figure stays in Pre-Discount Amount (the #2952 roll-up).
 * - Q2: the large-deal won alert judges the net amount; the approval threshold
 *   and the sharing rules keep the pre-discount one (nothing here moves them).
 * - Backfill: deals already won take their accepted quote's net, once
 *   (`won_net_amount_backfill`).
 *
 * The card's figures: lines 4 × 50,000 and 14 × 75,000 (1,250,000), a quote at
 * 25% off, so discount 312,500 and net 937,500.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@won-net-amount.test', {
    name: 'Won Net Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
/** Long enough for an `async` cascade a write scheduled to land. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 1_000));

/**
 * A rep's deal with the given lines and a Presented quote copying them, at a
 * quote discount. The deal's Large Deal Approval is granted when it needs one,
 * so the acceptance is the ordinary one.
 */
const presentedDeal = async (
  lines: Array<[number, number]>,
  quote: { discount: number; tax?: number; shipping_handling?: number },
) => {
  const [account] = await verify.seed('crm_account', [{ name: `Won Net Co ${++k}`, owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Wen', last_name: `Buyer ${k}`, email: `wen${k}@won-net-amount.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const products = await verify.seed('crm_product', lines.map(([, price], i) => ({
    name: `Won Net Product ${k}.${i}`, product_code: `WN-${k}-${i}`, is_active: true, list_price: price,
  })));
  const [deal] = await verify.seed('crm_opportunity', [{
    name: `Won Net Deal ${k}`, amount: 1_000, stage: 'proposal', close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id,
    primary_contact: contact!.id,
  }]);
  // System lines (as `quote_generation`'s copy and the seed write them), so no
  // approval opens on the way; the deal's amount rolls up from them.
  await verify.seed('crm_opportunity_line_item', lines.map(([quantity, unit_price], i) => ({
    crm_opportunity: deal!.id, crm_product: products[i]!.id, quantity, unit_price,
  })));
  await systemUpdate(verify, 'crm_opportunity', { id: deal!.id, approval_status: 'approved' });
  const [q] = await verify.seed('crm_quote', [{
    name: `Won Net Quote ${k}`, crm_account: account!.id, crm_contact: contact!.id, crm_opportunity: deal!.id, owner_id: rep.id,
    status: 'draft', quote_date: '2030-01-01', expiration_date: '2030-12-31',
    discount: quote.discount, tax: quote.tax ?? 0, shipping_handling: quote.shipping_handling ?? 0,
  }]);
  await verify.seed('crm_quote_line_item', lines.map(([quantity, unit_price], i) => ({
    crm_quote: q!.id, crm_product: products[i]!.id, quantity, unit_price,
  })));
  // The subtotal rolls up from the lines; `quote_workflow` derives the rest.
  await systemUpdate(verify, 'crm_quote', { id: q!.id, discount: quote.discount });
  await systemUpdate(verify, 'crm_quote', { id: q!.id, status: 'presented', signed_copy: await committedFile(verify, rep.id) });
  return { deal: deal!, quote: q! };
};

/** The rep accepts; the close-won is `async`, so wait for the deal to close. */
const accept = async (quoteId: string, dealId: string): Promise<Rec> => {
  await verify.hooks.run('crm_quote', 'update', { id: quoteId, status: 'accepted' }, { as: rep.token });
  return vi.waitFor(async () => {
    const d = await stored('crm_opportunity', dealId);
    if (d.stage !== 'closed_won') throw new Error(`deal still ${d.stage}`);
    return d;
  }, { timeout: 10_000, interval: 50 });
};

describe('accepting a quote wins the deal at its net amount (hotcrm#2945)', () => {
  it('1,250,000 at 25% off: Amount 937,500, Pre-Discount Amount 1,250,000', async () => {
    const { deal, quote } = await presentedDeal([[4, 50_000], [14, 75_000]], { discount: 25 });
    const q = await stored('crm_quote', quote.id);
    expect([Number(q.subtotal), Number(q.discount_amount), Number(q.total_price)]).toEqual([1_250_000, 312_500, 937_500]);
    expect(Number((await stored('crm_opportunity', deal.id)).amount)).toBe(1_250_000);

    const won = await accept(quote.id, deal.id);
    expect(Number(won.amount)).toBe(937_500);
    expect(Number(won.pre_discount_amount)).toBe(1_250_000);
  });

  it('tax and shipping are not won revenue: Amount is subtotal less discount, not the quote total', async () => {
    const { deal, quote } = await presentedDeal([[2, 100_000]], { discount: 10, tax: 18_000, shipping_handling: 2_000 });
    const q = await stored('crm_quote', quote.id);
    expect(Number(q.total_price)).toBe(200_000);
    const won = await accept(quote.id, deal.id);
    expect(Number(won.amount)).toBe(180_000);
    expect(Number(won.pre_discount_amount)).toBe(200_000);
  });

  it('a line written to the won deal afterwards does not put the line total back into Amount', async () => {
    const { deal, quote } = await presentedDeal([[4, 50_000], [14, 75_000]], { discount: 25 });
    await accept(quote.id, deal.id);
    const [line] = await verify.rows('crm_opportunity_line_item', { crm_opportunity: deal.id });
    // Only a system write can still reach a closed deal's line.
    await systemUpdate(verify, 'crm_opportunity_line_item', { id: line!.id, quantity: 5 });
    const after = await stored('crm_opportunity', deal.id);
    expect(Number(after.amount)).toBe(937_500);
    expect(Number(after.pre_discount_amount)).toBe(1_300_000);
  });
});

describe('a quote priced over what its deal was approved for is approved on the quote (hotcrm#3207, adjusting ruling D on hotcrm#2958)', () => {
  /**
   * The deal reads 25,000 (typed, no lines) and needed no approval; its quote
   * is priced at 120,000. Accepting would win it at 120,000, a large deal no one
   * approved. Ruling D (「2958 选 D」, 2026-12-06) refused that until the deal
   * was raised and approved; hotcrm#3207 approves the excess on the QUOTE
   * (`quote_approval_status`), and the deal is not approved again.
   */
  const underLineDeal = async (dealFields: Rec = { amount: 25_000 }, quotePrice = 120_000, discount = 0) => {
    const [account] = await verify.seed('crm_account', [{ name: `Under Line Co ${++k}`, owner_id: rep.id }]);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Una', last_name: `Buyer ${k}`, email: `una${k}@won-net-amount.test`, crm_account: account!.id, owner_id: rep.id,
    }]);
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Under Line Deal ${k}`, stage: 'negotiation', close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id, ...dealFields,
    }]);
    const [product] = await verify.seed('crm_product', [{ name: `Under Line Product ${k}`, product_code: `UL-${k}`, is_active: true, list_price: quotePrice }]);
    const [q] = await verify.seed('crm_quote', [{
      name: `Under Line Quote ${k}`, crm_account: account!.id, crm_contact: contact!.id, crm_opportunity: deal!.id, owner_id: rep.id,
      status: 'draft', quote_date: '2030-01-01', expiration_date: '2030-12-31', discount, tax: 0, shipping_handling: 0,
    }]);
    await verify.seed('crm_quote_line_item', [{ crm_quote: q!.id, crm_product: product!.id, quantity: 1, unit_price: quotePrice }]);
    await systemUpdate(verify, 'crm_quote', { id: q!.id, discount });
    await systemUpdate(verify, 'crm_quote', { id: q!.id, status: 'presented', signed_copy: await committedFile(verify, rep.id) });
    return { deal: deal!, quote: q! };
  };

  it('25,000 deal, 120,000 quote: acceptance is refused, and nothing moves', async () => {
    const { deal, quote } = await underLineDeal();
    const err = await verify.hooks.run('crm_quote', 'update', { id: quote.id, status: 'accepted' }, { as: rep.token })
      .then(() => null, (e: unknown) => e as Rec);
    expect(err).toMatchObject({ code: 'RECORD_LOCKED', status: 409 });
    // The quote's own approval refuses it, not a hold on the deal.
    expect(String(err?.userMessage)).toContain('must be approved before it can be presented');
    expect((await stored('crm_quote', quote.id)).status).toBe('presented');
    await settle();
    const d = await stored('crm_opportunity', deal.id);
    expect([d.stage, Number(d.amount)]).toEqual(['negotiation', 25_000]);
  });

  it('a deal approved at 150,000 accepts a quote of 600,000 once the quote is approved, without approving the deal again', async () => {
    const { deal, quote } = await underLineDeal({ amount: 150_000, approval_status: 'approved', approved_amount: 150_000 }, 600_000, 10);
    const err = await verify.hooks.run('crm_quote', 'update', { id: quote.id, status: 'accepted' }, { as: rep.token })
      .then(() => null, (e: unknown) => e as Rec);
    expect(err).toMatchObject({ code: 'RECORD_LOCKED', status: 409 });
    expect(String(err?.userMessage)).toContain('must be approved before it can be presented');
    expect((await stored('crm_quote', quote.id)).status).toBe('presented');
    // The quote's approval granted (the approval node's mirror write): it
    // stamps the 600,000 it approved, and the deal stays approved at 150,000.
    await systemUpdate(verify, 'crm_quote', { id: quote.id, discount_approval_status: 'approved' });
    expect(Number((await stored('crm_quote', quote.id)).approved_subtotal)).toBe(600_000);
    const won = await accept(quote.id, deal.id);
    expect(Number(won.amount)).toBe(540_000); // 600,000 less 10%
    expect(Number(won.approved_amount)).toBe(150_000);
  });

  it('a deal whose Amount reads back absent is judged at an approved amount of 0, never let through (hotcrm#2960)', async () => {
    // Approved with no Approved Amount: the approval covers the deal's Amount
    // as it stands. Read back absent (a field the caller cannot read), that
    // Amount must count as 0, not NaN (120,000 > NaN is false). The handler is
    // driven directly, its read answering without `amount`.
    const gate = quoteApprovalHooks.find((h) => h.name === 'quote_approval_status')!;
    const accept = (deal: Rec) => (gate.handler as (ctx: never) => Promise<unknown>)({
      event: 'beforeUpdate',
      object: 'crm_quote',
      user: { id: 'rep' },
      input: { id: 'q1', status: 'accepted' },
      previous: { id: 'q1', name: 'Absent Amount Quote', status: 'presented', crm_opportunity: 'd1', subtotal: 120_000, discount: 0, discount_approval_status: 'not_required' },
      api: { object: () => ({ findOne: async () => deal, find: async () => [{ list_price: 120_000, unit_price: 120_000, discount: 0 }] }) },
    } as never).then(() => null, (e: unknown) => e as Rec);
    const absent = await accept({ id: 'd1', stage: 'negotiation', approval_status: 'approved' });
    expect(absent).toMatchObject({ code: 'RECORD_LOCKED', status: 409 });
    // Control: the same approval with its Amount present at the quote's
    // 120,000 covers the quote, so the gate admits it. The pair separates the
    // guard from no guard: without it the absent Amount is admitted as well.
    const present = await accept({ id: 'd1', stage: 'negotiation', approval_status: 'approved', amount: 120_000 });
    expect(present).toBeNull();
  });

  it('once the deal is approved, accepting wins it at the net, and the large-deal won alert runs', async () => {
    const { deal, quote } = await underLineDeal();
    // What the refusal asks for: the deal brought up and sent; the approver approves.
    await systemUpdate(verify, 'crm_opportunity', { id: deal.id, amount: 120_000, approval_status: 'approved' });
    const won = await accept(quote.id, deal.id);
    expect(Number(won.amount)).toBe(120_000);
    expect((await landedFlowRuns(verify, 'opportunity_won_alert', deal.id)).length).toBeGreaterThan(0);
  });
});

describe('the large-deal won alert judges the net amount (hotcrm#2945, Q2)', () => {
  it('120,000 at 25% off wins at 90,000, under the line: no alert', async () => {
    const { deal, quote } = await presentedDeal([[1, 120_000]], { discount: 25 });
    const won = await accept(quote.id, deal.id);
    expect(Number(won.amount)).toBe(90_000);
    await settle();
    expect(await flowRuns(verify, 'opportunity_won_alert', deal.id)).toEqual([]);
  });

  it('200,000 at 25% off wins at 150,000, over the line: the alert runs', async () => {
    const { deal, quote } = await presentedDeal([[1, 200_000]], { discount: 25 });
    const won = await accept(quote.id, deal.id);
    expect(Number(won.amount)).toBe(150_000);
    expect((await landedFlowRuns(verify, 'opportunity_won_alert', deal.id)).length).toBeGreaterThan(0);
  });
});

describe('deals won before the release take their accepted quote’s net, once (won_net_amount_backfill)', () => {
  const contactOf = async (account: Rec): Promise<Rec> => (await verify.seed('crm_contact', [{
    first_name: 'Bea', last_name: `Before ${k}`, email: `bea${k}@won-net-amount.test`, crm_account: account.id, owner_id: rep.id,
  }]))[0]!;

  /** A deal already Closed Won at its pre-discount amount, with an Accepted quote, as stored before #2945. */
  const wonBefore = async (pre: number, discount: number, accepted = 1, winReason = 'quote_accepted'): Promise<Rec> => {
    const [account] = await verify.seed('crm_account', [{ name: `Won Before Co ${++k}`, owner_id: rep.id }]);
    const contact = await contactOf(account!);
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Won Before Deal ${k}`, amount: pre, stage: 'closed_won', win_reason: winReason, close_date: '2026-11-30',
      crm_account: account!.id, owner_id: rep.id,
    }]);
    for (let i = 0; i < accepted; i++) {
      await verify.seed('crm_quote', [{
        name: `Won Before Quote ${k}.${i}`, crm_account: account!.id, crm_contact: contact.id, crm_opportunity: deal!.id, owner_id: rep.id,
        status: 'accepted', quote_date: '2026-11-01', expiration_date: '2026-12-31', signed_copy: await committedFile(verify, rep.id),
        subtotal: pre, discount, discount_amount: Math.round(pre * discount) / 100, tax: 1_000, shipping_handling: 0,
        total_price: pre - Math.round(pre * discount) / 100 + 1_000,
      }]);
    }
    return deal!;
  };

  it('ends refused, never silently, when it reads as many deals as one run reads', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === 'won_net_amount_backfill')!;
    const read = flow.nodes.find((n: Rec) => n.id === 'find_won_deals');
    const edge = flow.edges.find((e: Rec) => e.target === 'end_truncated');
    expect(read.config.limit).toBe(WON_NET_SWEEP_LIMIT);
    expect(flow.nodes.find((n: Rec) => n.id === 'end_truncated').config.outcome).toBe('refused');
    expect(conditionHolds(verify, edge.condition, { wonDeals: new Array(WON_NET_SWEEP_LIMIT).fill({}) })).toBe(true);
    expect(conditionHolds(verify, edge.condition, { wonDeals: new Array(WON_NET_SWEEP_LIMIT - 1).fill({}) })).toBe(false);
  });

  it('ships switched off', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === 'won_net_amount_backfill');
    expect(flow?.defaultActive).toBe(false);
    expect(flow?.runAs).toBe('system');
  });

  it('a deal its acceptance won takes the net; a hand-closed deal, one with two accepted quotes and an open deal are left alone; a re-run writes nothing', async () => {
    const won = await wonBefore(1_250_000, 25);
    const twice = await wonBefore(400_000, 10, 2);
    // Closed by hand, with a rep's own win reason: not an acceptance's close.
    const byHand = await wonBefore(300_000, 20, 1, 'better_price');
    const [account] = await verify.seed('crm_account', [{ name: `Open Co ${++k}`, owner_id: rep.id }]);
    const [open] = await verify.seed('crm_opportunity', [{
      name: `Open Deal ${k}`, amount: 50_000, stage: 'proposal', close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id,
    }]);
    const contact = await contactOf(account!);
    await verify.seed('crm_quote', [{
      name: `Open Deal Quote ${k}`, crm_account: account!.id, crm_contact: contact.id, crm_opportunity: open!.id, owner_id: rep.id,
      status: 'accepted', quote_date: '2026-11-01', expiration_date: '2026-12-31', signed_copy: await committedFile(verify, rep.id),
      subtotal: 50_000, discount: 20, discount_amount: 10_000, tax: 0, shipping_handling: 0, total_price: 40_000,
    }]);

    await switchFlow(verify, 'won_net_amount_backfill', true);
    try {
      await runScheduledFlow(verify, 'won_net_amount_backfill');
      expect(Number((await stored('crm_opportunity', won.id)).amount)).toBe(937_500);
      expect(Number((await stored('crm_opportunity', twice.id)).amount)).toBe(400_000);
      expect(Number((await stored('crm_opportunity', open!.id)).amount)).toBe(50_000);
      expect(Number((await stored('crm_opportunity', byHand.id)).amount)).toBe(300_000);
      // Converged: the second run reads the same deals and writes none of them.
      const recorder = recordEngineWrites(verify);
      try {
        const rerun = await runScheduledFlow(verify, 'won_net_amount_backfill');
        expect(recorder.of('crm_opportunity', 'update')).toEqual([]);
        expect((rerun.summary as Rec)?.nodes?.find((n: Rec) => n.nodeId === 'set_won_net_amount')?.runs ?? 0).toBe(0);
      } finally {
        recorder.restore();
      }
      expect(Number((await stored('crm_opportunity', won.id)).amount)).toBe(937_500);
    } finally {
      await switchFlow(verify, 'won_net_amount_backfill', false);
    }
  });
});
