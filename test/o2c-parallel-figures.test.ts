// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { approveAccount, hotcrmStack, flowRuns, activateContract, systemInsert, systemUpdate, insertOrderAs } from './helpers/verify-stack';
import { INVOICE_KIND, voidOn } from './helpers/invoice-kind';

/**
 * Invoices and payments run in parallel (the 2026-11-26 ruling, hotcrm#2806),
 * on the shipped app booted by `@objectstack/verify`:
 *
 * - **Unpaid and Uninvoiced** replace the Receivable Balance. On the order and
 *   the contract each is the row's amount less Received, and less Invoiced,
 *   below 0 when more was received or invoiced than the amount (hotcrm#3053,
 *   with Over-received and Over-invoiced beside them saying by how much); the
 *   account sums each deal's own figure — its confirmed or completed orders,
 *   and its signed contracts that no order names — so a deal paid above its
 *   amount offsets what another deal owes. The figures
 *   are stored computed fields, and the summary recompute that moves Received
 *   or Invoiced writes the row, which recomputes them, and that write in turn
 *   moves the account's halves: the two platform facts the card asked to
 *   confirm first (a formula can take `max`; the account totals a field of the
 *   order, here a stored one, since a `formula` stores nothing to total).
 * - **Overdue** is measured on the payment plan: the step's Open is stored,
 *   so the Overdue Payment Plans view can filter on it.
 * - **A confirmed order with no plan gets one step**: the order's total, due
 *   today plus its payment terms; an order with a step gets none. When the
 *   total changes, a lone step with nothing received follows it; otherwise
 *   the order shows Payment Plan Differs.
 */

type Rec = Record<string, any>;
const num = (v: unknown): number => Number(v ?? 0);
const day = (offset: number): string => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

let verify: VerifyStack;
let admin: string;
let k = 0;

// An order is confirmed through its approval when it needs one (hotcrm#3090,
// and by its contract's rules under a contract, hotcrm#3091), which is not
// this suite's subject: a confirmed order is created by the person and
// confirmed as its approval would leave it, a write of the system's.
const insert = (object: string, doc: Rec): Promise<Rec> => object === 'crm_sales_order'
  ? insertOrderAs(verify, doc, admin)
  : verify.hooks.run(object, 'insert', doc, { as: admin });
const update = async (object: string, doc: Rec): Promise<Rec> => {
  if (object === 'crm_sales_order' && doc.status === 'confirmed') {
    return systemUpdate(verify, 'crm_sales_order', doc);
  }
  return verify.hooks.run(object, 'update', doc, { as: admin });
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const settle = async (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
/** The record as the API serves it, formulas computed (Over-received and Over-invoiced are formulas). */
const served = async (object: string, id: string): Promise<Rec> => {
  const res = await verify.apiAs(admin, 'GET', `/data/${object}/${id}`);
  expect(res.status).toBe(200);
  return ((await res.json()) as Rec).record;
};
/** Over-received and Over-invoiced as served: a number, or null when there is none. */
const over = (r: Rec): Array<number | null> =>
  [r.over_received_amount, r.over_invoiced_amount].map((v) => (v === null || v === undefined ? null : Number(v)));

/** An order with the given subtotal (no discount, tax or shipping: the total is the subtotal). */
const order = (account: Rec, subtotal: number, extra: Rec = {}): Promise<Rec> =>
  insert('crm_sales_order', {
    name: `Parallel order ${++k}`, crm_account: account.id, status: 'confirmed', order_date: day(0),
    subtotal, payment_terms: 'net_30', ...extra,
  });

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
}, 180_000);

