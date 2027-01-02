// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT, QUOTE_DISCOUNT_APPROVAL_PERCENT } from '../src/sales/objects/_thresholds';
import hooks from '../src/sales/objects/sales_order.hook';
import contractHooks from '../src/sales/objects/contract.hook';
import {
  hotcrmStack, signUpPerson, systemUpdate, activateContract, approveContract, committedFile, today,
  draftContractFromOrder, type Person,
} from './helpers/verify-stack';

/**
 * Contracts 10 (hotcrm#3091, part of #3084), on the booted app: how an order
 * under an order contract or a framework agreement is approved when Confirm
 * is clicked (`sales_order_approval_status`), through the Contracts 9 flow
 * (`sales_order_approval`) when it needs it.
 *
 * Every person's write is a REST call as that person; the setting-up writes
 * (accounts, contracts, products, lines, orders already counted) are the
 * system's.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let director: Person;
let manager: Person;
let rep: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@contract-order-approval.test`, { name, positions, permissionSets });

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  director = await person('Frame Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
  manager = await person('Frame Manager', ['crm_sales_manager'], ['sales_manager']);
  rep = await person('Frame Rep', ['crm_sales_rep'], ['sales_rep']);
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const order = (id: string): Promise<Rec> => row('crm_sales_order', id);
const confirm = (id: string) => send(rep, 'PATCH', `data/crm_sales_order/${id}`, { status: 'confirmed' });
/** The refusal's reason, wherever the envelope carries it. */
const reasonOf = (body: Rec): string => String(body?.error?.reason ?? body?.reason ?? body?.error?.details?.reason ?? '');

