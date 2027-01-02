// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICEABLE_ORDER_STATUSES } from '../src/o2c/objects/_invoice-request-status';

/**
 * An invoice request's Order picker lists only the account's orders the
 * request may be submitted on (hotcrm#3224): Confirmed and Completed, the
 * statuses `invoice_request_quota` accepts on submit (hotcrm#3146). Before,
 * the picker listed the account's Draft, In Approval and Cancelled orders too,
 * and the submit refused them.
 *
 * The rule is one `lookupFilters` entry on `crm_sales_order`,
 * `status in INVOICEABLE_ORDER_STATUSES`, beside the field's
 * `dependsOn: ['crm_account']`, which scopes the candidate query to the
 * request's account (field.zod.ts: "dependsOn ... scopes the candidate query
 * ... by equality on the referenced object").
 *
 * Pinned here on the booted app, as a sales rep:
 *
 *   - the entry as the registry serves it to the console;
 *   - what the picker's query admits on an account with an order in each of
 *     the five statuses: the Confirmed and the Completed one, not another
 *     account's;
 *   - the picker and the submit agree status by status — the hook spells its
 *     list inside its sandboxed body, so this is what keeps the two equal;
 *   - the picker narrows the choice only: a request whose order is cancelled
 *     after it was made still reads back with its order, and still saves an
 *     edit of another field.
 *
 * Every write a person makes is a REST call as that person.
 */

type Rec = Record<string, any>;
type Entry = { field: string; operator: string; value: unknown };

const ORDER_STATUSES = ['draft', 'in_approval', 'confirmed', 'completed', 'cancelled'] as const;

let verify: VerifyStack;
let rep: Person;
let k = 0;
let home: string;
let other: string;
const orders: Record<string, string> = {};
let otherConfirmed: string;

const send = async (method: 'GET' | 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

/** An account of the rep's, with its Default Billing Info. */
const accountOf = async (): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Order Picker Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Order Picker Buyer ${k} Ltd.`, tax_id: `91310000OP${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  return String(account!.id);
};
const orderOn = async (account: string, status: string): Promise<string> => {
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Order Picker ${status} ${++k}`, crm_account: account, status, owner_id: rep.id, subtotal: 10_000,
  }]);
  return String(order!.id);
};

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-request-order-picker.test', {
    name: 'Order Picker Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  home = await accountOf();
  other = await accountOf();
  for (const status of ORDER_STATUSES) orders[status] = await orderOn(home, status);
  otherConfirmed = await orderOn(other, 'confirmed');
}, 180_000);

const picker = (): Rec => (verify.metadata.object('crm_invoice_request')?.fields as Rec).crm_sales_order;

/**
 * The picker's candidate query on a request that names `account`, read as the
 * rep over `crm_sales_order` and kept to the orders this file seeded: the
 * `dependsOn` equality on the account, and each `lookupFilters` entry. Only the
 * operator the field declares is spelled; anything else fails.
 */
const candidates = async (account: string): Promise<string[]> => {
  const where: Rec = {};
  for (const dep of picker().dependsOn as string[]) where[dep] = ({ crm_account: account } as Rec)[dep];
  for (const entry of (picker().lookupFilters ?? []) as Entry[]) {
    if (entry.operator === 'in') where[entry.field] = { $in: entry.value };
    else throw new Error(`unexpected operator ${entry.operator}`);
  }
  const ours = new Set([...Object.values(orders), otherConfirmed]);
  const rows = await verify.rows('crm_sales_order', where, { as: rep.token });
  return rows.map((r) => String(r.id)).filter((id) => ours.has(id)).sort();
};

/** A draft request of the rep's on `order`, with one line of 1,000 (rate 13 %). */
const request = async (order: string): Promise<string> => {
  const res = await send('POST', 'data/crm_invoice_request', { crm_sales_order: order });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  const line = await send('POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Order picker item ${++k}`, quantity: 1, unit_price: 1_000, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  return id;
};

describe("an invoice request's Order picker (#3224)", () => {
  it("declares the account's scope and the invoiceable-status rule", () => {
    expect(picker().dependsOn).toEqual(['crm_account']);
    expect(picker().lookupFilters).toEqual([
      { field: 'status', operator: 'in', value: ['confirmed', 'completed'] },
    ]);
    expect([...INVOICEABLE_ORDER_STATUSES]).toEqual(['confirmed', 'completed']);
  });

  it("lists the account's Confirmed and Completed orders only", async () => {
    expect(await candidates(home)).toEqual([orders.confirmed, orders.completed].sort());
    expect(await candidates(other)).toEqual([otherConfirmed]);
  });

  it('admits exactly the statuses the submit accepts (#3146)', async () => {
    const listed = new Set(await candidates(home));
    const pickerSays: Record<string, boolean> = {};
    const submitSays: Record<string, boolean> = {};
    for (const status of ORDER_STATUSES) {
      pickerSays[status] = listed.has(orders[status]!);
      const id = await request(orders[status]!);
      const res = await send('PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' });
      if (res.status === 200) submitSays[status] = true;
      else {
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        submitSays[status] = false;
      }
    }
    expect(pickerSays).toEqual(submitSays);
    expect(Object.keys(submitSays).filter((s) => submitSays[s])).toEqual(['confirmed', 'completed']);
  });

  it('narrows the choice only: a request whose order is cancelled later keeps it and still saves', async () => {
    const order = await orderOn(home, 'confirmed');
    const id = await request(order);
    await systemUpdate(verify, 'crm_sales_order', { id: order, status: 'cancelled', cancel_reason: 'Cancelled in test.' });
    expect((await row('crm_sales_order', order)).status).toBe('cancelled');

    const read = await send('GET', `data/crm_invoice_request/${id}`);
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    const record = (read.body.record ?? read.body) as Rec;
    const named = record.crm_sales_order;
    expect(typeof named === 'object' && named ? named.id : named).toBe(order);
    // The order itself still opens for the rep, which is what the field shows.
    expect((await send('GET', `data/crm_sales_order/${order}`)).status).toBe(200);

    const edited = await send('PATCH', `data/crm_invoice_request/${id}`, { notes: 'Edited after the order was cancelled.' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await row('crm_invoice_request', id)).crm_sales_order).toBe(order);
  });
});
