// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ExpressionEngine } from '@objectstack/formula';
import { ChangeContractAction, ChangeOrderContractAction } from '../src/sales/actions/contract.actions';
import { Contract } from '../src/sales/objects/contract.object';
import { ContractViews } from '../src/sales/views/contract.view';
import {
  hotcrmStack, signUpPerson, committedFile, systemUpdate, draftContractFromOrder, type Person,
} from './helpers/verify-stack';
import { dialogOffers } from './helpers/record-dialog';

type Rec = Record<string, any>;

/**
 * The contract's form, an order contract's value and Change (hotcrm#2804, hook
 * `contract_form_and_change`,
 * maintainer ruling 2026-11-26), against a booted stack.
 *
 *  1. Draft Contract on an order drafts an ORDER contract naming its order,
 *     at the order's tax-inclusive total; a person cannot type its value, and
 *     while it is a draft it follows the order.
 *  2. Once activated the value, the end date and the payment terms are locked:
 *     a direct write is refused by name, the order's later change only shows
 *     Differs from the Order Amount, and Change makes a change order
 *     (hotcrm#3093) — approved, then applied with its supplementary agreement
 *     (`contract-change-approval.test.ts`), as the system, recorded in the
 *     history. A person's write of the change inputs, the old door, is refused.
 *  3. On an order contract Change offers no value, only Take Order Amount; a
 *     framework contract may be given a new value. The status stays Activated.
 *  4. A contract saved before the form existed takes its form by the backfill
 *     rule on its next write, and keeps its value.
 */

let verify: VerifyStack;
let manager: Person;
let rep: Person;
beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@contract-form-change.test', {
    name: 'Form Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  rep = await signUpPerson(verify, 'rep@contract-form-change.test', {
    name: 'Form Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
}, 120_000);

const as = (who: Person) => ({ as: who.token });
const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const refusal = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);
/** The ADR-0112 envelope: code and status, never the throw alone. */
const expectRefused = (err: Rec | null, code: string, status: number) => {
  expect(err, `the write was accepted; expected ${code}`).toBeTruthy();
  expect(err!.code).toBe(code);
  expect(err!.status ?? err!.statusCode).toBe(status);
};

let k = 0;
/** An account and contact of the rep's. */
const parties = async (): Promise<{ account: string; contact: string }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Form Co ${++k}`, type: 'prospect', owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Fay', last_name: `Form ${k}`, email: `fay${k}@contract-form-change.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  return { account: String(account!.id), contact: String(contact!.id) };
};

/** A draft order of the rep's: subtotal 1 000, tax 100 → total 1 100. */
const draftOrder = async (): Promise<Rec> => {
  const { account, contact } = await parties();
  return (await verify.hooks.run('crm_sales_order', 'insert', {
    name: `Form order ${k}`, crm_account: account, crm_contact: contact, subtotal: 1_000, tax: 100,
  }, as(rep))) as Rec;
};

/** Draft Contract on `orderId`, as the rep, through the flow door the action uses; the drafted contract. */
const draftFrom = async (orderId: string): Promise<Rec> => {
  await draftContractFromOrder(verify, orderId, rep.token);
  const order = await stored('crm_sales_order', orderId);
  expect(order.crm_contract, 'Draft Contract named no contract on the order').toBeTruthy();
  return stored('crm_contract', String(order.crm_contract));
};

/**
 * Take `id` from draft to activated, as the manager, with a Billing Frequency
 * (hotcrm#2966) and the signed copy. The approval between is not this file's
 * subject (`contract-approval.test.ts` drives it): its outcome, Pending
 * Signature, is written at the driver, and the manager's upload of the signed
 * copy activates the contract (hotcrm#3086).
 */
const activate = async (id: string): Promise<void> => {
  await verify.hooks.run('crm_contract', 'update', { id, billing_frequency: 'monthly' }, as(manager));
  const ql = verify.kernel.getService<Rec>('objectql');
  await (ql.getDriverForObject('crm_contract') as Rec).update('crm_contract', id, { status: 'pending_signature' });
  await verify.hooks.run('crm_contract', 'update', {
    id, signed_copy: await committedFile(verify, manager.id),
  }, as(manager));
  expect((await stored('crm_contract', id)).status).toBe('activated');
};

