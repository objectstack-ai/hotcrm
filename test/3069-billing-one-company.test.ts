// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { BILLING, billed, billingDocuments } from './helpers/billing-documents';
import type { Rec } from './helpers/sales-documents';

/**
 * An invoice, a payment, an invoice request and a plan step belong to the
 * owner of their order, with one company (hotcrm#3069 part C, second half):
 * what each position may do, the differences the card announces to a
 * one-company customer, and nothing beside them. Two companies:
 * `3069-billing-two-companies.test.ts`.
 */

let verify: VerifyStack;
let ann: Person;
let bob: Person;
let manager: Person;
let receivable: Person;
const { one, row, send, account, document, force, letters, share, billedOrder, billingReach, idOf } = billingDocuments(() => verify);
const person = (name: string, ...positions: string[]): Promise<Person> =>
  signUpPerson(verify, `${name}@billing-one.test`, { name, positions });
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 10_000, interval: 100 });
const NONE = ['---', '---', '---', '---'];

beforeAll(async () => {
  verify = await hotcrmStack();
  ann = await person('ann', 'crm_sales_rep');
  bob = await person('bob', 'crm_sales_rep');
  manager = await person('manager', 'crm_sales_manager');
  receivable = await person('receivable', 'crm_ar_accountant');
}, 240_000);

/** As measured over REST on f72b6b377, while the four followed the account. */
const AS_BEFORE: [position: string, invoice: string, payment: string, request: string, step: string][] = [
  ['crm_sales_manager', 'R--', 'R--', 'RE-', 'RED'],
  ['crm_sales_director', 'R--', 'R--', 'R--', 'R--'],
  ['crm_finance_controller', 'RE-', 'R--', 'RE-', 'R--'],
  ['crm_ar_accountant', 'RE-', 'RED', 'RE-', 'R--'],
  ['crm_marketing_user', '---', '---', '---', '---'],
  ['crm_service_agent', '---', '---', '---', '---'],
  ['crm_service_director', 'R--', 'R--', '---', '---'],
  ['crm_sales_rep', '---', '---', '---', '---'],
];

describe('the billing of a colleague\'s order on a colleague\'s account', () => {
  it.each(AS_BEFORE)('%s: as before', async (position, ...expected) => {
    const who = await person(`as-before-${position}`, position);
    expect(await billingReach(who, (await billedOrder(await account(ann), ann)).set)).toEqual(expected);
  }, 60_000);

  it('a recycle bin answers as before: Accounts Receivable has the one of payments, and nobody another', async () => {
    const got: Record<string, number[]> = {};
    for (const [name, who] of Object.entries({ manager, receivable })) {
      got[name] = [];
      for (const object of BILLING) got[name]!.push((await send(who, 'GET', `/data/${object}/recycle-bin`)).status);
    }
    expect(got).toEqual({ manager: [403, 403, 403, 403], receivable: [403, 200, 403, 403] });
  });
});

describe('whose order it is decides', () => {
  it('a rep reads the billing of their own orders on a colleague\'s account they cannot open, and keeps the plan and the request', async () => {
    const customer = await account(ann);
    const { set } = await billedOrder(customer, bob);
    expect(await letters(bob, 'crm_account', customer, 'R'), 'the premise').toBe('-');
    expect(await billingReach(bob, set)).toEqual(['R--', 'R--', 'RE-', 'RED']);
  }, 60_000);

  it('and the account\'s owner does not reach it, but reaches what names the account alone', async () => {
    const customer = await account(ann);
    const { set } = await billedOrder(customer, bob);
    expect(await billingReach(ann, set)).toEqual(NONE);
    for (const object of ['crm_invoice', 'crm_payment'] as const) {
      expect(await letters(ann, object, await one(object, { ...billed(object), crm_account: customer }), 'R'), object).toBe('R');
    }
  }, 60_000);

  it('a rep adds a plan step and a request to their own order, without opening its account', async () => {
    const { order } = await billedOrder(await account(ann), bob);
    for (const object of ['crm_billing_milestone', 'crm_invoice_request'] as const) {
      const made = await send(bob, 'POST', `/data/${object}`, { ...billed(object), crm_sales_order: order });
      expect([made.status, (await row(object, idOf(made)))?.owner_id], JSON.stringify(made.body)).toEqual([201, bob.id]);
    }
  }, 60_000);

  it.each(['read', 'edit'] as const)('sharing the account to %s opens none of it', async (level) => {
    const customer = await account(ann);
    const { set } = await billedOrder(customer, ann);
    expect((await share('crm_account', customer, ann, bob, level)).status).toBe(201);
    await settle(async () => expect(await letters(bob, 'crm_account', customer, 'R')).toBe('R'));
    expect(await billingReach(bob, set)).toEqual(NONE);
  }, 60_000);

  it('the lines and the red reversal requests follow the document', async () => {
    const customer = await account(ann);
    for (const [owner, seen] of [[bob, '-'], [ann, 'R']] as const) {
      const { set } = await billedOrder(customer, owner);
      const children = [
        ['crm_invoice_line', { crm_invoice: set.crm_invoice, tax_rate: 13, amount: 10 }],
        ['crm_invoice_request_line', { crm_invoice_request: set.crm_invoice_request, item_name: 'Server', quantity: 1, unit_price: 1, tax_rate: 13 }],
        ['crm_invoice_reversal', { crm_invoice: set.crm_invoice, reason: 'wrong_invoice' }],
      ] as const;
      for (const [object, doc] of children) expect(await letters(ann, object, await one(object, doc), 'R'), object).toBe(seen);
    }
  }, 60_000);
});

