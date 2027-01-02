// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { backfillStoredExpressions, backfillSummaryNulls } from '@objectstack/objectql';
import { committedFile, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { listColumns } from './helpers/list-columns';

/**
 * A line's amount is stored, and the quote and the opportunity total it with a
 * platform roll-up (hotcrm#2952; objectstack#39800, ruled 7449202435).
 *
 * The card's Done-when: on a quote with 4 × 50,000 and 14 × 75,000 the line
 * table's 合计 reads 1,250,000 under the line-total column, and the
 * opportunity's table the same. The platform totals a line column only when
 * the parent declares a `sum` roll-up over it, so the last block reads that
 * declaration off the served metadata; the figure it shows is the roll-up's,
 * which the first blocks read off stored rows.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
let rep: Person;
let k = 0;

const silent = { info: () => {}, warn: () => {} };

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@line-amount-rollup.test', {
    name: 'Line Amount Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 180_000);

const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const ql = (): Rec => verify.kernel.getService<Rec>('objectql');
const insertAs = async (object: string, row: Rec): Promise<Rec> =>
  (await verify.hooks.run(object, 'insert', row, { as: rep.token })) as Rec;
const updateAs = (object: string, row: Rec) => verify.hooks.run(object, 'update', row, { as: rep.token });

const fixture = async () => {
  const [account] = await verify.seed('crm_account', [{ name: `Line Amount Co ${++k}`, owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Lin', last_name: `Buyer ${k}`, email: `lin${k}@line-amount-rollup.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [a, b] = await verify.seed('crm_product', [
    { name: `Line Amount A ${k}`, product_code: `LA-A-${k}`, is_active: true, list_price: 50_000 },
    { name: `Line Amount B ${k}`, product_code: `LA-B-${k}`, is_active: true, list_price: 75_000 },
  ]);
  return { account: account!, contact: contact!, a: a!, b: b! };
};

const draftQuote = async () => {
  const f = await fixture();
  const [quote] = await verify.seed('crm_quote', [{
    name: `Line Amount Quote ${k}`, crm_account: f.account.id, crm_contact: f.contact.id, owner_id: rep.id,
    status: 'draft', quote_date: '2030-01-01', expiration_date: '2030-12-31', discount: 0, tax: 0, shipping_handling: 0,
  }]);
  return { ...f, quote: quote! };
};

/**
 * Lines put on a deal by the system, as `quote_generation`'s copy and the seed
 * put them: a rep's line write that takes the deal across the large-deal line
 * opens its approval, which locks the deal (#2493), and that is not this file's.
 */
const dealLines = async (deal: Rec, rows: Rec[]): Promise<Rec[]> =>
  verify.seed('crm_opportunity_line_item', rows.map((r) => ({ crm_opportunity: deal.id, ...r })));

const openDeal = async () => {
  const f = await fixture();
  const [deal] = await verify.seed('crm_opportunity', [{
    name: `Line Amount Deal ${k}`, amount: 1_000, stage: 'prospecting', close_date: '2030-06-30', crm_account: f.account.id, owner_id: rep.id,
  }]);
  return { ...f, deal: deal! };
};

describe('a quote line stores its amount, and the quote totals it (hotcrm#2952)', () => {
  it('4 × 50,000 and 14 × 75,000: lines 200,000 and 1,050,000, Line Items Total 1,250,000', async () => {
    const { quote, a, b } = await draftQuote();
    const l1 = await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 4, unit_price: 50_000 });
    const l2 = await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: b.id, quantity: 14, unit_price: 75_000 });
    expect(Number((await stored('crm_quote_line_item', String(l1.id))).total_price)).toBe(200_000);
    expect(Number((await stored('crm_quote_line_item', String(l2.id))).total_price)).toBe(1_050_000);
    const q = await stored('crm_quote', quote.id);
    expect(Number(q.line_items_total)).toBe(1_250_000);
    // The hook-kept Subtotal agrees with the roll-up on a quote with lines.
    expect(Number(q.subtotal)).toBe(1_250_000);
  });

  it('a discount edit recomputes the stored amount, the roll-up and the Subtotal together', async () => {
    const { quote, a, b } = await draftQuote();
    await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 4, unit_price: 50_000 });
    const l2 = await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: b.id, quantity: 14, unit_price: 75_000 });
    await updateAs('crm_quote_line_item', { id: l2.id, discount: 10 });
    const line = await stored('crm_quote_line_item', String(l2.id));
    expect(Number(line.total_price)).toBe(945_000);
    expect(Number(line.total_price)).toBe(line.quantity * line.unit_price * (1 - line.discount / 100));
    const q = await stored('crm_quote', quote.id);
    expect(Number(q.line_items_total)).toBe(1_145_000);
    expect(Number(q.subtotal)).toBe(1_145_000);
  });

  it('a total sent by the caller does not stand: the engine computes it', async () => {
    const { quote, a } = await draftQuote();
    const line = await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 2, unit_price: 50_000, total_price: 1 });
    expect(Number((await stored('crm_quote_line_item', String(line.id))).total_price)).toBe(100_000);
    // …nor on an update: the expression is computed again from the stored line.
    await updateAs('crm_quote_line_item', { id: line.id, total_price: 7, description: 'Edited.' });
    expect(Number((await stored('crm_quote_line_item', String(line.id))).total_price)).toBe(100_000);
  });

  it('each line is stored to the cent, and the 合计 equals the Subtotal: two lines of 1 × 10.01 at 50%', async () => {
    // 5.005 each: to the cent, 5.01 each and 10.02 together. Summed before
    // rounding, the two would be 10.01, a cent away from the table's 合计.
    const { quote, a } = await draftQuote();
    const lines = [
      await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 1, unit_price: 10.01, discount: 50 }),
      await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 1, unit_price: 10.01, discount: 50 }),
    ];
    for (const l of lines) expect(Number((await stored('crm_quote_line_item', String(l.id))).total_price)).toBe(5.01);
    const q = await stored('crm_quote', quote.id);
    expect(Number(q.line_items_total)).toBe(10.02);
    expect(Number(q.subtotal)).toBe(10.02);
  });

  it('a person cannot write Line Items Total: the key is dropped from the write, and the roll-up keeps the lines\' sum', async () => {
    const { quote, a } = await draftQuote();
    await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 2, unit_price: 50_000 });
    // The write lands; the roll-up key in it is dropped.
    await updateAs('crm_quote', { id: quote.id, line_items_total: 1, description: 'Edited.' });
    const q = await stored('crm_quote', quote.id);
    expect(q.description).toBe('Edited.');
    expect(Number(q.line_items_total)).toBe(100_000);
  });
});