/** A framework contract, activated, at 12 000 over 2026. */
const activeFramework = async (): Promise<Rec> => {
  const { account, contact } = await parties();
  const [c] = await verify.seed('crm_contract', [{
    name: `Framework ${k}`, crm_account: account, crm_contact: contact, contract_form: 'framework', contract_value: 12_000,
    start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, payment_terms: 'net_30',
    status: 'activated', owner_id: manager.id, signed_copy: await committedFile(verify, manager.id),
  }]);
  return c!;
};

/** Run Change on `id` as the manager, through the action door the console posts to. */
const change = (action: string, id: string, params: Rec, who: Person = manager) =>
  verify.actions.run('crm_contract', action, { as: who.token, recordId: id, params });

/** The change orders under contract `id`. */
const changeOrders = (id: string): Promise<Rec[]> => verify.rows('crm_contract_change', { crm_contract: id });

/**
 * What an applied change order writes on its contract (`contract_change_effect`,
 * `runAs: 'system'`): its reason, its agreement and the change inputs, as the
 * system. The approval before it is `contract-change-approval.test.ts`'s
 * subject; this file pins what `contract_form_and_change` does with the write.
 */
const applied = (doc: Rec) => systemUpdate(verify, 'crm_contract', doc);

/** Each field's latest tracked change on `id`: { old, new } from the history. */
const lastTracked = async (id: string, field: string): Promise<{ old: unknown; new: unknown } | undefined> => {
  const entries = (await verify.rows('sys_activity', { object_name: 'crm_contract', record_id: id }))
    .map((r: Rec) => ({ at: String(r.timestamp), meta: typeof r.metadata === 'string' ? JSON.parse(r.metadata) : r.metadata }))
    .filter((e) => e.meta?.new && field in e.meta.new)
    .sort((x, y) => y.at.localeCompare(x.at));
  const top = entries[0];
  return top ? { old: top.meta.old?.[field], new: top.meta.new[field] } : undefined;
};

describe('Draft Contract drafts an order contract (hotcrm#2804 item 2)', () => {
  let order: Rec;
  let contract: Rec;
  beforeAll(async () => {
    order = await draftOrder();
    contract = await draftFrom(String(order.id));
  }, 60_000);

  it('is an order contract naming its order, at the order\'s tax-inclusive total', async () => {
    expect(Number(order.total_price)).toBe(1_100);
    expect(contract.contract_form).toBe('order');
    expect(contract.crm_sales_order).toBe(order.id);
    expect(Number(contract.contract_value)).toBe(1_100);
    // The order is a Draft: the order contract follows its linked order amount
    // (every order but Cancelled), which the Order Amount shows on an order
    // contract (hotcrm#2806).
    await vi.waitFor(async () => expect(Number((await stored('crm_contract', contract.id)).linked_order_amount)).toBe(1_100),
      { timeout: 10_000, interval: 50 });
  });

  it('refuses a person who types its value, and keeps the value', async () => {
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', { id: contract.id, contract_value: 5 }, as(manager))), 'RECORD_LOCKED', 409);
    expect(Number((await stored('crm_contract', contract.id)).contract_value)).toBe(1_100);
  });

  it('follows the order while it is a draft', async () => {
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, tax: 250 }, as(rep));
    await vi.waitFor(async () => {
      const c = await stored('crm_contract', contract.id);
      expect(Number(c.linked_order_amount)).toBe(1_250);
      expect(Number(c.contract_value)).toBe(1_250);
    }, { timeout: 10_000, interval: 50 });
  });

  it('refuses a person who makes an order contract by hand, or moves one to another form', async () => {
    const { account, contact } = await parties();
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'insert', {
      name: 'By hand', crm_account: account, crm_contact: contact, contract_form: 'order', contract_value: 1,
      start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
    }, as(manager))), 'FORBIDDEN', 403);
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', { id: contract.id, contract_form: 'framework' }, as(manager))), 'RECORD_LOCKED', 409);
    expect((await stored('crm_contract', contract.id)).contract_form).toBe('order');
  });
});