describe('billing nobody owns: neither its order nor its account has an owner', () => {
  it('everybody reads it as before; changing it takes an owner of the order, and then is as before', async () => {
    const { order, set } = await billedOrder(await account());
    expect((await row('crm_invoice', set.crm_invoice))?.owner_id ?? null, 'the premise').toBeNull();
    expect(await billingReach(receivable, set)).toEqual(['R--', 'R--', 'R--', 'R--']);
    expect(await billingReach(manager, set)).toEqual(['R--', 'R--', 'R--', 'R--']);
    await settle(async () => expect(await letters(manager, 'crm_sales_order', order, 'E')).toBe('E'));
    expect((await send(manager, 'PATCH', `/data/crm_sales_order/${order}`, { owner_id: ann.id })).status).toBe(200);
    await settle(async () => expect((await row('crm_payment', set.crm_payment))?.owner_id).toBe(ann.id));
    expect(await billingReach(receivable, set, 'RE')).toEqual(['RE', 'RE', 'RE', 'R-']);
    expect(await billingReach(manager, set, 'RE')).toEqual(['R-', 'R-', 'RE', 'RE']);
  }, 60_000);
});

describe('the payment plan an order gets when it is confirmed (sales_order_confirmed_plan_step)', () => {
  /** Confirmed by the system, as the approval does it; the flow then writes the plan's step. */
  const planned = async (): Promise<{ order: string; step: string }> => {
    const order = await document('crm_sales_order', await account(ann), bob, { subtotal: 1_000 });
    await systemUpdate(verify, 'crm_sales_order', { id: order, status: 'confirmed' });
    const step = await settle(async () => {
      const [made] = await verify.rows('crm_billing_milestone', { crm_sales_order: order });
      expect(made?.origin).toBe('order_confirmation');
      return String(made!.id);
    });
    return { order, step };
  };

  const billingStep = (who: Person, step: string): Promise<string> => letters(who, 'crm_billing_milestone', step, 'RE', { description: 'Edited' });

  it('has the order\'s owner: its rep reads it and requests the invoice, the account\'s owner does not', async () => {
    const { order, step } = await planned();
    expect((await row('crm_billing_milestone', step))?.owner_id).toBe(bob.id);
    expect([await letters(bob, 'crm_billing_milestone', step, 'R'), await letters(ann, 'crm_billing_milestone', step, 'R')]).toEqual(['R', '-']);
    const run = await send(bob, 'POST', '/actions/crm_billing_milestone/request_invoice', { recordId: step, params: { taxRate: 13 } });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const [request] = await verify.rows('crm_invoice_request', { crm_sales_order: order });
    expect(request?.owner_id).toBe(bob.id);
    expect(await letters(bob, 'crm_invoice_request', String(request!.id), 'R')).toBe('R');
  }, 60_000);

  it('one under a colleague\'s framework agreement too', async () => {
    const customer = await account(ann);
    const contract = await document('crm_contract', customer, ann);
    const { order, set } = await billedOrder(customer, bob);
    await force('crm_sales_order', order, { crm_contract: contract });
    await force('crm_billing_milestone', set.crm_billing_milestone, { crm_contract: contract });
    expect(await letters(bob, 'crm_contract', contract, 'R'), 'the premise').toBe('-');
    const run = await send(bob, 'POST', '/actions/crm_billing_milestone/request_invoice', { recordId: set.crm_billing_milestone, params: { taxRate: 13 } });
    expect(run.status, JSON.stringify(run.body)).toBe(200);
    const made = (await verify.rows('crm_invoice_request', { crm_sales_order: order })).find((r) => r.id !== set.crm_invoice_request);
    expect([made?.owner_id, made?.crm_account, made?.crm_contract]).toEqual([bob.id, customer, contract]);
  }, 60_000);

  it('a step that had no owner before this version is read and not changed, until the order gets an owner again', async () => {
    const { order, step } = await planned();
    await force('crm_billing_milestone', step, { owner_id: null });
    expect([await letters(bob, 'crm_billing_milestone', step, 'R'), await billingStep(manager, step)]).toEqual(['-', 'R-']);
    for (const ownerId of [ann.id, bob.id]) {
      expect((await send(manager, 'POST', `/data/crm_sales_order/${order}/change-owner`, { ownerId })).status).toBe(200);
      await settle(async () => expect((await row('crm_billing_milestone', step))?.owner_id).toBe(ownerId));
    }
    expect([await billingStep(bob, step), await billingStep(manager, step)]).toEqual(['RE', 'RE']);
  }, 60_000);
});

it('an order handed to somebody else takes its billing along', async () => {
  const { order, set } = await billedOrder(await account(ann), ann);
  expect((await send(manager, 'POST', `/data/crm_sales_order/${order}/change-owner`, { ownerId: bob.id })).status).toBe(200);
  await settle(async () => expect([await billingReach(bob, set, 'R'), await billingReach(ann, set, 'R')]).toEqual([['R', 'R', 'R', 'R'], ['-', '-', '-', '-']]));
}, 60_000);

