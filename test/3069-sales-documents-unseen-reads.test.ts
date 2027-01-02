// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { committedFile, hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { salesDocuments, type Rec } from './helpers/sales-documents';

/**
 * A rule about one document that looks at another keeps its answer when the
 * writer cannot open the other one (hotcrm#3069 part C). Each hook below reads
 * as the system, pinned to the organization; read as the writer, the step goes
 * through or the value stays empty, and the case is red.
 */

let verify: VerifyStack;
let ann: Person;
let bob: Person;
let receivable: Person;
const { one, row, send, account, contact, document, force, letters, share } = salesDocuments(() => verify);
const FRAMEWORK = { contract_form: 'framework', payment_terms: 'net_30' };

beforeAll(async () => {
  verify = await hotcrmStack();
  ann = await signUpPerson(verify, 'ann@unseen.test', { name: 'ann', positions: ['crm_sales_rep'] });
  bob = await signUpPerson(verify, 'bob@unseen.test', { name: 'bob', positions: ['crm_sales_rep'] });
  receivable = await signUpPerson(verify, 'receivable@unseen.test', { name: 'receivable', positions: ['crm_ar_accountant'] });
}, 240_000);

/** Ann's account, and on it Bob's activated framework agreement. */
const underBobsAgreement = async (): Promise<{ customer: string; agreement: string }> => {
  const customer = await account(ann);
  const agreement = await document('crm_contract', customer, bob, FRAMEWORK);
  await force('crm_contract', agreement, { status: 'activated' });
  expect((await send(ann, 'GET', `/data/crm_contract/${agreement}`)).status, 'the premise').toBe(404);
  return { customer, agreement };
};

describe('an order under a contract its owner cannot open', () => {
  it('over the agreement\'s quota, confirming it asks for approval', async () => {
    const { customer, agreement } = await underBobsAgreement();
    const order = await document('crm_sales_order', customer, ann, { crm_contract: agreement, subtotal: 600_000 });
    expect((await send(ann, 'PATCH', `/data/crm_sales_order/${order}`, { status: 'confirmed' })).status).toBe(200);
    expect((await row('crm_sales_order', order))?.status).toBe('in_approval');
  }, 60_000);

  it('the amount and the lines are locked while its order contract is in approval', async () => {
    const customer = await account(ann);
    const contract = await document('crm_contract', customer, bob, { contract_form: 'order' });
    const order = await document('crm_sales_order', customer, ann, { crm_contract: contract });
    await force('crm_contract', contract, { status: 'in_approval', contract_form: 'order' });
    const amount = await send(ann, 'PATCH', `/data/crm_sales_order/${order}`, { subtotal: 5 });
    const line = await send(ann, 'POST', '/data/crm_sales_order_line', { crm_sales_order: order, product_title: 'X', quantity: 1, unit_price: 3 });
    expect([amount.status, line.status]).toEqual([409, 409]);
  }, 60_000);

  it('the owner plans, requests and is invoiced on it as before', async () => {
    const { customer, agreement } = await underBobsAgreement();
    const order = await document('crm_sales_order', customer, ann, { crm_contract: agreement });
    await force('crm_sales_order', order, { status: 'confirmed' });
    const step = await send(ann, 'POST', '/data/crm_billing_milestone', { name: 'Step', crm_account: customer, crm_sales_order: order, planned_amount: 1, planned_date: '2027-01-01' });
    const request = await send(ann, 'POST', '/data/crm_invoice_request', { crm_account: customer, crm_sales_order: order });
    const invoice = await send(receivable, 'POST', '/data/crm_invoice', {
      invoice_number: 'UN-1', crm_account: customer, crm_sales_order: order, issue_date: '2026-12-01', amount: 1, invoice_type: 'vat_special', invoice_medium: 'paper',
    });
    expect([step.status, request.status, invoice.status], JSON.stringify([step.body, request.body, invoice.body])).toEqual([201, 201, 201]);
    const id = (made: Rec): string => String(made.id ?? made.record?.id ?? made.data?.id);
    for (const [object, made] of [['crm_billing_milestone', step], ['crm_invoice_request', request], ['crm_invoice', invoice]] as const) {
      const stored = await row(object, id(made.body));
      expect([stored?.crm_contract, stored?.owner_id], object).toEqual([agreement, ann.id]);
    }
  }, 60_000);

  it('an order, a step or a request cannot name a document its writer cannot open', async () => {
    const { customer, agreement } = await underBobsAgreement();
    const theirs = await document('crm_sales_order', customer, bob);
    const own = await document('crm_sales_order', customer, ann);
    const got = [
      await send(ann, 'PATCH', `/data/crm_sales_order/${own}`, { crm_contract: agreement }),
      await send(ann, 'POST', '/data/crm_billing_milestone', { name: 'Step', crm_account: customer, crm_sales_order: theirs, planned_amount: 1, planned_date: '2027-01-01' }),
      await send(ann, 'POST', '/data/crm_invoice_request', { crm_account: customer, crm_sales_order: theirs }),
    ];
    expect(got.map((answer) => answer.status)).toEqual([400, 400, 400]);
    // With an agreement she can open beside it, the order is still what is refused.
    const hers = await document('crm_contract', customer, ann, FRAMEWORK);
    await force('crm_contract', hers, { status: 'activated' });
    const beside = await send(ann, 'POST', '/data/crm_billing_milestone', { name: 'Step', crm_account: customer, crm_sales_order: theirs, crm_contract: hers, planned_amount: 1, planned_date: '2027-01-01' });
    expect([beside.status, beside.body.fields?.[0]?.field, beside.body.fields?.[0]?.code], JSON.stringify(beside.body)).toEqual([400, 'crm_sales_order', 'reference_not_found']);
    got.push(beside);
    const names = [String((await row('crm_contract', agreement))?.name), String((await row('crm_sales_order', theirs))?.name)];
    for (const answer of got) for (const name of names) expect(JSON.stringify(answer.body)).not.toContain(name);
  }, 60_000);
});