describe('an opportunity line stores its amount, and the deal totals it as Pre-Discount Amount (hotcrm#2952)', () => {
  it('4 × 50,000 and 14 × 75,000: Pre-Discount Amount 1,250,000, beside Amount', async () => {
    const { deal, a, b } = await openDeal();
    const [, l2] = await dealLines(deal, [{ crm_product: a.id, quantity: 4, unit_price: 50_000 }, { crm_product: b.id, quantity: 14, unit_price: 75_000 }]);
    expect(Number((await stored('crm_opportunity_line_item', String(l2.id))).total_price)).toBe(1_050_000);
    const d = await stored('crm_opportunity', deal.id);
    expect(Number(d.pre_discount_amount)).toBe(1_250_000);
    expect(Number(d.amount)).toBe(1_250_000);
  });

  it('a person cannot write Pre-Discount Amount: the key is dropped from the write, as on the quote, and the roll-up keeps the lines\' sum (hotcrm#2960)', async () => {
    const { deal, a } = await openDeal();
    await insertAs('crm_opportunity_line_item', { crm_opportunity: deal.id, crm_product: a.id, quantity: 1, unit_price: 50_000 });
    // A form that sends the read-only figure back unchanged saves.
    await updateAs('crm_opportunity', { id: deal.id, pre_discount_amount: 50_000, description: 'Sent back.' });
    expect((await stored('crm_opportunity', deal.id)).description).toBe('Sent back.');
    // A changed figure saves the rest of the write; the roll-up key in it is dropped.
    await updateAs('crm_opportunity', { id: deal.id, pre_discount_amount: 1, description: 'Edited.' });
    const d = await stored('crm_opportunity', deal.id);
    expect(d.description).toBe('Edited.');
    expect(Number(d.pre_discount_amount)).toBe(50_000);
    expect(Number(d.amount)).toBe(50_000);
  });

  it('a person who creates a deal carrying Pre-Discount Amount: the key is dropped from the insert, and the roll-up wins', async () => {
    const f = await fixture();
    const deal = await insertAs('crm_opportunity', {
      name: `Line Amount Created Deal ${k}`, amount: 1_000, stage: 'prospecting', close_date: '2030-06-30',
      crm_account: f.account.id, owner_id: rep.id, pre_discount_amount: 999_999, description: 'Created.',
    });
    const created = await stored('crm_opportunity', String(deal.id));
    // The rest of the insert saves; the roll-up key in it does not.
    expect(created.description).toBe('Created.');
    expect(Number(created.pre_discount_amount ?? 0)).not.toBe(999_999);
    await dealLines(created, [{ crm_product: f.a.id, quantity: 1, unit_price: 50_000 }]);
    expect(Number((await stored('crm_opportunity', String(deal.id))).pre_discount_amount)).toBe(50_000);
  });

  it('a discount edit recomputes the stored amount and the roll-up', async () => {
    const { deal, a } = await openDeal();
    const l1 = await insertAs('crm_opportunity_line_item', { crm_opportunity: deal.id, crm_product: a.id, quantity: 1, unit_price: 50_000 });
    await updateAs('crm_opportunity_line_item', { id: l1.id, discount: 25 });
    expect(Number((await stored('crm_opportunity_line_item', String(l1.id))).total_price)).toBe(37_500);
    expect(Number((await stored('crm_opportunity', deal.id)).pre_discount_amount)).toBe(37_500);
  });
});