describe('contract_form_and_change — an activated order contract: locked, a sign when the order moves, Change from the order (items 2, 5)', () => {
  let order: Rec;
  let contract: Rec;
  beforeAll(async () => {
    order = await draftOrder();
    contract = await draftFrom(String(order.id));
    await activate(String(contract.id));
    // The order's amount changes after activation.
    await verify.hooks.run('crm_sales_order', 'update', { id: order.id, tax: 300 }, as(rep));
    await vi.waitFor(async () => expect(Number((await stored('crm_contract', contract.id)).linked_order_amount)).toBe(1_300),
      { timeout: 10_000, interval: 50 });
  }, 90_000);

  it('keeps the signed value when the order changes, and says it differs', async () => {
    const c = await stored('crm_contract', contract.id);
    expect(Number(c.contract_value)).toBe(1_100);
    const differs = ExpressionEngine.evaluate((Contract.fields.order_amount_differs as Rec).expression, { record: c } as never);
    expect(differs).toMatchObject({ ok: true, value: true });
    const agrees = ExpressionEngine.evaluate((Contract.fields.order_amount_differs as Rec).expression, { record: { ...c, contract_value: 1_300 } } as never);
    expect(agrees).toMatchObject({ ok: true, value: null });
  });

  it('refuses a direct write to the end date or the payment terms, by name', async () => {
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', { id: contract.id, end_date: '2030-01-01' }, as(manager))), 'RECORD_LOCKED', 409);
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', { id: contract.id, payment_terms: 'net_60' }, as(manager))), 'RECORD_LOCKED', 409);
  });

  it('refuses a person who writes the change inputs, the old door, and changes nothing (hotcrm#3093)', async () => {
    const err = await refusal(verify.hooks.run('crm_contract', 'update', {
      id: contract.id, change_reason: 'New price list', change_amendment: await committedFile(verify, manager.id), change_from_order: true,
    }, as(manager)));
    expectRefused(err, 'FORBIDDEN', 403);
    expect(String(err!.message)).toMatch(/A contract's change inputs are written only by an applied change order\./);
    expect(Number((await stored('crm_contract', contract.id)).contract_value)).toBe(1_100);
  });

  it('refuses a typed value on an order contract', async () => {
    // Not one of the order contract's params at all …
    expectRefused(await refusal(change('change_order_contract', contract.id, { reason: 'Typed', new_value: 9 })), 'VALIDATION_ERROR', 400);
    // … and refused on the change order when written past the dialog.
    expectRefused(await refusal(verify.hooks.run('crm_contract_change', 'insert', {
      crm_contract: contract.id, reason: 'Typed', new_value: 9,
    }, as(manager))), 'VALIDATION_FAILED', 400);
    expect(await changeOrders(contract.id)).toEqual([]);
  });

  it('makes a change order taking the order\'s amount on Take Order Amount, and the contract keeps its value', async () => {
    await change('change_order_contract', contract.id, { reason: 'Order re-quoted', from_order: true });
    const [order] = await changeOrders(contract.id);
    expect(order, 'Change made no change order').toBeTruthy();
    expect(order).toMatchObject({ status: 'in_approval', from_order: true, contract_form: 'order', submitted_by: manager.id, reason: 'Order re-quoted' });
    expect([Number(order!.old_value), Number(order!.new_value)]).toEqual([1_100, 1_300]);
    const c = await stored('crm_contract', contract.id);
    expect(Number(c.contract_value)).toBe(1_100);
    expect(c.status).toBe('activated');
  });

  it('takes the order\'s amount when the change order is applied, stays Activated, and records before and after', async () => {
    await applied({ id: contract.id, change_reason: 'Order re-quoted', change_amendment: await committedFile(verify, manager.id), change_from_order: true });
    const c = await stored('crm_contract', contract.id);
    expect(Number(c.contract_value)).toBe(1_300);
    expect(c.status).toBe('activated');
    expect(c.change_reason).toBe('Order re-quoted');
    expect(c.change_from_order ?? false).toBe(false);
    const tracked = await lastTracked(contract.id, 'contract_value');
    expect(tracked && Number(tracked.old)).toBe(1_100);
    expect(tracked && Number(tracked.new)).toBe(1_300);
  });
});

describe('Change on a framework contract (item 5, hotcrm#3093)', () => {
  it('makes a change order In Approval as the person who clicks it, and the contract keeps its values', async () => {
    const c = await activeFramework();
    await change('change_contract', c.id, { reason: 'Scope extended', new_value: 18_000, new_end_date: '2027-07-01', new_payment_terms: 'net_60' });
    const [order] = await changeOrders(c.id);
    expect(order, 'Change made no change order').toBeTruthy();
    expect(order).toMatchObject({
      status: 'in_approval', submitted_by: manager.id, contract_form: 'framework', reason: 'Scope extended',
      old_end_date: '2027-01-01', new_end_date: '2027-07-01', old_payment_terms: 'net_30', new_payment_terms: 'net_60',
    });
    expect([Number(order!.old_value), Number(order!.new_value), Number(order!.approval_amount)]).toEqual([12_000, 18_000, 18_000]);
    const row = await stored('crm_contract', c.id);
    expect({ value: Number(row.contract_value), end: row.end_date, terms: row.payment_terms, status: row.status })
      .toEqual({ value: 12_000, end: '2027-01-01', terms: 'net_30', status: 'activated' });
  });

  it('is offered to the owning rep, whose change order it makes (it takes over the position limit of hotcrm#3087)', async () => {
    const c = await activeFramework();
    await systemUpdate(verify, 'crm_contract', { id: c.id, owner_id: rep.id });
    await change('change_contract', c.id, { reason: 'Rep asks', new_payment_terms: 'net_60' }, rep);
    const [order] = await changeOrders(c.id);
    expect(order).toMatchObject({ status: 'in_approval', submitted_by: rep.id });
    expect((await stored('crm_contract', c.id)).payment_terms).toBe('net_30');
  });

  it('refuses a person who writes the change inputs, administrators included, and moves nothing', async () => {
    const c = await activeFramework();
    const admin = await verify.signIn();
    // The administrator's write carries no agreement: a file is referenced
    // only by a person who may open it, which the manager's upload is not.
    for (const [token, doc] of [
      [manager.token, { change_amendment: await committedFile(verify, manager.id) }],
      [admin, {}],
    ] as const) {
      const err = await refusal(verify.hooks.run('crm_contract', 'update', {
        id: c.id, change_reason: 'Scope extended', change_new_value: 18_000, ...doc,
      }, { as: token }));
      expectRefused(err, 'FORBIDDEN', 403);
      expect(String(err!.message)).toMatch(/A contract's change inputs are written only by an applied change order\./);
    }
    // An input alone, with no reason, is the same door.
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', { id: c.id, change_new_end_date: '2030-01-01' }, as(manager))), 'FORBIDDEN', 403);
    const row = await stored('crm_contract', c.id);
    expect({ value: Number(row.contract_value), end: row.end_date }).toEqual({ value: 12_000, end: '2027-01-01' });
    expect(await changeOrders(c.id)).toEqual([]);
  });

  it('moves the value, the end date and the payment terms when applied, re-counts the term, and clears its inputs', async () => {
    const c = await activeFramework();
    await applied({
      id: c.id, change_reason: 'Scope extended', change_amendment: await committedFile(verify, manager.id),
      change_new_value: 18_000, change_new_end_date: '2027-07-01', change_new_payment_terms: 'net_60',
    });
    const row = await stored('crm_contract', c.id);
    expect(Number(row.contract_value)).toBe(18_000);
    expect(row.end_date).toBe('2027-07-01');
    expect(row.payment_terms).toBe('net_60');
    expect(row.contract_term_months).toBe(18);
    expect(row.status).toBe('activated');
    expect(row.change_new_value ?? null).toBeNull();
    expect(row.change_new_end_date ?? null).toBeNull();
    expect(row.change_new_payment_terms ?? null).toBeNull();
    expect((await lastTracked(c.id, 'end_date'))?.old).toBe('2027-01-01');
  });

  it('refuses a change without a reason, at the dialog\'s door and on the apply', async () => {
    const c = await activeFramework();
    expectRefused(await refusal(change('change_contract', c.id, { new_value: 1 })), 'VALIDATION_ERROR', 400);
    expectRefused(await refusal(applied({
      id: c.id, change_amendment: await committedFile(verify, manager.id), change_new_value: 1,
    })), 'VALIDATION_FAILED', 400);
    expect(Number((await stored('crm_contract', c.id)).contract_value)).toBe(12_000);
    expect(await changeOrders(c.id)).toEqual([]);
  });

  // The reason and the agreement are `uiReadonly` (#2820, kept by the
  // maintainer's ruling of 2026-11-28, comment 7241041044): no Edit dialog or
  // inline edit offers them. `uiReadonly` locks the console's editing surfaces
  // only, so the apply's system write still lands and the record keeps it.
  it('keeps the reason and the agreement off every editing surface, and records what the apply writes', async () => {
    for (const f of ['change_reason', 'change_amendment']) {
      const def = (Contract.fields as Rec)[f];
      expect(def.uiReadonly, `${f} is offered for typing again`).toBe(true);
      expect(def.readonly, `${f}: readonly would strip the apply's write`).not.toBe(true);
      expect(dialogOffers(f, def, 'edit')).toBe(false);
    }
    const c = await activeFramework();
    const amendment = await committedFile(verify, manager.id);
    await applied({ id: c.id, change_reason: 'Price indexation', change_amendment: amendment, change_new_value: 12_600 });
    const row = await stored('crm_contract', c.id);
    expect(Number(row.contract_value)).toBe(12_600);
    expect(row.change_reason).toBe('Price indexation');
    expect(JSON.stringify(row.change_amendment), 'the agreement the apply wrote').toContain(amendment);
    expect((await lastTracked(c.id, 'change_reason'))?.new).toBe('Price indexation');
  });

  // hotcrm#2831 item 3: a new End Date before the Start Date is refused by
  // that fact, not by the term count's negative months, and nothing moves.
  it('refuses a new End Date before the Start Date when applied, saying so', async () => {
    const c = await activeFramework();
    const err = await refusal(applied({
      id: c.id, change_reason: 'Shortened', change_amendment: await committedFile(verify, manager.id), change_new_end_date: '2025-12-31',
    }));
    expect(err, 'the change was accepted').toBeTruthy();
    expect(String(err!.message)).toContain('The End Date (2025-12-31) is before the Start Date (2026-01-01).');
    expect(String(err!.message)).not.toMatch(/does not match date range/);
    expect((await stored('crm_contract', c.id)).end_date).toBe('2027-01-01');
  });

  it('refuses the apply on a contract that is not activated', async () => {
    const c = await activeFramework();
    // At the driver: only an approved termination ends an Activated contract (hotcrm#3279).
    await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_contract').update('crm_contract', c.id, { status: 'terminated' });
    const err = await refusal(applied({
      id: c.id, change_reason: 'Late', change_amendment: await committedFile(verify, manager.id), change_new_value: 1,
    }));
    expectRefused(err, 'VALIDATION_FAILED', 400);
    expect(String(err!.message)).toMatch(/A change order applies only to an activated contract/);
  });
});

describe('the write that activates a contract is not a Change (hotcrm#2947 item 4)', () => {
  /** A framework contract Pending Signature (hotcrm#3086), ready to activate but for the signed copy. */
  const inReview = async (): Promise<Rec> => {
    const { account, contact } = await parties();
    const [c] = await verify.seed('crm_contract', [{
      name: `Review ${k}`, crm_account: account, crm_contact: contact, contract_form: 'framework', contract_value: 9_000,
      start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, payment_terms: 'net_30',
      status: 'pending_signature', owner_id: manager.id, billing_frequency: 'monthly',
    }]);
    return c!;
  };

  it('activates although the save carries the staging fields, as a whole-record save would, and changes nothing through them', async () => {
    const c = await inReview();
    // A reason recorded earlier stays the contract's reason. Written at the
    // driver, past the hooks: a write carrying a reason is a Change, which a
    // contract in review is refused.
    const ql = verify.kernel.getService<Rec>('objectql');
    await (ql.getDriverForObject('crm_contract') as Rec).update('crm_contract', c.id, { change_reason: 'Stored reason' });
    expect((await stored('crm_contract', c.id)).change_reason, 'fixture: the stored reason').toBe('Stored reason');
    // What a form that sends the whole record could carry: the hidden
    // staging fields with a value in them (a picklist default on the New
    // Payment Terms, a typed New Contract Value) and a reason and an
    // amendment that differ from the stored ones. Before hotcrm#2947 this
    // save was refused with "Change applies only to an activated contract".
    await verify.hooks.run('crm_contract', 'update', {
      id: c.id, status: 'activated', signed_copy: await committedFile(verify, manager.id),
      change_new_value: 5_000, change_new_end_date: '2030-01-01', change_new_payment_terms: 'net_60', change_from_order: false,
      change_reason: 'Stale reason', change_amendment: await committedFile(verify, manager.id),
    }, as(manager));
    const row = await stored('crm_contract', c.id);
    expect(row.status).toBe('activated');
    expect({ value: Number(row.contract_value), end: row.end_date, terms: row.payment_terms })
      .toEqual({ value: 9_000, end: '2027-01-01', terms: 'net_30' });
    // Neither the reason nor the amendment the save carried is written: the
    // activation records no change.
    expect({
      value: row.change_new_value ?? null, end: row.change_new_end_date ?? null,
      terms: row.change_new_payment_terms ?? null, reason: row.change_reason ?? null, amendment: row.change_amendment ?? null,
    }).toEqual({ value: null, end: null, terms: null, reason: 'Stored reason', amendment: null });
  });

  it('still refuses a person\'s change inputs on a save that does not activate, and on an activated contract', async () => {
    const c = await inReview();
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', {
      id: c.id, change_new_value: 1, change_reason: 'Early', change_amendment: await committedFile(verify, manager.id),
    }, as(manager))), 'FORBIDDEN', 403);
    const active = await activeFramework();
    expectRefused(await refusal(verify.hooks.run('crm_contract', 'update', {
      id: active.id, change_new_value: 15_000,
    }, as(manager))), 'FORBIDDEN', 403);
    expect(Number((await stored('crm_contract', active.id)).contract_value)).toBe(12_000);
  });

  it('makes the four staging fields read-only on every console editing surface', () => {
    for (const f of ['change_new_value', 'change_new_end_date', 'change_new_payment_terms', 'change_from_order']) {
      expect((Contract.fields as Rec)[f].uiReadonly, f).toBe(true);
      expect(dialogOffers(f, (Contract.fields as Rec)[f], 'edit'), f).toBe(false);
    }
  });
});