describe('a contract its writer cannot open, named on their draft order', () => {
  /** The answer, with the order's own name and the id that was sent taken out. */
  const answered = async (customer: string, contract: unknown, body: Rec): Promise<string> => {
    const order = await document('crm_sales_order', customer, ann, { name: 'Mine' });
    const answer = await send(ann, 'PATCH', `/data/crm_sales_order/${order}`, { ...body, crm_contract: contract });
    expect((await row('crm_sales_order', order))?.status, 'nothing is saved').toBe('draft');
    const sent = Array.isArray(contract) ? String(contract[0]) : String(contract);
    return `${answer.status} ${JSON.stringify(answer.body).replaceAll(sent, 'ID')}`;
  };

  it('answers as an id that does not exist, whatever its form, state and value', async () => {
    const customer = await account(ann);
    const states: [Rec, Rec][] = [
      [{ contract_form: 'order' }, { status: 'draft' }],
      [{ contract_form: 'order' }, { status: 'activated' }],
      [{ contract_form: 'order', contract_value: 100 }, { status: 'activated', contract_value: 100 }],
      [{ contract_form: 'order' }, { status: 'expired' }],
      [FRAMEWORK, { status: 'activated' }],
      [{ contract_form: 'other' }, { status: 'activated' }],
    ];
    const hidden: string[] = [];
    for (const [made, state] of states) {
      const contract = await document('crm_contract', customer, bob, made);
      await force('crm_contract', contract, { ...state, contract_form: made.contract_form });
      hidden.push(contract);
    }
    for (const status of ['confirmed', 'in_approval']) {
      const nowhere = await answered(customer, 'nowhere', { status });
      expect(nowhere).toMatch(/^400 .*cannot be linked/);
      for (const [i, contract] of hidden.entries()) {
        expect(await answered(customer, contract, { status }), `${status} ${JSON.stringify(states[i])}`).toBe(nowhere);
      }
      const listed = await answered(customer, ['nowhere'], { status });
      expect(listed).toMatch(/^400 /);
      for (const contract of hidden) expect(await answered(customer, [contract], { status })).toBe(listed);
    }
  }, 120_000);
});

describe('a contract signed on an account its owner only reads', () => {
  it('uploading the signed copy makes the account a customer', async () => {
    const customer = await account(bob);
    expect((await share('crm_account', customer, bob, ann, 'read')).status).toBe(201);
    await vi.waitFor(async () => expect(await letters(ann, 'crm_account', customer, 'RE', { description: 'x' })).toBe('R-'), { timeout: 10_000, interval: 100 });
    const contract = await document('crm_contract', customer, ann, { ...FRAMEWORK, billing_frequency: 'monthly' });
    await force('crm_contract', contract, { status: 'pending_signature' });
    const signed = await send(ann, 'PATCH', `/data/crm_contract/${contract}`, { signed_copy: await committedFile(verify, ann.id) });
    expect(signed.status, JSON.stringify(signed.body)).toBe(200);
    expect((await row('crm_contract', contract))?.status).toBe('activated');
    await vi.waitFor(async () => expect((await row('crm_account', customer))?.type).toBe('customer'), { timeout: 10_000, interval: 100 });
  }, 60_000);
});