describe('an order line stores its amount (hotcrm#2952)', () => {
  it('quantity × sales price less the line discount', async () => {
    const f = await fixture();
    const [order] = await verify.seed('crm_sales_order', [{ name: `Line Amount Order ${k}`, crm_account: f.account.id, status: 'draft', owner_id: rep.id }]);
    const [line] = await verify.seed('crm_sales_order_line', [{
      crm_sales_order: order!.id, product_title: 'Typed line', quantity: 3, unit_price: 1_000, discount: 10,
    }]);
    expect(Number((await stored('crm_sales_order_line', String(line!.id))).total_price)).toBe(2_700);
  });
});

/**
 * How the platform's roll-up behaves on a closed record, measured on
 * 19.0.0-next.5 (the card asked for a measurement, not an assumption).
 *
 * It recomputes on every line write, whatever the parent's stage or status:
 * the platform has no notion of a settled parent. Only a system write can
 * still change such a line (a person's is refused by
 * `opportunity_line_item_freeze` and `quote_line_item_freeze` /
 * `quote_line_item_freeze_update`), so these
 * cases write as the system, as a seed or an import does.
 *
 * - A won deal: Pre-Discount Amount follows the lines; Amount does not move.
 *   `opportunity_amount_rollup` skips a closed deal, and nothing else derives
 *   Amount from the lines.
 * - An accepted quote: Line Items Total follows the lines; Subtotal and Total
 *   Price stay what was accepted. That is why the roll-up does not replace
 *   `quote_total_rollup`, which leaves a settled quote's figures alone.
 */