describe('a drafted contract names no billing frequency (hotcrm#2947 item 2)', () => {
  it('leaves Billing Frequency empty, with no option default on the field', async () => {
    expect(((Contract.fields as Rec).billing_frequency.options as Rec[]).some((o) => o.default)).toBe(false);
    const order = await draftOrder();
    const c = await draftFrom(String(order.id));
    expect(c.billing_frequency ?? null).toBeNull();
    // The placeholders #1129 froze are still there.
    expect([c.contract_type, Number(c.contract_term_months)]).toEqual(['subscription', 12]);
  });
});

describe('the backfill rule (item 7)', () => {
  /** A contract as it was before the form: no form at all. */
  const formless = async (doc: Rec, own?: { account: string; contact: string }): Promise<Rec> => {
    const { account, contact } = own ?? await parties();
    const [c] = await verify.seed('crm_contract', [{
      name: `Old ${k}`, crm_account: account, crm_contact: contact, contract_value: 5_000,
      start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, status: 'draft', ...doc,
    }]);
    const ql = verify.kernel.getService<Rec>('objectql');
    await (ql.getDriverForObject('crm_contract') as Rec).update('crm_contract', c!.id, { contract_form: null });
    expect((await stored('crm_contract', c!.id)).contract_form ?? null, 'the fixture still has a form').toBeNull();
    return c!;
  };

  it('drafted and named by an order ⇒ order contract with that order, its value kept', async () => {
    const order = await draftOrder();
    const c = await formless({ automation_key: 'quote_acceptance', contract_value: 999 },
      { account: String(order.crm_account), contact: String(order.crm_contact) });
    // Linking the order rolls its amount onto the contract: that system write
    // is the contract's first, and backfills the form without correcting the
    // value.
    await systemUpdate(verify, 'crm_sales_order', { id: order.id, crm_contract: c.id });
    await verify.hooks.run('crm_contract', 'update', { id: c.id, description: 'Touched.' }, as(manager));
    const row = await stored('crm_contract', c.id);
    expect(row.contract_form).toBe('order');
    expect(row.crm_sales_order).toBe(order.id);
    expect(Number(row.contract_value)).toBe(999);
  });

  it('does not correct an old draft order contract when its Order Amount is first computed', async () => {
    const order = await draftOrder();
    const c = await draftFrom(String(order.id));
    // As a contract that predates the roll-up: no Order Amount yet, and a
    // value that differs from its order.
    const ql = verify.kernel.getService<Rec>('objectql');
    await (ql.getDriverForObject('crm_contract') as Rec).update('crm_contract', c.id, { linked_order_amount: null, contract_value: 500 });
    // The platform materialises it (`os migrate summary-nulls`), as the system.
    await systemUpdate(verify, 'crm_contract', { id: c.id, linked_order_amount: 1_100 });
    const row = await stored('crm_contract', c.id);
    expect(Number(row.linked_order_amount)).toBe(1_100);
    expect(Number(row.contract_value)).toBe(500);
  });

  it('no amount ⇒ other; the rest ⇒ framework', async () => {
    const none = await formless({ contract_value: 0 });
    const some = await formless({});
    for (const c of [none, some]) await systemUpdate(verify, 'crm_contract', { id: c.id, description: 'Touched.' });
    expect((await stored('crm_contract', none.id)).contract_form).toBe('other');
    expect((await stored('crm_contract', some.id)).contract_form).toBe('framework');
  });
});