describe('a contract of an order its owner cannot open', () => {
  it('a framework agreement sent for approval carries the order\'s total and its discount', async () => {
    const customer = await account(ann);
    const order = await document('crm_sales_order', customer, bob, { subtotal: 600_000 });
    await one('crm_sales_order_line', { crm_sales_order: order, product_title: 'X', quantity: 1, list_price: 600_000, unit_price: 600_000 });
    const contract = await document('crm_contract', customer, ann, { ...FRAMEWORK, crm_sales_order: order, billing_frequency: 'monthly' });
    const sent = await send(ann, 'PATCH', `/data/crm_contract/${contract}`, { status: 'in_approval' });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const stored = await row('crm_contract', contract);
    expect([stored?.status, Number(stored?.source_order_amount), stored?.source_order_discount]).toEqual(['in_approval', 600_000, 0]);
  }, 60_000);

  it('a contract saved before the form existed is still the order contract it was drafted as', async () => {
    const customer = await account(ann);
    const contract = await document('crm_contract', customer, ann, { automation_key: 'unseen-1' });
    const order = await document('crm_sales_order', customer, bob, { crm_contract: contract });
    await force('crm_contract', contract, { contract_form: null, crm_sales_order: null });
    expect((await send(ann, 'PATCH', `/data/crm_contract/${contract}`, { description: 'x' })).status).toBe(200);
    const stored = await row('crm_contract', contract);
    expect([stored?.contract_form, stored?.crm_sales_order]).toEqual(['order', order]);
  }, 60_000);
});

describe('a deal a colleague quoted', () => {
  it('a large deal is won on a colleague\'s accepted quote, without an approval', async () => {
    const customer = await account(ann);
    const deal = await one('crm_opportunity', { name: 'Large', crm_account: customer, stage: 'proposal', amount: 150_000, close_date: '2027-06-30', owner_id: ann.id });
    const won = (): ReturnType<typeof send> => send(ann, 'PATCH', `/data/crm_opportunity/${deal}`, { stage: 'closed_won', win_reason: 'better_price' });
    expect((await won()).status, 'the premise: without a quote it is refused').toBeGreaterThanOrEqual(400);
    const quote = await document('crm_quote', customer, bob, { crm_opportunity: deal, subtotal: 150_000 });
    await force('crm_quote', quote, { status: 'accepted' });
    const answer = await won();
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
  }, 60_000);
});

/**
 * Print Quote reads the quote's own Print Status (hotcrm#3209), which a save
 * writes from the opportunity. `quote_approval_status` reads that opportunity
 * as the writer: for one who cannot open it, it counts as approved for 0.
 */
describe('Print Status of a quote whose deal its owner cannot open', () => {
  const quoted = async (amount: number, approval: Rec): Promise<{ deal: string; quote: string; line: string }> => {
    const customer = await account(ann);
    const product = await one('crm_product', { name: 'Widget', product_code: `UN-${customer}`, is_active: true, list_price: 1_000, family: 'cloud' });
    const deal = await one('crm_opportunity', { name: 'Hidden deal', crm_account: customer, stage: 'proposal', amount, close_date: '2030-01-01', owner_id: bob.id });
    await force('crm_opportunity', deal, approval);
    const quote = await document('crm_quote', customer, ann, { crm_opportunity: deal });
    const line = await one('crm_quote_line_item', { crm_quote: quote, crm_product: product, quantity: 150, unit_price: 1_000 });
    expect(await letters(ann, 'crm_opportunity', deal, 'R'), 'the premise').toBe('-');
    return { deal, quote, line };
  };
  /** As the console binds it: read by Ann. */
  const status = async (quote: string): Promise<unknown> => ((await send(ann, 'GET', `/data/crm_quote/${quote}`)).body.record as Rec).print_status;

  it('within an approved deal: printable, held once its owner changes the discount, printable again once somebody who opens the deal does', async () => {
    const manager = await signUpPerson(verify, 'manager@unseen.test', { name: 'manager', positions: ['crm_sales_manager'] });
    const { quote, line } = await quoted(200_000, { approval_status: 'approved', approved_amount: 200_000 });
    expect(await status(quote)).toBe('printable');
    // A line reaches the quote in the platform's own write, which reads the deal.
    expect((await send(ann, 'PATCH', `/data/crm_quote_line_item/${line}`, { quantity: 140 })).status).toBe(200);
    expect(await status(quote)).toBe('printable');
    for (const [who, discount, expected] of [[ann, 5, 'quote_unapproved'], [manager, 6, 'printable']] as const) {
      expect((await send(who, 'PATCH', `/data/crm_quote/${quote}`, { discount })).status).toBe(200);
      expect(await status(quote), who.id).toBe(expected);
    }
  }, 60_000);

  it('on a deal waiting for its approval: held, and its owner\'s own save does not release it', async () => {
    const { quote, line } = await quoted(200_000, { approval_status: 'pending' });
    expect(await status(quote)).toBe('opportunity_unapproved');
    expect((await send(ann, 'PATCH', `/data/crm_quote_line_item/${line}`, { quantity: 50 })).status).toBe(200);
    expect((await send(ann, 'PATCH', `/data/crm_quote/${quote}`, { discount: 5 })).status).toBe(200);
    expect(await status(quote)).toBe('opportunity_unapproved');
  }, 60_000);
});