describe('on a closed record, the roll-up still follows the lines; the hook-kept figures do not (measured)', () => {
  it('a won deal: Pre-Discount Amount moves, Amount stays', async () => {
    const { deal, a } = await openDeal();
    const [l1] = await dealLines(deal, [{ crm_product: a.id, quantity: 4, unit_price: 50_000 }]);
    await systemUpdate(verify, 'crm_opportunity', { id: deal.id, stage: 'closed_won', win_reason: 'better_price', amount: 150_000 });
    expect(Number((await stored('crm_opportunity', deal.id)).pre_discount_amount)).toBe(200_000);
    await systemUpdate(verify, 'crm_opportunity_line_item', { id: l1!.id, quantity: 5 });
    const after = await stored('crm_opportunity', deal.id);
    expect(after.stage).toBe('closed_won');
    expect(Number(after.pre_discount_amount)).toBe(250_000);
    expect(Number(after.amount)).toBe(150_000);
  });

  it('an accepted quote: Line Items Total moves, Subtotal and Total Price stay', async () => {
    const { quote, a } = await draftQuote();
    const l1 = await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 4, unit_price: 50_000 });
    await systemUpdate(verify, 'crm_quote', { id: quote.id, status: 'accepted', signed_copy: await committedFile(verify, rep.id) });
    await systemUpdate(verify, 'crm_quote_line_item', { id: l1.id, quantity: 5 });
    const after = await stored('crm_quote', quote.id);
    expect(after.status).toBe('accepted');
    expect(Number(after.line_items_total)).toBe(250_000);
    expect(Number(after.subtotal)).toBe(200_000);
    expect(Number(after.total_price)).toBe(200_000);
  });
});

/**
 * The upgrade path (`docs/MAINTENANCE.md` §3.7): a database written before
 * #2952 holds no `total_price` on any line (a formula stored nothing) and no
 * roll-up on any parent. The platform's two commands fill them:
 * `os migrate stored-expressions`, then `os migrate summary-nulls`. Each is the
 * shell of the objectql function called here, against this app's engine.
 */
describe('the upgrade fills the lines and then the roll-ups (hotcrm#2952)', () => {
  it('every line gets its amount, and the quote and the deal their totals', async () => {
    const { quote, deal, a, b } = await (async () => {
      const q = await draftQuote();
      const [d] = await verify.seed('crm_opportunity', [{
        name: `Line Amount Old Deal ${k}`, amount: 1_250_000, stage: 'prospecting', close_date: '2030-06-30', crm_account: q.account.id, owner_id: rep.id,
      }]);
      return { ...q, deal: d! };
    })();
    const qLines = [
      await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: a.id, quantity: 4, unit_price: 50_000 }),
      await insertAs('crm_quote_line_item', { crm_quote: quote.id, crm_product: b.id, quantity: 14, unit_price: 75_000 }),
    ];
    const dLines = await dealLines(deal, [{ crm_product: a.id, quantity: 4, unit_price: 50_000 }, { crm_product: b.id, quantity: 14, unit_price: 75_000, discount: 10 }]);
    const [order] = await verify.seed('crm_sales_order', [{ name: `Line Amount Old Order ${k}`, crm_account: quote.crm_account, status: 'draft', owner_id: rep.id }]);
    const [oLine] = await verify.seed('crm_sales_order_line', [{ crm_sales_order: order!.id, product_title: 'Typed line', quantity: 3, unit_price: 1_000 }]);

    // As before the upgrade: no stored amount on a line, no roll-up on a parent.
    const amountBefore = Number((await stored('crm_opportunity', deal.id)).amount);
    const engine = ql();
    const raw = (object: string, id: string, patch: Rec) => (engine.getDriverForObject(object) as Rec).update(object, id, patch);
    for (const l of qLines) await raw('crm_quote_line_item', String(l.id), { total_price: null });
    for (const l of dLines) await raw('crm_opportunity_line_item', String(l.id), { total_price: null });
    await raw('crm_sales_order_line', String(oLine!.id), { total_price: null });
    await raw('crm_quote', quote.id, { line_items_total: null });
    await raw('crm_opportunity', deal.id, { pre_discount_amount: null });
    expect((await stored('crm_quote_line_item', String(qLines[0]!.id))).total_price ?? null).toBeNull();
    expect((await stored('crm_opportunity', deal.id)).pre_discount_amount ?? null).toBeNull();

    const lines = await backfillStoredExpressions(engine as never, silent, {
      objects: ['crm_quote_line_item', 'crm_opportunity_line_item', 'crm_sales_order_line'], apply: true,
    });
    expect(lines.failures).toEqual([]);
    const totals = await backfillSummaryNulls(engine as never, silent, { objects: ['crm_quote', 'crm_opportunity'], apply: true });
    expect(totals.failures).toEqual([]);

    expect(Number((await stored('crm_quote_line_item', String(qLines[0]!.id))).total_price)).toBe(200_000);
    expect(Number((await stored('crm_quote_line_item', String(qLines[1]!.id))).total_price)).toBe(1_050_000);
    expect(Number((await stored('crm_opportunity_line_item', String(dLines[1]!.id))).total_price)).toBe(945_000);
    expect(Number((await stored('crm_sales_order_line', String(oLine!.id))).total_price)).toBe(3_000);
    expect(Number((await stored('crm_quote', quote.id)).line_items_total)).toBe(1_250_000);
    const d = await stored('crm_opportunity', deal.id);
    expect(Number(d.pre_discount_amount)).toBe(1_145_000);
    // The deal's own Amount is not a roll-up, and the upgrade leaves it.
    expect(Number(d.amount)).toBe(amountBefore);
  });
});

