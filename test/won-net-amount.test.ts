// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  committedFile, flowRuns, hotcrmStack, landedFlowRuns, runScheduledFlow, signUpPerson, switchFlow, systemUpdate, type Person,
} from './helpers/verify-stack';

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

describe('the approval stays on the pre-discount amount (hotcrm#2945, Q2)', () => {
  it('a deal judged under the line whose quote nets over it is still won, at the amount it was judged on', async () => {
    // The deal reads 25,000 (typed, no lines) and needed no approval; its quote
    // was priced at 120,000. The close-won gate reads the write's amount, so
    // 120,000 there would be refused as an unapproved large deal.
    const [account] = await verify.seed('crm_account', [{ name: `Under Line Co ${++k}`, owner_id: rep.id }]);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Una', last_name: `Buyer ${k}`, email: `una${k}@won-net-amount.test`, crm_account: account!.id, owner_id: rep.id,
    }]);
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Under Line Deal ${k}`, amount: 25_000, stage: 'negotiation', close_date: '2030-06-30', crm_account: account!.id, owner_id: rep.id,
    }]);
    const [product] = await verify.seed('crm_product', [{ name: `Under Line Product ${k}`, product_code: `UL-${k}`, is_active: true, list_price: 120_000 }]);
    const [q] = await verify.seed('crm_quote', [{
      name: `Under Line Quote ${k}`, crm_account: account!.id, crm_contact: contact!.id, crm_opportunity: deal!.id, owner_id: rep.id,
      status: 'draft', quote_date: '2030-01-01', expiration_date: '2030-12-31', discount: 0, tax: 0, shipping_handling: 0,
    }]);
    await verify.seed('crm_quote_line_item', [{ crm_quote: q!.id, crm_product: product!.id, quantity: 1, unit_price: 120_000 }]);
    await systemUpdate(verify, 'crm_quote', { id: q!.id, status: 'presented', signed_copy: await committedFile(verify, rep.id) });
    const won = await accept(q!.id, deal!.id);
    expect(Number(won.amount)).toBe(25_000);
    expect(won.approval_status ?? 'not_required').not.toBe('approved');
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
  const wonBefore = async (pre: number, discount: number, accepted = 1): Promise<Rec> => {
    const [account] = await verify.seed('crm_account', [{ name: `Won Before Co ${++k}`, owner_id: rep.id }]);
    const contact = await contactOf(account!);
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Won Before Deal ${k}`, amount: pre, stage: 'closed_won', win_reason: 'better_price', close_date: '2026-11-30',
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

  it('ships switched off', () => {
    const flow = verify.metadata.items<Rec>('flow').find((f) => f.name === 'won_net_amount_backfill');
    expect(flow?.defaultActive).toBe(false);
    expect(flow?.runAs).toBe('system');
  });

  it('a won deal takes the net; a deal with two accepted quotes and an open deal are left alone; a re-run changes nothing', async () => {
    const won = await wonBefore(1_250_000, 25);
    const twice = await wonBefore(400_000, 10, 2);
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
      await runScheduledFlow(verify, 'won_net_amount_backfill');
      expect(Number((await stored('crm_opportunity', won.id)).amount)).toBe(937_500);
    } finally {
      await switchFlow(verify, 'won_net_amount_backfill', false);
    }
  });
});