/**
 * The line hooks take all lines of a save at once (hotcrm#3175) and read their
 * quotes, products and price books as the writer. None of them needs the
 * quote's account or deal.
 */
describe('the lines of a quote whose account and deal its owner cannot open', () => {
  const lines = (who: Person, records: Rec[]): ReturnType<typeof send> => send(who, 'POST', '/data/crm_quote_line_item/createMany', records as unknown as Rec);

  it('several added in one save are priced, numbered and summed; a change too; frozen once it is settled', async () => {
    const customer = await account(bob);
    const product = await one('crm_product', { name: 'Gadget', product_code: `LN-${customer}`, is_active: true, list_price: 1_000, family: 'cloud' });
    const deal = await one('crm_opportunity', { name: 'Hidden deal', crm_account: customer, stage: 'proposal', amount: 5_000, close_date: '2030-01-01', owner_id: bob.id });
    const quote = await document('crm_quote', customer, ann, { crm_opportunity: deal });
    for (const [object, id] of [['crm_account', customer], ['crm_opportunity', deal]] as const) {
      expect(await letters(ann, object, id, 'R'), `the premise: ${object}`).toBe('-');
    }
    const line = { crm_quote: quote, crm_product: product, quantity: 2 };
    const added = await lines(ann, [line, { ...line, unit_price: 900 }]);
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    const stored = (await verify.rows('crm_quote_line_item', { crm_quote: quote }) as Rec[])
      .sort((a, b) => a.line_number - b.line_number);
    expect(stored.map((l) => [l.line_number, l.product_title, l.list_price, l.unit_price])).toEqual([[1, 'Gadget', 1_000, 1_000], [2, 'Gadget', 1_000, 900]]);
    expect((await row('crm_quote', quote))?.subtotal).toBe(3_800);

    expect((await send(ann, 'PATCH', `/data/crm_quote_line_item/${stored[0].id}`, { quantity: 1 })).status).toBe(200);
    expect((await row('crm_quote', quote))?.subtotal).toBe(2_800);

    await force('crm_quote', quote, { status: 'accepted' });
    expect((await lines(ann, [line, line])).status).toBe(409);
  }, 60_000);

  it('a colleague\'s quote among them refuses the save, as an id that does not exist', async () => {
    const customer = await account(ann);
    const product = await one('crm_product', { name: 'Gizmo', product_code: `LM-${customer}`, is_active: true, list_price: 1_000, family: 'cloud' });
    const own = await document('crm_quote', customer, ann);
    const theirs = await document('crm_quote', customer, bob, { name: 'Secret quote' });
    const settled = await document('crm_quote', customer, bob, { name: 'Secret quote' });
    await force('crm_quote', settled, { status: 'accepted' });
    const answers = [];
    for (const quote of ['no-such-quote-00', theirs, settled]) {
      const answer = await lines(ann, [own, quote].map((crm_quote) => ({ crm_quote, crm_product: product, quantity: 1 })));
      expect(answer.status).toBeGreaterThanOrEqual(400);
      answers.push(JSON.stringify([answer.status, answer.body]).replaceAll(quote, 'ID'));
    }
    expect(answers[0]).not.toContain('Secret');
    expect(answers.slice(1)).toEqual([answers[0], answers[0]]);
    expect(await verify.rows('crm_quote_line_item', { crm_quote: own })).toEqual([]);
  }, 60_000);
});