/**
 * Which column the line table totals. The platform totals a line column when
 * the parent declares a `sum` roll-up over it through the same relationship
 * (objectstack#39800's rule); read off the served metadata.
 */
describe('the line tables total Total, and only Total (hotcrm#2952)', () => {
  const sumsOver = (parent: string, child: string, via: string): string[] =>
    Object.values((verify.metadata.object(parent) as Rec).fields as Rec)
      .filter((f: Rec) => f.type === 'summary' && f.summaryOperations?.function === 'sum'
        && f.summaryOperations.object === child && f.summaryOperations.relationshipField === via)
      .map((f: Rec) => String(f.summaryOperations.field));

  it.each([
    ['crm_quote', 'crm_quote_line_item', 'crm_quote'],
    ['crm_opportunity', 'crm_opportunity_line_item', 'crm_opportunity'],
  ])('%s sums %s.total_price, a stored column of its line table', (parent, child, via) => {
    expect(sumsOver(parent, child, via)).toEqual(['total_price']);
    const line = verify.metadata.object(child) as Rec;
    expect(line.fields.total_price.type).toBe('currency');
    expect(line.fields.total_price.expression, 'stored and computed, not a formula').toBeTruthy();
    expect(listColumns(parent, child, via)).toContain('total_price');
  });

  it('a deal is never rolled up into Amount: its roll-up is Pre-Discount Amount', () => {
    const amount = (verify.metadata.object('crm_opportunity') as Rec).fields.amount;
    expect(amount.type).toBe('currency');
    expect(amount.summaryOperations).toBeUndefined();
  });

  it('one expression: no line object keeps a second field computing the line amount', () => {
    for (const object of ['crm_quote_line_item', 'crm_opportunity_line_item', 'crm_sales_order_line']) {
      const fields = (verify.metadata.object(object) as Rec).fields as Rec;
      const computing = Object.entries(fields).filter(([, f]: [string, Rec]) => /record\.unit_price/.test(String(f.expression?.source ?? f.expression ?? '')));
      expect(computing.map(([name]) => name), object).toEqual(['total_price']);
    }
  });
});