describe('the metadata', () => {
  const offered = (action: Rec, record: Rec, positions: string[] = ['crm_sales_manager'], creates = true): boolean => {
    const result = ExpressionEngine.evaluate<boolean>(action.visible as never, {
      record, user: { id: manager.id, positions },
      permissions: {
        crm_contract: { allowRead: true, allowEdit: true },
        crm_contract_change: { allowRead: true, allowCreate: creates, allowEdit: creates },
      } as never,
    } as never);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    return (result as Rec).value === true;
  };

  it('offers each Change on activated contracts of its kind only', () => {
    const order = { status: 'activated', contract_form: 'order' };
    const framework = { status: 'activated', contract_form: 'framework' };
    expect([offered(ChangeOrderContractAction, order), offered(ChangeContractAction, order)]).toEqual([true, false]);
    expect([offered(ChangeOrderContractAction, framework), offered(ChangeContractAction, framework)]).toEqual([false, true]);
    expect(offered(ChangeContractAction, { status: 'draft', contract_form: 'framework' })).toBe(false);
    expect(offered(ChangeContractAction, {})).toBe(false);
  });

  // The people `contract_change_open` accepts a change order from (hotcrm#3093,
  // taking over the position limit of hotcrm#3087).
  it('offers Change to the owner, a sales manager or an administrator who may make change orders', () => {
    const mine = { status: 'activated', contract_form: 'framework', owner_id: manager.id };
    const theirs = { status: 'activated', contract_form: 'framework', owner_id: 'someone-else' };
    expect(offered(ChangeContractAction, mine, ['crm_sales_rep'])).toBe(true);
    expect(offered(ChangeContractAction, theirs, ['crm_sales_rep'])).toBe(false);
    expect(offered(ChangeContractAction, theirs, ['crm_sales_director'])).toBe(false);
    expect(offered(ChangeContractAction, theirs, ['crm_sales_manager'])).toBe(true);
    expect(offered(ChangeContractAction, theirs, ['org_admin'])).toBe(true);
    expect(offered(ChangeContractAction, mine, ['crm_sales_manager'], false)).toBe(false);
  });

  it('asks for the change order\'s own fields, and gives the order contract no value input, only Take Order Amount', () => {
    const names = (a: Rec) => (a.params as Rec[]).map((p) => p.field);
    expect(names(ChangeOrderContractAction)).toContain('from_order');
    expect(names(ChangeOrderContractAction)).not.toContain('new_value');
    expect(names(ChangeContractAction)).toContain('new_value');
    expect(names(ChangeContractAction)).not.toContain('from_order');
    for (const a of [ChangeContractAction, ChangeOrderContractAction]) {
      expect((a.params as Rec[]).every((p) => p.objectOverride === 'crm_contract_change'), a.name).toBe(true);
      expect((a.params as Rec[]).filter((p) => p.required).map((p) => p.field)).toEqual(['reason']);
      expect(a).toMatchObject({ type: 'api', method: 'POST', target: '/api/v1/data/crm_contract_change', recordIdParam: 'crm_contract' });
      expect(a.operation, `${a.name} writes the contract again`).toBeUndefined();
    }
  });

  it('keeps the history the ruling names, and asks for the form on the Edit dialog', () => {
    for (const f of ['contract_value', 'start_date', 'end_date', 'payment_terms', 'change_reason']) {
      expect((Contract.fields as Rec)[f].trackHistory, f).toBe(true);
    }
    // On 19 the Edit dialog follows the fields (#2820): the field must be one
    // a person may set there.
    expect((ContractViews as Rec).form, 'an internal contract form steers nothing on 19').toBeUndefined();
    expect(dialogOffers('contract_form', (Contract.fields as Rec).contract_form, 'edit')).toBe(true);
  });
});