describe('Unpaid and Uninvoiced', () => {
  let account: Rec;
  let first: Rec;
  let second: Rec;
  let draft: Rec;

  beforeAll(async () => {
    account = await insert('crm_account', { name: 'Parallel Figures Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    first = await order(account, 1000);
    second = await order(account, 500);
    draft = await order(account, 700, { status: 'draft' });
    await insert('crm_payment', { crm_sales_order: first.id, payment_date: day(0), amount: 300 });
    // Paid above its amount: the order reads -300 unpaid (hotcrm#3053), and
    // on the account the excess offsets what the first order still owes.
    await insert('crm_payment', { crm_sales_order: second.id, payment_date: day(0), amount: 800 });
    await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-PAR-${++k}`, crm_sales_order: first.id, issue_date: day(0), amount: 400 });
    await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-PAR-${++k}`, crm_sales_order: first.id, issue_date: day(0), amount: 9999, status: 'cancelled', ...voidOn(day(0)) });
  });

  it('the order reads its amount less Received, and less Invoiced (issued only), below 0 when paid above it', async () => {
    const a = await row('crm_sales_order', first.id);
    expect(num(a.total_price), 'fixture: the total is the subtotal').toBe(1000);
    expect([num(a.received_amount), num(a.unpaid_amount)]).toEqual([300, 700]);
    expect([num(a.invoiced_amount), num(a.uninvoiced_amount)]).toEqual([400, 600]);
    expect(over(await served('crm_sales_order', first.id)), 'nothing over: neither hint').toEqual([null, null]);
    const b = await row('crm_sales_order', second.id);
    expect([num(b.received_amount), num(b.unpaid_amount)], 'paid above its amount: -300, no floor at 0 (hotcrm#3053)').toEqual([800, -300]);
    expect(num(b.uninvoiced_amount)).toBe(500);
    expect(over(await served('crm_sales_order', second.id)), 'Over-received says by how much').toEqual([300, null]);
  });

  it('the account sums each confirmed or completed order\'s own figure, not invoiced minus received', async () => {
    const a = await row('crm_account', account.id);
    // 700 − 300 (the overpaid order offsets the other, hotcrm#3053); the draft is not owed yet.
    expect(num(a.unpaid_amount)).toBe(400);
    expect(num(a.uninvoiced_amount)).toBe(600 + 500);
    expect(num(a.received_amount), 'Received is every payment, as before').toBe(1100);
    expect(num((await row('crm_sales_order', draft.id)).unpaid_amount), 'the draft shows its own figure').toBe(700);
  });

  it('a payment moves the order and the account at once', async () => {
    await insert('crm_payment', { crm_sales_order: first.id, payment_date: day(0), amount: 200 });
    expect(num((await row('crm_sales_order', first.id)).unpaid_amount)).toBe(500);
    expect(num((await row('crm_account', account.id)).unpaid_amount)).toBe(200);
  });

  it('the order\'s amount moving moves Unpaid, on the order and the account', async () => {
    // A confirmed order's amount changes only back in Draft (hotcrm#2826):
    // send it back, change it, confirm it again.
    await update('crm_sales_order', { id: first.id, status: 'draft' });
    await update('crm_sales_order', { id: first.id, subtotal: 1500 });
    await update('crm_sales_order', { id: first.id, status: 'confirmed' });
    const a = await row('crm_sales_order', first.id);
    expect(num(a.total_price)).toBe(1500);
    expect(num(a.unpaid_amount)).toBe(1000);
    expect(num((await row('crm_account', account.id)).unpaid_amount)).toBe(700);
  });

  it('cancelling an order takes it out of the account', async () => {
    await update('crm_sales_order', { id: second.id, status: 'cancelled', cancel_reason: 'Cancelled in test.' });
    expect(num((await row('crm_account', account.id)).uninvoiced_amount)).toBe(1100);
    // A cancelled order reads 0 in both whatever it received (hotcrm#2829,
    // kept by hotcrm#3053): 800 received on it is not shown as owed back,
    // and the -300 it offset the account by is gone with it.
    const b = await row('crm_sales_order', second.id);
    expect([num(b.received_amount), num(b.unpaid_amount), num(b.uninvoiced_amount)]).toEqual([800, 0, 0]);
    expect(over(await served('crm_sales_order', second.id))).toEqual([null, null]);
    expect(num((await row('crm_account', account.id)).unpaid_amount)).toBe(1000);
  });

  it('an account invoiced and paid above all it is owed reads below 0, and says by how much (hotcrm#3053)', async () => {
    const over_ = await insert('crm_account', { name: 'Over Figures Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, over_.id);
    const only = await order(over_, 1000);
    await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-PAR-${++k}`, crm_sales_order: only.id, issue_date: day(0), amount: 1250 });
    await insert('crm_payment', { crm_sales_order: only.id, payment_date: day(0), amount: 1100 });
    const o = await row('crm_sales_order', only.id);
    expect([num(o.uninvoiced_amount), num(o.unpaid_amount)]).toEqual([-250, -100]);
    expect(over(await served('crm_sales_order', only.id))).toEqual([100, 250]);
    const a = await row('crm_account', over_.id);
    expect([num(a.uninvoiced_amount), num(a.unpaid_amount)]).toEqual([-250, -100]);
    expect(over(await served('crm_account', over_.id))).toEqual([100, 250]);
  });

  describe('a signed contract that no order names (the seeded Initech agreement)', () => {
    // Initech's EXPIRED service agreement (60,000) predates orders: four steps
    // of 15,000, all invoiced, 39,000 received (`src/o2c/data/o2c.seed.ts`).
    // Initech's one order is a draft and names no contract.
    let contract: Rec;
    let initech: Rec;

    beforeAll(async () => {
      [contract] = await verify.rows('crm_contract', { description: 'Initial service agreement, pending renewal discussion.' });
      expect(contract, 'fixture: the seeded Initech agreement').toBeTruthy();
      initech = await row('crm_account', contract!.crm_account);
    });

    it('counts on the account through the contract', async () => {
      const c = await row('crm_contract', contract.id);
      expect(c.status).toBe('expired');
      // No order: the base is the Contract Value, 60,000 (39,000 received, 60,000 invoiced).
      expect(num(c.contract_value)).toBe(60000);
      expect([num(c.unpaid_amount), num(c.uninvoiced_amount), num(c.order_count)]).toEqual([21000, 0, 0]);
      const a = await row('crm_account', initech.id);
      expect([num(a.unpaid_amount), num(a.uninvoiced_amount)], 'the draft order is not counted').toEqual([21000, 0]);
    });

    it('once an order names it, the deal counts through the order and never twice', async () => {
      // The agreement is Expired, so a person may not link an order to it
      // (hotcrm#2917): the link is a system write, as an import or an order
      // linked before that rule.
      const placed = await systemInsert(verify, 'crm_sales_order', {
        name: `Parallel order ${++k}`, crm_account: initech.id, status: 'draft', order_date: day(0),
        subtotal: 2000, payment_terms: 'net_30', crm_contract: contract.id,
      });
      // A Draft is not yet ordered (hotcrm#2806): the contract keeps its
      // Contract Value and still counts on the account itself.
      let c = await row('crm_contract', contract.id);
      expect([num(c.order_count), num(c.order_amount), num(c.unpaid_amount)]).toEqual([0, 0, 21000]);
      expect(num((await row('crm_account', initech.id)).unpaid_amount)).toBe(21000);
      await update('crm_sales_order', { id: placed.id, status: 'confirmed' });
      c = await row('crm_contract', contract.id);
      expect(num(c.order_count)).toBe(1);
      // Confirmed, the deal counts through the order, which owes all 2000;
      // the 39,000 and 60,000 recorded on the contract alone name no order,
      // so the account subtracts them through the contract (hotcrm#3138):
      // the same -37,000 and -58,000 as the contract page.
      const a = await row('crm_account', initech.id);
      expect([num(a.unpaid_amount), num(a.uninvoiced_amount)]).toEqual([-37000, -58000]);
      // The contract now has a confirmed order, so its own base is what was
      // ordered (2000), not its 60,000 value: 39,000 received and 60,000
      // invoiced are 37,000 and 58,000 above it (hotcrm#3053), and the hints say so.
      expect([num(c.order_amount), num(c.unpaid_amount), num(c.uninvoiced_amount)]).toEqual([2000, -37000, -58000]);
      expect(over(await served('crm_contract', contract.id))).toEqual([37000, 58000]);
    });
  });
});

/**
 * A contract with orders owes what was ordered under it, not its value (the
 * maintainer's ruling of 2026-11-27 on hotcrm#2806): a framework contract
 * worth 1,000,000 with 600,000 of confirmed orders and 100,000 invoiced on
 * those orders reads Uninvoiced 500,000, and so does its account. Invoices
 * and payments entered on an order take the order's contract on save, so the
 * contract's Invoiced and Received count them without naming the contract.
 */
describe('a contract with orders owes what was ordered', () => {
  let account: Rec;
  let contract: Rec;
  let orders: Rec[];
  let invoices: Rec[];

  beforeAll(async () => {
    account = await insert('crm_account', { name: 'Framework Figures Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    const contact = await insert('crm_contact', {
      first_name: 'Fran', last_name: `Framework ${++k}`, email: `fran${k}@o2c-parallel.test`, crm_account: account.id,
    });
    contract = await insert('crm_contract', {
      name: `Framework ${k}`, crm_account: account.id, crm_contact: contact.id, contract_form: 'framework',
      contract_value: 1_000_000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
      // Activated below, which takes a Billing Frequency (hotcrm#2966).
      billing_frequency: 'monthly',
    });
    // Activated: a person links orders only to an Activated framework agreement (hotcrm#2917).
    await activateContract(verify, contract.id, String(account.created_by));
    orders = [
      await order(account, 400_000, { crm_contract: contract.id }),
      await order(account, 200_000, { crm_contract: contract.id }),
    ];
    // Entered on the orders alone: neither names the contract.
    invoices = [
      await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-FW-${++k}`, crm_sales_order: orders[0]!.id, issue_date: day(0), amount: 60_000 }),
      await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-FW-${++k}`, crm_sales_order: orders[1]!.id, issue_date: day(0), amount: 40_000 }),
    ];
  });

  it('an invoice entered on an order takes the order\'s contract, so the contract counts it once', async () => {
    for (const i of invoices) expect((await row('crm_invoice', i.id)).crm_contract).toBe(contract.id);
    const c = await row('crm_contract', contract.id);
    expect([num(c.order_count), num(c.order_amount), num(c.invoiced_amount)]).toEqual([2, 600_000, 100_000]);
  });

  it('the contract reads Uninvoiced 500,000 and Unpaid 600,000, from what was ordered, not its 1,000,000 value', async () => {
    const c = await row('crm_contract', contract.id);
    expect([num(c.uninvoiced_amount), num(c.unpaid_amount)]).toEqual([500_000, 600_000]);
  });

  it('the account reads Uninvoiced 500,000 through the orders', async () => {
    const a = await row('crm_account', account.id);
    expect([num(a.uninvoiced_amount), num(a.unpaid_amount)]).toEqual([500_000, 600_000]);
  });

  it('a payment on an order moves the contract and the account alike', async () => {
    const p = await insert('crm_payment', { crm_sales_order: orders[0]!.id, payment_date: day(0), amount: 50_000 });
    expect((await row('crm_payment', p.id)).crm_contract).toBe(contract.id);
    expect(num((await row('crm_contract', contract.id)).unpaid_amount)).toBe(550_000);
    expect(num((await row('crm_account', account.id)).unpaid_amount)).toBe(550_000);
  });

  it('a third order raises the base: the contract owes the new ordered amount', async () => {
    await order(account, 100_000, { crm_contract: contract.id });
    const c = await row('crm_contract', contract.id);
    expect([num(c.order_amount), num(c.uninvoiced_amount)]).toEqual([700_000, 600_000]);
  });

  it('a contract with no order keeps its Contract Value as the base', async () => {
    const contact = await insert('crm_contact', {
      first_name: 'Nora', last_name: `No Orders ${++k}`, email: `nora${k}@o2c-parallel.test`, crm_account: account.id,
    });
    const bare = await insert('crm_contract', {
      name: `No orders ${k}`, crm_account: account.id, crm_contact: contact.id, contract_form: 'framework',
      contract_value: 1_000_000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
    });
    await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-FW-${++k}`, crm_contract: bare.id, issue_date: day(0), amount: 100_000 });
    const c = await row('crm_contract', bare.id);
    expect([num(c.order_count), num(c.uninvoiced_amount), num(c.unpaid_amount)]).toEqual([0, 900_000, 1_000_000]);
  });

  it('an order given its contract after its invoices passes the contract to them', async () => {
    const late = await order(account, 30_000);
    const inv = await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-FW-${++k}`, crm_sales_order: late.id, issue_date: day(0), amount: 30_000 });
    expect((await row('crm_invoice', inv.id)).crm_contract ?? null).toBeNull();
    await update('crm_sales_order', { id: late.id, crm_contract: contract.id });
    await settle(async () => expect((await row('crm_invoice', inv.id)).crm_contract).toBe(contract.id));
    await settle(async () => {
      const c = await row('crm_contract', contract.id);
      // Ordered 730,000; invoiced 130,000.
      expect([num(c.order_amount), num(c.invoiced_amount), num(c.uninvoiced_amount)]).toEqual([730_000, 130_000, 600_000]);
    });
  });
});

/**
 * A payment or an invoice that names a contract with orders and no order sits
 * on none of the orders (hotcrm#3138): the account subtracts it through the
 * contract, once, as the contract page does. The card's Customer A, scaled:
 * orders of 100 and 80 off contract, 120 and 100 under it; 110 and 30 received
 * on the two off-contract orders and 30 on the contract alone. Unpaid is
 * 400 − 170 = 230, not 260.
 */
describe('a contract with orders: what names the contract alone counts on the account once', () => {
  let account: Rec;
  let contract: Rec;
  let onContract: Rec[];
  let advance: Rec;

  beforeAll(async () => {
    account = await insert('crm_account', { name: 'Contract Only Figures Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    const contact = await insert('crm_contact', {
      first_name: 'Cora', last_name: `Contract ${++k}`, email: `cora${k}@o2c-parallel.test`, crm_account: account.id,
    });
    contract = await insert('crm_contract', {
      name: `Framework contract-only ${k}`, crm_account: account.id, crm_contact: contact.id, contract_form: 'framework',
      contract_value: 1000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
      billing_frequency: 'monthly',
    });
    await activateContract(verify, contract.id, String(account.created_by));
    const a = await order(account, 100);
    onContract = [await order(account, 120, { crm_contract: contract.id }), await order(account, 100, { crm_contract: contract.id })];
    const d = await order(account, 80);
    await insert('crm_payment', { crm_sales_order: a.id, payment_date: day(0), amount: 110 });
    await insert('crm_payment', { crm_sales_order: d.id, payment_date: day(0), amount: 30 });
    advance = await insert('crm_payment', { crm_contract: contract.id, payment_date: day(0), amount: 30 });
  });

  it('a payment naming only the contract lowers the account\'s Unpaid: 230, not 260', async () => {
    const c = await row('crm_contract', contract.id);
    expect([num(c.order_count), num(c.order_amount), num(c.received_amount), num(c.unpaid_amount)]).toEqual([2, 220, 30, 190]);
    const acc = await row('crm_account', account.id);
    expect([num(acc.received_amount), num(acc.unpaid_amount)]).toEqual([170, 230]);
  });

  it('given an order, the payment is subtracted on the order instead, never twice', async () => {
    await update('crm_payment', { id: advance.id, crm_sales_order: onContract[0]!.id });
    await settle(async () => expect(num((await row('crm_sales_order', onContract[0]!.id)).unpaid_amount)).toBe(90));
    expect(num((await row('crm_contract', contract.id)).unpaid_amount)).toBe(190);
    expect(num((await row('crm_account', account.id)).unpaid_amount)).toBe(230);
  });

  it('a payment naming only the account still does not lower Unpaid', async () => {
    await insert('crm_payment', { crm_account: account.id, payment_date: day(0), amount: 50 });
    const acc = await row('crm_account', account.id);
    expect([num(acc.received_amount), num(acc.unpaid_amount)]).toEqual([220, 230]);
  });

  it('an invoice naming only the contract lowers Uninvoiced once issued, and a void or a red reversal restores it', async () => {
    const before = num((await row('crm_account', account.id)).uninvoiced_amount);
    expect(before, 'nothing invoiced yet: every confirmed order').toBe(400);
    const voided = await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-CO-${++k}`, crm_contract: contract.id, issue_date: day(0), amount: 40 });
    const reversed = await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-CO-${++k}`, crm_contract: contract.id, issue_date: day(0), amount: 25 });
    expect(num((await row('crm_contract', contract.id)).uninvoiced_amount)).toBe(155);
    expect(num((await row('crm_account', account.id)).uninvoiced_amount)).toBe(335);
    await update('crm_invoice', { id: voided.id, status: 'cancelled', ...voidOn(day(0)) });
    expect(num((await row('crm_account', account.id)).uninvoiced_amount)).toBe(375);
    // Red Reversed, as the registration writes it (`o2c-invoice-red-reversal.test.ts` walks the flow).
    await systemUpdate(verify, 'crm_invoice', {
      id: reversed.id, status: 'red_reversed', red_invoice_number: `RED-CO-${++k}`, red_initiator: 'buyer',
      red_confirmation_status: 'confirmed', red_confirmation_number: `RCF-CO-${k}`, red_issue_date: day(0),
    });
    await settle(async () => expect(num((await row('crm_account', account.id)).uninvoiced_amount)).toBe(400));
  });
});

/**
 * Only confirmed and completed orders are ordered (hotcrm#2806, the
 * maintainer's ruling of 2026-11-27): a Draft or a Cancelled order counts in
 * no framework contract's Order Amount, Remaining Quota, Unpaid or
 * Uninvoiced; confirming the Draft counts it. An order contract still shows
 * its order's amount whatever its status but Cancelled (#2804).
 */
describe('Draft and Cancelled orders count nowhere on a framework contract', () => {
  let account: Rec;
  let contract: Rec;
  let draft: Rec;

  beforeAll(async () => {
    account = await insert('crm_account', { name: 'Draft Orders Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    const contact = await insert('crm_contact', {
      first_name: 'Dora', last_name: `Draft ${++k}`, email: `dora${k}@o2c-parallel.test`, crm_account: account.id,
    });
    contract = await insert('crm_contract', {
      name: `Framework drafts ${k}`, crm_account: account.id, crm_contact: contact.id, contract_form: 'framework',
      contract_value: 1_000_000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
      // Activated below, which takes a Billing Frequency (hotcrm#2966).
      billing_frequency: 'monthly',
    });
    // Activated: a person links orders only to an Activated framework agreement (hotcrm#2917).
    await activateContract(verify, contract.id, String(account.created_by));
    await order(account, 300_000, { crm_contract: contract.id });
    draft = await order(account, 200_000, { crm_contract: contract.id, status: 'draft' });
    const cancelled = await order(account, 150_000, { crm_contract: contract.id, status: 'draft' });
    await update('crm_sales_order', { id: cancelled.id, status: 'cancelled', cancel_reason: 'Cancelled in test.' });
  });

  it('counts the confirmed order alone in Order Amount, Remaining Quota, Unpaid and Uninvoiced', async () => {
    const c = await row('crm_contract', contract.id);
    expect([num(c.order_count), num(c.order_amount), num(c.remaining_quota)]).toEqual([1, 300_000, 700_000]);
    expect([num(c.unpaid_amount), num(c.uninvoiced_amount)]).toEqual([300_000, 300_000]);
    expect(num(c.order_amount_shown), 'a framework contract shows what was ordered').toBe(300_000);
    expect(num(c.linked_order_amount), 'the Draft is linked, the Cancelled order is not').toBe(500_000);
    const a = await row('crm_account', account.id);
    expect([num(a.unpaid_amount), num(a.uninvoiced_amount)]).toEqual([300_000, 300_000]);
  });

  it('confirming the Draft counts it everywhere', async () => {
    await update('crm_sales_order', { id: draft.id, status: 'confirmed' });
    const c = await row('crm_contract', contract.id);
    expect([num(c.order_count), num(c.order_amount), num(c.remaining_quota)]).toEqual([2, 500_000, 500_000]);
    expect([num(c.unpaid_amount), num(c.uninvoiced_amount), num(c.order_amount_shown)]).toEqual([500_000, 500_000, 500_000]);
    expect(num((await row('crm_account', account.id)).uninvoiced_amount)).toBe(500_000);
  });
});

describe('overdue on the payment plan', () => {
  it('the step\'s Open is stored, and the overdue view\'s filter finds a past step with money open', async () => {
    const account = await insert('crm_account', { name: 'Parallel Overdue Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    const o = await order(account, 900, { status: 'draft' });
    const late = await insert('crm_billing_milestone', { name: `Late ${++k}`, crm_sales_order: o.id, planned_amount: 600, planned_date: day(-10) });
    const paid = await insert('crm_billing_milestone', { name: `Paid ${++k}`, crm_sales_order: o.id, planned_amount: 300, planned_date: day(-10) });
    await insert('crm_payment', { crm_sales_order: o.id, crm_billing_milestone: late.id, payment_date: day(0), amount: 100 });
    await insert('crm_payment', { crm_sales_order: o.id, crm_billing_milestone: paid.id, payment_date: day(0), amount: 300 });
    expect(num((await row('crm_billing_milestone', late.id)).open_amount)).toBe(500);
    expect(num((await row('crm_billing_milestone', paid.id)).open_amount)).toBe(0);
    const overdue = await verify.rows('crm_billing_milestone', {
      crm_sales_order: o.id, planned_date: { $lt: day(0) }, open_amount: { $gt: 0 },
    });
    expect(overdue.map((r) => r.id)).toEqual([late.id]);
  });
});

describe('a confirmed order gets a payment plan', () => {
  let account: Rec;
  beforeAll(async () => {
    account = await insert('crm_account', { name: 'Parallel Plan Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
  });
  const stepsOf = (orderId: string) => verify.rows('crm_billing_milestone', { crm_sales_order: orderId });

  it('confirming an order with no plan creates one step: the total, due today plus its terms', async () => {
    const o = await order(account, 800, { status: 'draft', payment_terms: 'net_30' });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await settle(async () => expect(await stepsOf(o.id)).toHaveLength(1));
    const [step] = await stepsOf(o.id);
    expect(num(step!.planned_amount)).toBe(800);
    expect(String(step!.planned_date).slice(0, 10)).toBe(day(30));
    expect(step!.name).toBe(o.name);
    expect(step!.crm_account, 'the row stamp gives it the order\'s account').toBe(account.id);
  });

  it('Due on Receipt is the same day', async () => {
    const o = await order(account, 50, { status: 'draft', payment_terms: 'due_on_receipt' });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await settle(async () => expect(await stepsOf(o.id)).toHaveLength(1));
    expect(String((await stepsOf(o.id))[0]!.planned_date).slice(0, 10)).toBe(day(0));
  });

  it('an order with a step of its own gets none, and confirming again adds none', async () => {
    const o = await order(account, 1000, { status: 'draft' });
    await insert('crm_billing_milestone', { name: `Advance ${++k}`, crm_sales_order: o.id, planned_amount: 300, planned_date: day(5) });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_confirmed_plan_step', o.id)).toHaveLength(1));
    expect(await stepsOf(o.id)).toHaveLength(1);
    await update('crm_sales_order', { id: o.id, status: 'draft' });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_confirmed_plan_step', o.id)).toHaveLength(2));
    expect(await stepsOf(o.id)).toHaveLength(1);
  });

  it('the total moving moves a lone step with nothing received; otherwise the order shows Payment Plan Differs', async () => {
    const o = await order(account, 1000, { status: 'draft' });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await settle(async () => expect(await stepsOf(o.id)).toHaveLength(1));
    await update('crm_sales_order', { id: o.id, status: 'draft' });
    await update('crm_sales_order', { id: o.id, subtotal: 1200 });
    await settle(async () => expect(num((await stepsOf(o.id))[0]!.planned_amount)).toBe(1200));
    expect((await row('crm_sales_order', o.id)).plan_differs ?? null).toBeNull();

    const [step] = await stepsOf(o.id);
    await insert('crm_payment', { crm_sales_order: o.id, crm_billing_milestone: step!.id, payment_date: day(0), amount: 100 });
    await update('crm_sales_order', { id: o.id, subtotal: 1300 });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_amount_plan_step', o.id)).toHaveLength(2));
    expect(num((await stepsOf(o.id))[0]!.planned_amount), 'something received: the plan is left alone').toBe(1200);
    expect((await row('crm_sales_order', o.id)).plan_differs).toBe(true);
  });
});

/**
 * A cancelled order takes its payment plan off the books (hotcrm#2829, ruled
 * A on 2026-12-01): `sales_order_cancelled_plan_trim` deletes the steps with
 * nothing received and lowers a partly received step to what was received;
 * the order reads Unpaid and Uninvoiced 0. Measured by the data the follow-up
 * views and the contract read, not by any view filter.
 */
describe('a cancelled order trims its payment plan', () => {
  let account: Rec;
  let contract: Rec;
  const stepsOf = (orderId: string) => verify.rows('crm_billing_milestone', { crm_sales_order: orderId });
  const cancel = async (o: Rec): Promise<void> => {
    await update('crm_sales_order', { id: o.id, status: 'cancelled', cancel_reason: 'Cancelled in test.' });
    await settle(async () => expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', o.id)).toHaveLength(1));
  };

  beforeAll(async () => {
    account = await insert('crm_account', { name: 'Cancelled Plan Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    const contact = await insert('crm_contact', {
      first_name: 'Cara', last_name: `Cancel ${++k}`, email: `cara${k}@o2c-parallel.test`, crm_account: account.id,
    });
    contract = await insert('crm_contract', {
      name: `Framework cancel ${k}`, crm_account: account.id, crm_contact: contact.id, contract_form: 'framework',
      contract_value: 1_000_000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
      // Activated below, which takes a Billing Frequency (hotcrm#2966).
      billing_frequency: 'monthly',
    });
    // Activated: a person links orders only to an Activated framework agreement (hotcrm#2917).
    await activateContract(verify, contract.id, String(account.created_by));
  }, 60_000);

  it('the card\'s case: a confirmed order\'s generated step is deleted, and the order and the contract stop counting it', async () => {
    const kept = await order(account, 100_000, { crm_contract: contract.id, status: 'draft' });
    const dropped = await order(account, 80_000, { crm_contract: contract.id, status: 'draft' });
    await update('crm_sales_order', { id: kept.id, status: 'confirmed' });
    await update('crm_sales_order', { id: dropped.id, status: 'confirmed' });
    await settle(async () => expect(await stepsOf(dropped.id)).toHaveLength(1));
    await settle(async () => expect(await stepsOf(kept.id)).toHaveLength(1));
    // Past its date: in Overdue and in this month's plan before the cancel.
    const [step] = await stepsOf(dropped.id);
    await update('crm_billing_milestone', { id: step!.id, planned_date: day(-1) });
    expect(num((await row('crm_contract', contract.id)).planned_amount), 'fixture: both orders planned').toBe(180_000);

    await cancel(dropped);
    expect(await stepsOf(dropped.id), 'nothing received: the step is deleted').toEqual([]);
    const o = await row('crm_sales_order', dropped.id);
    expect(o.status).toBe('cancelled');
    expect([num(o.planned_amount), num(o.unpaid_amount), num(o.uninvoiced_amount)]).toEqual([0, 0, 0]);
    expect(num(o.total_price), 'the order keeps its own total').toBe(80_000);
    expect(num((await row('crm_contract', contract.id)).planned_amount), 'the contract plans the confirmed order alone').toBe(100_000);
    // The two follow-up views' filters, read as data: nothing of the order is left.
    const overdue = await verify.rows('crm_billing_milestone', {
      crm_sales_order: dropped.id, planned_date: { $lt: day(0) }, open_amount: { $gt: 0 },
    });
    expect(overdue).toEqual([]);
    expect(await stepsOf(kept.id), 'control: the other order\'s plan is untouched').toHaveLength(1);
  }, 60_000);

  it('a partly received step is lowered to what was received; a step received in full stays; the rest are deleted', async () => {
    const o = await order(account, 1000, { status: 'draft' });
    const part = await insert('crm_billing_milestone', { name: `Part ${++k}`, crm_sales_order: o.id, planned_amount: 600, planned_date: day(-5) });
    const none = await insert('crm_billing_milestone', { name: `None ${++k}`, crm_sales_order: o.id, planned_amount: 300, planned_date: day(5) });
    const full = await insert('crm_billing_milestone', { name: `Full ${++k}`, crm_sales_order: o.id, planned_amount: 100, planned_date: day(-5) });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await insert('crm_payment', { crm_sales_order: o.id, crm_billing_milestone: part.id, payment_date: day(0), amount: 200 });
    await insert('crm_payment', { crm_sales_order: o.id, crm_billing_milestone: full.id, payment_date: day(0), amount: 100 });
    const before = await row('crm_sales_order', o.id);
    expect([num(before.unpaid_amount), num(before.uninvoiced_amount)], 'fixture: owed before the cancel').toEqual([700, 1000]);
    const accountReceived = num((await row('crm_account', account.id)).received_amount);

    await cancel(o);
    const [run] = await flowRuns(verify, 'sales_order_cancelled_plan_trim', o.id);
    expect(run!.status, 'the fully received step takes no branch, and the run records cleanly').toBe('completed');
    const steps = new Map((await stepsOf(o.id)).map((s) => [s.id, s]));
    expect([...steps.keys()].sort()).toEqual([part.id, full.id].sort());
    expect(steps.has(none.id), 'nothing received: deleted').toBe(false);
    expect([num(steps.get(part.id)!.planned_amount), num(steps.get(part.id)!.open_amount)], 'lowered to what was received').toEqual([200, 0]);
    expect([num(steps.get(full.id)!.planned_amount), num(steps.get(full.id)!.open_amount)], 'received in full: as it was').toEqual([100, 0]);

    // Entered after the cancel: an invoice before it would hold it (hotcrm#3278).
    await insert('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-CXL-${++k}`, crm_sales_order: o.id, issue_date: day(0), amount: 400 });
    const after = await row('crm_sales_order', o.id);
    expect([num(after.planned_amount), num(after.received_amount), num(after.invoiced_amount)]).toEqual([300, 300, 400]);
    expect([num(after.unpaid_amount), num(after.uninvoiced_amount)], 'a cancelled order owes nothing').toEqual([0, 0]);
    // The trim leaves the plan at what was received, below the total, on
    // purpose, so a cancelled order does not show the notice (hotcrm#2881).
    expect(after.plan_differs ?? null).toBeNull();
    expect(num((await row('crm_account', account.id)).received_amount), 'the payments stay on the books').toBe(accountReceived);
    const overdue = await verify.rows('crm_billing_milestone', { crm_sales_order: o.id, planned_date: { $lt: day(0) }, open_amount: { $gt: 0 } });
    expect(overdue).toEqual([]);
  }, 60_000);

  it('a Draft order cancelled loses its hand-written steps too', async () => {
    const o = await order(account, 500, { status: 'draft' });
    await insert('crm_billing_milestone', { name: `Draft step ${++k}`, crm_sales_order: o.id, planned_amount: 500, planned_date: day(-3) });
    await cancel(o);
    expect(await stepsOf(o.id)).toEqual([]);
  }, 60_000);

  it('control: completing an order, or sending it back to Draft, leaves its plan alone', async () => {
    const o = await order(account, 700, { status: 'draft' });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await settle(async () => expect(await stepsOf(o.id)).toHaveLength(1));
    await update('crm_sales_order', { id: o.id, status: 'draft' });
    await update('crm_sales_order', { id: o.id, status: 'confirmed' });
    await update('crm_sales_order', { id: o.id, status: 'completed' });
    expect(await flowRuns(verify, 'sales_order_cancelled_plan_trim', o.id)).toEqual([]);
    const [step] = await stepsOf(o.id);
    expect(num(step!.planned_amount)).toBe(700);
    expect(num((await row('crm_sales_order', o.id)).unpaid_amount), 'a completed order still owes').toBe(700);
  }, 60_000);
});
