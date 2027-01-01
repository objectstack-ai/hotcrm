// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { BillingMilestone } from '../src/o2c/objects/billing_milestone.object';
import { Payment } from '../src/o2c/objects/payment.object';
import { CrmPositions } from '../src/sales/sharing/positions';
import {
  activateContract, approveAccount, flowRuns, hotcrmStack, insertOrderAs, signUpPerson, type Person,
} from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * The contract page's Payment Plan and Payments tabs (hotcrm#3200).
 *
 * 1. Add on either tab listed every account's rows with no contract: the
 *    step's and the payment's contract lookups carried no `dependsOn`, which is
 *    what the console scopes a related tab's Add by (objectstack#36707), as the
 *    order lookups have since hotcrm#2753 and hotcrm#2909. Measured in the
 *    browser on HotCRM 7.2.0 (platform 19.0.0): a Customer B contract's Add
 *    listed seven of Customer A's steps.
 * 2. A step or payment of an order with no contract could still be put under
 *    a contract of the same account, so the contract counted a row whose order
 *    sits under no contract. The row stamp refused another account (`apart`)
 *    and an order under another contract (`order_contract`), not this.
 *    Measured on `main` at `137b337a` before the fix: Add's batch, and a New
 *    naming both, saved with 200.
 *
 * What holds now: the two lookups are scoped to the account; a save that
 * names the order or the contract and leaves the row under a contract its
 * order is not under is refused, in the reader's language; a row with no
 * order still links; the order's own contract still saves; the system path
 * that puts an order's rows under the order's contract later
 * (`sales_order_contract_fill`, hotcrm#2724) still fills them; and an edit
 * that names neither field passes on a row saved before the rule.
 */

describe('the shape', () => {
  it.each([
    ['crm_billing_milestone', BillingMilestone],
    ['crm_payment', Payment],
  ] as const)('%s: the contract lookup is scoped to the account, so the contract page\'s Add lists only that account\'s rows', (_name, object) => {
    const field = object.fields.crm_contract as Rec;
    expect(field.dependsOn).toEqual(['crm_account']);
    // Picking the contract still fills the account.
    expect(field.lookupAutofill).toContainEqual({ target: 'crm_account', source: 'crm_account', overwrite: true });
  });
});

/** The refusal's sentence in each shipped locale: why, and what to do. */
const OUTSIDE: Record<string, string> = {
  'en': 'is not placed under',
  'zh-CN': '没有归在',
  'ja-JP': 'に属していません',
  'es-ES': 'no está bajo',
};

describe('on the booted stack', () => {
  let verify: VerifyStack;
  let admin: string;
  let ar: Person;
  let rep: Person;
  let k = 0;

  const insert = (object: string, doc: Rec, as: string = admin): Promise<Rec> => object === 'crm_sales_order'
    ? insertOrderAs(verify, doc, as)
    : verify.hooks.run(object, 'insert', doc, { as });
  const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
  const ref = (v: unknown): string => String((v as Rec | null)?.id ?? v ?? '');
  /** What the related tab's Add sends: one atomic batch of link updates. */
  const link = async (token: string, object: string, ids: string[], data: Rec, locale = 'en') => {
    const res = await verify.raw('/api/v1/batch', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${token}`, 'accept-language': locale },
      body: JSON.stringify({ operations: ids.map((id) => ({ object, action: 'update', id, data })) }),
    });
    return { status: res.status, body: (await res.json()) as Rec };
  };

  let account: Rec;
  let contract: Rec;
  let onContract: Rec;
  let loose: Rec;

  beforeAll(async () => {
    verify = await hotcrmStack();
    admin = await verify.signIn();
    const permissionSets = (name: string): string[] => CrmPositions.find((c) => c.name === name)?.permissionSets ?? [];
    ar = await signUpPerson(verify, 'ar@o2c-contract-tab-scope.test', {
      name: 'Scope AR', positions: ['crm_ar_accountant'], permissionSets: permissionSets('crm_ar_accountant'),
    });
    rep = await signUpPerson(verify, 'rep@o2c-contract-tab-scope.test', {
      name: 'Scope Rep', positions: ['crm_sales_rep'], permissionSets: permissionSets('crm_sales_rep'),
    });
    account = await insert('crm_account', { name: 'Scope Corp', type: 'customer', industry: 'technology' }, rep.token);
    await approveAccount(verify, account.id);
    const contact = await insert('crm_contact', {
      first_name: 'Sam', last_name: 'Scope', email: 'sam@o2c-contract-tab-scope.test', crm_account: account.id,
    }, rep.token);
    contract = await insert('crm_contract', {
      crm_account: account.id, crm_contact: contact.id, status: 'draft', name: 'Scope Contract',
      contract_term_months: 12, start_date: '2026-01-01', end_date: '2026-12-31', contract_value: 50000, billing_frequency: 'monthly',
    }, rep.token);
    await activateContract(verify, String(contract.id), String(account.created_by));
    // The contract's own order, and an order of the same account under no contract.
    onContract = await insert('crm_sales_order', {
      name: 'Scope Order On Contract', crm_account: account.id, crm_contract: contract.id, status: 'confirmed', order_date: '2026-10-01',
    }, rep.token);
    loose = await insert('crm_sales_order', {
      name: 'Scope Order Loose', crm_account: account.id, status: 'confirmed', order_date: '2026-10-01',
    }, rep.token);
    expect(ref((await row('crm_sales_order', loose.id)).crm_contract), 'fixture: the second order is under no contract').toBe('');
  }, 180_000);

  describe('Add on the contract\'s Payment Plan tab, as a sales rep', () => {
    let looseStep: Rec;
    let freeStep: Rec;

    beforeAll(async () => {
      looseStep = await insert('crm_billing_milestone', {
        name: `Loose step ${++k}`, crm_sales_order: loose.id, planned_amount: 500, planned_date: '2026-11-01',
      }, rep.token);
      // A step needs an order or a contract, so the other row Add can list is
      // one of the contract's own order that carries no contract (saved before
      // the order went under it with the fill switched off, or before
      // hotcrm#2724). Put there beneath the engine.
      freeStep = await insert('crm_billing_milestone', {
        name: `Own step ${++k}`, crm_sales_order: onContract.id, planned_amount: 300, planned_date: '2026-11-01',
      }, rep.token);
      const ql = verify.kernel.getService<Rec>('objectql');
      await ql.getDriverForObject('crm_billing_milestone').update('crm_billing_milestone', freeStep.id, { crm_contract: null });
      for (const s of [looseStep, freeStep]) expect(ref((await row('crm_billing_milestone', s.id)).crm_contract), 'fixture: on no contract').toBe('');
    }, 120_000);

    it.each(Object.entries(OUTSIDE))('a step of an order under no contract is refused, in %s, and nothing is linked', async (locale, words) => {
      const res = await link(rep.token, 'crm_billing_milestone', [freeStep.id, looseStep.id], { crm_contract: contract.id }, locale);
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(res.body)).toContain(words);
      // Atomic: the step the contract would have accepted is not linked either.
      expect(ref((await row('crm_billing_milestone', looseStep.id)).crm_contract)).toBe('');
      expect(ref((await row('crm_billing_milestone', freeStep.id)).crm_contract)).toBe('');
    });

    it('the message names the order and the contract, and says what to do', async () => {
      const refused = verify.hooks.run('crm_billing_milestone', 'update', { id: looseStep.id, crm_contract: contract.id }, { as: rep.token });
      await expect(refused).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
      const message = String(await refused.catch((err: Rec) => err.userMessage));
      expect(message).toContain(String(loose.order_number ?? (await row('crm_sales_order', loose.id)).order_number));
      expect(message).toContain(String((await row('crm_contract', contract.id)).contract_number));
    });

    it('control: a step of the contract\'s own order links, and keeps the contract\'s account', async () => {
      const res = await link(rep.token, 'crm_billing_milestone', [freeStep.id], { crm_contract: contract.id });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      const r = await row('crm_billing_milestone', freeStep.id);
      expect(ref(r.crm_contract)).toBe(contract.id);
      expect(ref(r.crm_account)).toBe(account.id);
    });
  });

  describe('New on the contract\'s tabs, with an order picked', () => {
    it('a step naming the contract and an order under no contract is refused', async () => {
      const refused = insert('crm_billing_milestone', {
        name: `New loose ${++k}`, crm_contract: contract.id, crm_sales_order: loose.id, planned_amount: 100, planned_date: '2026-11-01',
      }, rep.token);
      await expect(refused).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
      expect(String(await refused.catch((err: Rec) => err.userMessage))).toContain(OUTSIDE.en);
    });

    it('control: a step naming the contract and the contract\'s own order saves', async () => {
      const s = await insert('crm_billing_milestone', {
        name: `New own ${++k}`, crm_contract: contract.id, crm_sales_order: onContract.id, planned_amount: 100, planned_date: '2026-11-01',
      }, rep.token);
      expect(ref((await row('crm_billing_milestone', s.id)).crm_contract)).toBe(contract.id);
    });

    it('a payment naming the contract and an order under no contract is refused, as the AR accountant', async () => {
      const refused = insert('crm_payment', {
        crm_contract: contract.id, crm_sales_order: loose.id, payment_date: '2026-10-10', amount: 10,
      }, ar.token);
      await expect(refused).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
      expect(String(await refused.catch((err: Rec) => err.userMessage))).toContain(OUTSIDE.en);
    });
  });

  describe('Add on the contract\'s Payments tab, as the AR accountant', () => {
    let loosePay: Rec;
    let freePay: Rec;

    beforeAll(async () => {
      loosePay = await insert('crm_payment', { crm_sales_order: loose.id, payment_date: '2026-10-10', amount: 40 }, ar.token);
      freePay = await insert('crm_payment', { crm_account: account.id, payment_date: '2026-10-11', amount: 30 }, ar.token);
    }, 120_000);

    it.each(Object.entries(OUTSIDE))('a payment of an order under no contract is refused, in %s', async (locale, words) => {
      const res = await link(ar.token, 'crm_payment', [loosePay.id], { crm_contract: contract.id }, locale);
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(res.body)).toContain(words);
      expect(ref((await row('crm_payment', loosePay.id)).crm_contract)).toBe('');
    });

    it('control: a payment on no order links', async () => {
      const res = await link(ar.token, 'crm_payment', [freePay.id], { crm_contract: contract.id });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(ref((await row('crm_payment', freePay.id)).crm_contract)).toBe(contract.id);
    });
  });

  describe('the paths that do not name the pair', () => {
    it('an edit that names neither the order nor the contract passes on a row saved before the rule', async () => {
      // The state a row saved before hotcrm#3200 can be in: under a contract,
      // its order under none. Put there beneath the engine, as no save can now.
      const s = await insert('crm_billing_milestone', {
        name: `Earlier ${++k}`, crm_contract: contract.id, planned_amount: 200, planned_date: '2026-11-01',
      }, rep.token);
      const ql = verify.kernel.getService<Rec>('objectql');
      await ql.getDriverForObject('crm_billing_milestone').update('crm_billing_milestone', s.id, { crm_sales_order: loose.id });
      await verify.hooks.run('crm_billing_milestone', 'update', { id: s.id, planned_amount: 250 }, { as: rep.token });
      const r = await row('crm_billing_milestone', s.id);
      expect(Number(r.planned_amount)).toBe(250);
      expect(ref(r.crm_contract)).toBe(contract.id);
    });

    it('the order put under the contract later: its step and payment take the contract (sales_order_contract_fill)', async () => {
      const order = await insert('crm_sales_order', {
        name: `Scope Order Later ${++k}`, crm_account: account.id, status: 'confirmed', order_date: '2026-10-01',
      }, rep.token);
      const s = await insert('crm_billing_milestone', {
        name: `Later step ${++k}`, crm_sales_order: order.id, planned_amount: 600, planned_date: '2026-11-01',
      }, rep.token);
      const p = await insert('crm_payment', { crm_sales_order: order.id, payment_date: '2026-10-12', amount: 60 }, ar.token);
      await verify.hooks.run('crm_sales_order', 'update', { id: order.id, crm_contract: contract.id }, { as: rep.token });
      await vi.waitFor(async () => expect(ref((await row('crm_payment', p.id)).crm_contract)).toBe(contract.id), { timeout: 15_000, interval: 100 });
      expect(ref((await row('crm_billing_milestone', s.id)).crm_contract)).toBe(contract.id);
      const [run] = await flowRuns(verify, 'sales_order_contract_fill', order.id);
      expect(run!.summary).toMatchObject({ failed: 0 });
    }, 60_000);
  });
});