const pending = async (object: string, id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: object, record_id: id })).find((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  return Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
const step = (object: string, id: string): Promise<Rec> => settle(async () => {
  const open = await pending(object, id);
  expect(open, `an open approval step on ${id}`).toBeTruthy();
  return open!;
});
const approve = async (who: Person, object: string, id: string): Promise<void> => {
  const open = await step(object, id);
  expect(slate(open)).toContain(who.id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/approve`, { comment: 'approve in test.' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(object, id))?.id).not.toBe(open.id));
};

/** An approved account with a contact, owned by the rep. */
const account = async (): Promise<{ id: string; contact: string }> => {
  const [acc] = await verify.seed('crm_account', [{ name: `Frame Co ${++k}`, type: 'customer', owner_id: rep.id, approval_status: 'approved' }]);
  const [contact] = await verify.seed('crm_contact', [{ first_name: 'Fay', last_name: `Frame ${k}`, crm_account: acc!.id }]);
  return { id: String(acc!.id), contact: String(contact!.id) };
};
const contractOn = async (acc: { id: string; contact: string }, form: 'framework' | 'order', value: number, extra: Rec = {}): Promise<string> => {
  const [c] = await verify.seed('crm_contract', [{
    name: `Frame ${++k}`, crm_account: acc.id, crm_contact: acc.contact, status: 'draft', contract_form: form,
    contract_type: 'service', contract_value: value, billing_frequency: 'monthly', payment_terms: 'net_30',
    start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12, owner_id: rep.id, ...extra,
  }]);
  return String(c!.id);
};
/** A Draft order on `acc`, of `subtotal` with no lines, or of the given lines. */
const draftOrder = async (acc: { id: string; contact: string }, extra: Rec = {}): Promise<string> => {
  const [o] = await verify.seed('crm_sales_order', [{
    name: `Frame Order ${++k}`, crm_account: acc.id, crm_contact: acc.contact, owner_id: rep.id, status: 'draft',
    order_date: '2027-01-15', discount: 0, payment_terms: 'net_30', ...extra,
  }]);
  return String(o!.id);
};
/** `quantity` × a product of standard price `list`, sold at `discount` % off. */
const line = async (orderId: string, list: number, quantity: number, discount: number, unitPrice = list): Promise<void> => {
  const [product] = await verify.seed('crm_product', [{ name: `Frame widget ${++k}`, list_price: list, is_active: true }]);
  await verify.seed('crm_sales_order_line', [{ crm_sales_order: orderId, crm_product: product!.id, quantity, unit_price: unitPrice, discount }]);
};
const total = async (id: string): Promise<number> => Number((await order(id)).total_price);

describe('the two thresholds the hook body states as literals', () => {
  it('match CONTRACT_DIRECTOR_APPROVAL_AMOUNT and QUOTE_DISCOUNT_APPROVAL_PERCENT', () => {
    const body = String((hooks as Rec[]).find((h) => h.name === 'sales_order_approval_status')!.handler);
    // Read as numbers: the compiled body may spell 500000 as 5e5.
    const literal = (name: string): number => Number(new RegExp(`${name} = ([^;\\n]+)`).exec(body)?.[1]);
    expect(literal('DIRECTOR_LINE')).toBe(CONTRACT_DIRECTOR_APPROVAL_AMOUNT);
    expect(literal('DISCOUNT_LINE')).toBe(QUOTE_DISCOUNT_APPROVAL_PERCENT);
    // The contract's submission stamps the same discount (`contract_approval_status`).
    const contractBody = String((contractHooks as Rec[]).find((h) => h.name === 'contract_approval_status')!.handler);
    expect(contractBody).toContain('source_order_discount');
  });
});

describe('an order under an order contract (#3091)', () => {
  it('contract approved but not stamped, amounts equal: Confirm confirms it', async () => {
    const acc = await account();
    const o = await draftOrder(acc, { subtotal: 80_000 });
    const c = await contractOn(acc, 'order', 80_000, { crm_sales_order: o });
    await systemUpdate(verify, 'crm_sales_order', { id: o, crm_contract: c });
    await approveContract(verify, c);
    const res = await confirm(o);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await order(o)).status).toBe('confirmed');
    expect(await pending('crm_sales_order', o)).toBeUndefined();
  });

  it('contract a Draft: refused until it is approved; contract In Approval: the order amount is locked too', async () => {
    const acc = await account();
    const o = await draftOrder(acc, { subtotal: 70_000 });
    const c = await contractOn(acc, 'order', 70_000, { crm_sales_order: o });
    await systemUpdate(verify, 'crm_sales_order', { id: o, crm_contract: c });
    const refused = await confirm(o);
    expect(refused.status, JSON.stringify(refused.body)).toBe(403);
    expect(refused.body.error).toContain('order contract that is not approved yet');
    expect((await order(o)).status).toBe('draft');

    await systemUpdate(verify, 'crm_contract', { id: c, status: 'in_approval' });
    const locked = await send(rep, 'PATCH', `data/crm_sales_order/${o}`, { subtotal: 75_000 });
    expect(locked.status, JSON.stringify(locked.body)).toBe(409);
    expect(JSON.stringify(locked.body)).toContain("The contract of order");
    expect((await confirm(o)).status).toBe(403);
  });

  it('activated, the order changed after: refused until a change to that amount is approved, then confirmed', async () => {
    const acc = await account();
    const o = await draftOrder(acc, { subtotal: 60_000 });
    const c = await contractOn(acc, 'order', 60_000, { crm_sales_order: o });
    await systemUpdate(verify, 'crm_sales_order', { id: o, crm_contract: c });
    await activateContract(verify, c, rep.id);
    // The order changes first; an activated contract keeps its value.
    expect((await send(rep, 'PATCH', `data/crm_sales_order/${o}`, { subtotal: 90_000 })).status).toBe(200);
    expect(Number((await row('crm_contract', c)).contract_value)).toBe(60_000);
    const refused = await confirm(o);
    expect(refused.status, JSON.stringify(refused.body)).toBe(403);
    expect(refused.body.error).toContain('Submit a change to the contract');

    // A change taking the order's amount, In Approval: the order still waits.
    const [change] = await verify.seed('crm_contract_change', [{ crm_contract: c, reason: 'The order grew.', from_order: true }]);
    expect(Number(change!.new_value)).toBe(90_000);
    expect((await confirm(o)).status).toBe(403);
    // Approved, as its approval leaves it (on the driver): the order confirms.
    const ql = verify.kernel.getService<Rec>('objectql');
    await (ql.getDriverForObject('crm_contract_change') as Rec).update('crm_contract_change', String(change!.id), { status: 'approved' });
    const res = await confirm(o);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await order(o)).status).toBe('confirmed');
    expect(await pending('crm_sales_order', o)).toBeUndefined();
  });
});

describe('an order under a framework agreement, within its quota (#3091)', () => {
  const framework = async (value = 5_000_000): Promise<{ acc: { id: string; contact: string }; c: string }> => {
    const acc = await account();
    const c = await contractOn(acc, 'framework', value);
    await activateContract(verify, c, rep.id);
    return { acc, c };
  };

  it('at 10% off (九折) Confirm confirms it directly', async () => {
    const { acc, c } = await framework();
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 100_000, 2, 10);
    expect(await total(o)).toBe(180_000);
    const res = await confirm(o);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await order(o)).status).toBe('confirmed');
  });

  it('at 50% off (五折) Confirm submits it, a sales manager alone approves it, and it is confirmed', async () => {
    const { acc, c } = await framework();
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 100_000, 2, 50);
    const res = await confirm(o);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // The person is told why: the write's notice.
    expect(String(res.body.notice ?? res.body.data?.notice ?? JSON.stringify(res.body))).toContain('submitted for approval');
    const submitted = await order(o);
    expect(submitted.status).toBe('in_approval');
    expect(submitted.approval_reason).toEqual(['discount_over']);
    expect(submitted.submitted_by).toBe(rep.id);
    await approve(manager, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
  });

  it('the order discount counts with the line discount: 20% on the line and 20% on the order is 36%, over the line', async () => {
    const { acc, c } = await framework();
    const o = await draftOrder(acc, { crm_contract: c, discount: 20 });
    await line(o, 10_000, 1, 20);
    await confirm(o);
    expect((await order(o)).approval_reason).toEqual(['discount_over']);
  });

  it('an order with only an amount and no product: a sales manager approves it, 「没有标准价，无法判断折扣」', async () => {
    const { acc, c } = await framework();
    const o = await draftOrder(acc, { crm_contract: c, subtotal: 50_000 });
    const res = await confirm(o);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await order(o)).approval_reason).toEqual(['discount_unknown']);
    const label = (await import('../src/sales/translations/zh-CN/objects.commerce')).commerce
      .crm_sales_order!.fields!.approval_reason as Rec;
    expect(label.options.discount_unknown).toBe('没有标准价，无法判断折扣');
    await approve(manager, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
  });

  it('a 600,000 order takes both levels, the manager then the director', async () => {
    const { acc, c } = await framework();
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 300_000, 2, 0);
    await confirm(o);
    const submitted = await order(o);
    expect(submitted.approval_reason).toEqual(['large_amount']);
    expect(Number(submitted.approval_amount)).toBe(600_000);
    await approve(manager, 'crm_sales_order', o);
    expect((await order(o)).status).toBe('in_approval');
    await approve(director, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
  });

  it('exactly 500,000 at no discount confirms directly', async () => {
    const { acc, c } = await framework();
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 250_000, 2, 0);
    expect((await confirm(o)).status).toBe(200);
    expect((await order(o)).status).toBe('confirmed');
  });

  it('a discount the source quote had approved, at the quote\'s price, is not approved again', async () => {
    const { acc, c } = await framework();
    const quote = String((await verify.hooks.run('crm_quote', 'insert', {
      name: `Frame quote ${++k}`, crm_account: acc.id, crm_contact: acc.contact,
      quote_date: today(), expiration_date: '2030-12-31', payment_terms: 'due_on_receipt',
      signed_copy: await committedFile(verify, rep.id),
    }, { as: rep.token })).id);
    const [product] = await verify.seed('crm_product', [{ name: `Quote widget ${k}`, list_price: 1_500, is_active: true }]);
    await verify.hooks.run('crm_quote_line_item', 'insert', { crm_quote: quote, crm_product: product!.id, quantity: 4, unit_price: 750 }, { as: rep.token });
    await systemUpdate(verify, 'crm_quote', { id: quote, discount_approval_status: 'approved', approved_discount: 50 });
    const o = await draftOrder(acc, { crm_contract: c, crm_quote: quote });
    await verify.seed('crm_sales_order_line', [{ crm_sales_order: o, crm_product: product!.id, quantity: 4, unit_price: 750, discount: 0 }]);
    expect(await total(o)).toBe(Number((await row('crm_quote', quote)).total_price));
    expect((await confirm(o)).status).toBe(200);
    expect((await order(o)).status).toBe('confirmed');
  });
});

describe('over the quota, or an agreement total of 0 (#3091)', () => {
  it('agreement 2,000,000 with 1,500,000 ordered, a new 600,000 order: both levels by the cumulative 2,100,000', async () => {
    const acc = await account();
    const c = await contractOn(acc, 'framework', 2_000_000);
    await activateContract(verify, c, rep.id);
    await draftOrder(acc, { crm_contract: c, subtotal: 1_500_000, status: 'confirmed' });
    await settle(async () => expect(Number((await row('crm_contract', c)).order_amount)).toBe(1_500_000));
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 300_000, 2, 0);
    await confirm(o);
    const submitted = await order(o);
    expect(submitted.status).toBe('in_approval');
    expect(submitted.approval_reason).toEqual(['over_quota', 'large_amount']);
    expect(Number(submitted.approval_amount)).toBe(2_100_000);
    await approve(manager, 'crm_sales_order', o);
    await approve(director, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
  });

  it('over the quota under 500,000 cumulative: the manager alone', async () => {
    const acc = await account();
    const c = await contractOn(acc, 'framework', 100_000);
    await activateContract(verify, c, rep.id);
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 75_000, 2, 0);
    await confirm(o);
    expect((await order(o)).approval_reason).toEqual(['over_quota']);
    await approve(manager, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
  });

  it('an agreement total of 0: approved, by this order\'s amount', async () => {
    const acc = await account();
    const c = await contractOn(acc, 'framework', 0);
    await activateContract(verify, c, rep.id);
    const o = await draftOrder(acc, { crm_contract: c });
    await line(o, 10_000, 1, 0);
    await confirm(o);
    const submitted = await order(o);
    expect(submitted.approval_reason).toEqual(['no_ceiling']);
    expect(Number(submitted.approval_amount)).toBe(10_000);
    await approve(manager, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
  });
});

describe('a framework agreement drafted from the order (#3091)', () => {
  it('2,000,000 drafted from a 600,000 draft order: the reminder shows; once the agreement is approved, the order confirms directly', async () => {
    const acc = await account();
    const o = await draftOrder(acc);
    await line(o, 300_000, 2, 0);
    const run = await draftContractFromOrder(verify, o, rep.token, 'framework');
    expect(JSON.stringify(run)).toContain('enter the total agreed for the whole framework agreement');
    const c = String((await order(o)).crm_contract);
    expect(Number((await row('crm_contract', c)).contract_value)).toBe(600_000);
    // A drafted contract names no billing frequency (hotcrm#2947); the rep picks one.
    await systemUpdate(verify, 'crm_contract', { id: c, billing_frequency: 'monthly' });

    // Not approved yet: the order waits for it.
    const early = await confirm(o);
    expect(early.status, JSON.stringify(early.body)).toBe(403);
    expect(early.body.error).toContain('framework agreement drafted from it, which is not approved yet');

    // Submitted at the order's amount: a reminder, not a block.
    const same = await send(rep, 'PATCH', `data/crm_contract/${c}`, { status: 'in_approval' });
    expect(same.status, JSON.stringify(same.body)).toBe(200);
    expect(JSON.stringify(same.body)).toContain('framework_total_equals_source_order');
    await send(rep, 'POST', `approvals/requests/${(await step('crm_contract', c)).id}/recall`, { comment: 'Set the total.' });
    await settle(async () => expect((await row('crm_contract', c)).status).toBe('draft'));

    expect((await send(rep, 'PATCH', `data/crm_contract/${c}`, { contract_value: 2_000_000 })).status).toBe(200);
    const submit = await send(rep, 'PATCH', `data/crm_contract/${c}`, { status: 'in_approval' });
    expect(submit.status, JSON.stringify(submit.body)).toBe(200);
    expect(JSON.stringify(submit.body)).not.toContain('framework_total_equals_source_order');
    const contract = await row('crm_contract', c);
    expect(Number(contract.source_order_amount)).toBe(600_000);
    expect(Number(contract.source_order_discount)).toBe(0);
    await approve(manager, 'crm_contract', c);
    await approve(director, 'crm_contract', c);
    await settle(async () => expect((await row('crm_contract', c)).status).toBe('pending_signature'));

    const res = await confirm(o);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await order(o)).status).toBe('confirmed');
    expect(await pending('crm_sales_order', o)).toBeUndefined();
  });

  it('changed after the agreement was approved, the order is judged again', async () => {
    const acc = await account();
    const o = await draftOrder(acc);
    await line(o, 300_000, 2, 0);
    await draftContractFromOrder(verify, o, rep.token, 'framework');
    const c = String((await order(o)).crm_contract);
    await systemUpdate(verify, 'crm_contract', { id: c, contract_value: 5_000_000, billing_frequency: 'monthly' });
    expect((await send(rep, 'PATCH', `data/crm_contract/${c}`, { status: 'in_approval' })).status).toBe(200);
    await approve(manager, 'crm_contract', c);
    await approve(director, 'crm_contract', c);
    await settle(async () => expect((await row('crm_contract', c)).status).toBe('pending_signature'));

    await line(o, 100_000, 1, 0);
    await confirm(o);
    const submitted = await order(o);
    expect(submitted.status).toBe('in_approval');
    expect(submitted.approval_reason).toEqual(['large_amount']);
  });
});

describe('an order contract added after the order was approved (#3091)', () => {
  it('not higher than the approved amount: a sales manager alone approves the contract', async () => {
    const acc = await account();
    const o = await draftOrder(acc, { subtotal: 600_000 });
    expect((await send(rep, 'PATCH', `data/crm_sales_order/${o}`, { status: 'in_approval' })).status).toBe(200);
    await approve(manager, 'crm_sales_order', o);
    await approve(director, 'crm_sales_order', o);
    await settle(async () => expect((await order(o)).status).toBe('confirmed'));
    expect(Number((await order(o)).approved_amount)).toBe(600_000);

    await draftContractFromOrder(verify, o, rep.token, 'order');
    const c = String((await order(o)).crm_contract);
    await systemUpdate(verify, 'crm_contract', { id: c, billing_frequency: 'monthly' });
    expect((await send(rep, 'PATCH', `data/crm_contract/${c}`, { status: 'in_approval' })).status).toBe(200);
    await approve(manager, 'crm_contract', c);
    await settle(async () => expect((await row('crm_contract', c)).status).toBe('pending_signature'));
  });
});

describe('deleting the quote, opportunity or contact an order under a contract came from (#3107)', () => {
  // The links are `set_null` and the maintainer ruled the delete works in every
  // state (the ruling on #720 for contacts): the order stays, its link empties.
  const SOURCES = ['crm_quote', 'crm_opportunity', 'crm_contact'] as const;
  /** An order under an Activated framework agreement, which names another contact, with its three sources. */
  const sourced = async (): Promise<{ id: string; contract: string } & Record<(typeof SOURCES)[number], string>> => {
    const acc = await account();
    const contract = await contractOn(acc, 'framework', 5_000_000);
    await activateContract(verify, contract, rep.id);
    const under = { crm_account: acc.id, owner_id: rep.id };
    const [contact] = await verify.seed('crm_contact', [{ first_name: 'Gone', last_name: `Frame ${++k}`, ...under }]);
    const [opportunity] = await verify.seed('crm_opportunity', [{ name: `Frame deal ${k}`, stage: 'prospecting', close_date: '2030-01-01', amount: 1_000, ...under }]);
    const [quote] = await verify.seed('crm_quote', [{
      name: `Frame quote ${k}`, crm_contact: acc.contact, quote_date: '2027-01-01', expiration_date: '2030-12-31', payment_terms: 'net_30', ...under,
    }]);
    const links = { crm_quote: String(quote!.id), crm_opportunity: String(opportunity!.id), crm_contact: String(contact!.id) };
    return { id: await draftOrder(acc, { crm_contract: contract, subtotal: 1_000, ...links }), contract, ...links };
  };
  const remove = (who: Person, object: string, id: string) => verify.apiAs(who.token, 'DELETE', `/data/${object}/${id}`);

  it.each([
    ['Draft', []],
    ['Confirmed', ['confirmed']],
    ['Completed', ['confirmed', 'completed']],
    ['Cancelled', ['cancelled']],
  ] as const)('%s: a sales manager deletes each, and the order stays with the link empty', async (_status, moves) => {
    const o = await sourced();
    for (const status of moves) await systemUpdate(verify, 'crm_sales_order', { id: o.id, status, ...(status === 'cancelled' ? { cancel_reason: 'Cancelled in test.' } : {}) });
    for (const source of SOURCES) {
      const res = await remove(manager, source, o[source]);
      expect(res.status, `${source}: ${await res.text()}`).toBe(200);
    }
    expect(await order(o.id)).toMatchObject({
      status: moves.at(-1) ?? 'draft', crm_contract: o.contract, crm_quote: null, crm_opportunity: null, crm_contact: null,
    });
  });

  it('In Approval: the order is locked, so each delete is refused and the links stay', async () => {
    const o = await sourced();
    // An order with no lines has no standard price to judge, so Confirm submits it.
    expect((await confirm(o.id)).status).toBe(200);
    await step('crm_sales_order', o.id);
    for (const source of SOURCES) {
      const res = await remove(manager, source, o[source]);
      const text = await res.text();
      expect(res.status, `${source}: ${text}`).toBe(409);
      expect(JSON.parse(text).code).toBe('RECORD_LOCKED');
    }
    expect(await order(o.id)).toMatchObject({ status: 'in_approval', crm_quote: o.crm_quote, crm_opportunity: o.crm_opportunity, crm_contact: o.crm_contact });
  });
});
