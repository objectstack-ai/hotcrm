// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { isApiOperationAllowed, resolveEffectiveApiMethods } from '@objectstack/spec/data';
import { BillingMilestone } from '../src/o2c/objects/billing_milestone.object';
import { Invoice } from '../src/o2c/objects/invoice.object';
import { Payment } from '../src/o2c/objects/payment.object';
import { CrmPositions } from '../src/sales/sharing/positions';
import { approveAccount, hotcrmStack, signUpPerson, insertOrderAs, type Person } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

type Rec = Record<string, any>;

/**
 * Add on the Order to Cash related tabs links what it picks (hotcrm#3002).
 *
 * The order page's Payment Plans, Invoices and Payments tabs and a payment
 * plan step's Payments tab offer Add, scoped to the account's rows not yet on
 * the order or step (`dependsOn`, pinned in `o2c-sales-order.test.ts` and
 * `o2c-collection-plan.test.ts`). The console sends the pick as ONE
 * `POST /api/v1/batch` of `{ object, action: 'update', id, data: { LINK: PARENT } }`
 * operations, which the REST layer refuses 405 unless the object allows
 * `bulk`; on ObjectStack 19.0.0 the console withholds Add on such an object.
 *
 * So the business fact is: that batch, sent as the people who use the tabs,
 * links the rows and the figures follow; a mismatch is refused and nothing
 * is linked; a rep, who reads invoices and payments, still writes none of
 * them; and a batch delete is the single delete's rule, row by row.
 */

const num = (v: unknown): number => Number(v ?? 0);

describe('the shape', () => {
  it.each([
    ['crm_billing_milestone', BillingMilestone],
    ['crm_invoice', Invoice],
    ['crm_payment', Payment],
  ] as const)('%s allows bulk together with update and delete, so the tab\'s Add and multi-select Delete are served', (_name, object) => {
    const effective = resolveEffectiveApiMethods(object.enable);
    for (const op of ['bulk', 'update', 'delete']) {
      expect(isApiOperationAllowed(effective, op as never), op).toBe(true);
    }
  });
});

describe('on the booted stack', () => {
  let verify: VerifyStack;
  let admin: string;
  let ar: Person;
  let rep: Person;
  let k = 0;

  // A confirmed order is created by the person and confirmed as its approval would (hotcrm#3090).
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
  let order: Rec;

  beforeAll(async () => {
    verify = await hotcrmStack();
    admin = await verify.signIn();
    ar = await signUpPerson(verify, 'ar@o2c-related-add-batch.test', {
      name: 'Batch AR', positions: ['crm_ar_accountant'],
      permissionSets: CrmPositions.find((c) => c.name === 'crm_ar_accountant')?.permissionSets ?? [],
    });
    rep = await signUpPerson(verify, 'rep@o2c-related-add-batch.test', {
      name: 'Batch Rep', positions: ['crm_sales_rep'],
      permissionSets: CrmPositions.find((c) => c.name === 'crm_sales_rep')?.permissionSets ?? [],
    });
    account = await insert('crm_account', { name: 'Batch Link Corp', type: 'customer', industry: 'technology' });
    await approveAccount(verify, account.id);
    order = await insert('crm_sales_order', {
      name: 'Batch Link Order', crm_account: account.id, status: 'confirmed', order_date: '2026-10-01', payment_terms: 'net_30',
    });
  }, 180_000);

  describe('Add on the order\'s Invoices and Payments tabs, as an AR accountant', () => {
    let invoices: Rec[];
    let payment: Rec;
    let before: Rec;

    beforeAll(async () => {
      invoices = [];
      for (const amount of [1_000, 2_000]) {
        invoices.push(await insert('crm_invoice', {
          ...INVOICE_KIND, invoice_number: `INV-ADD-${++k}`, crm_account: account.id, issue_date: '2026-10-05', due_date: '2026-11-05', amount,
        }, ar.token));
      }
      payment = await insert('crm_payment', { crm_account: account.id, payment_date: '2026-10-10', amount: 400 }, ar.token);
      before = await row('crm_sales_order', order.id);
      for (const r of [...invoices, payment]) expect(r.crm_sales_order ?? null, 'fixture: on no order yet').toBeNull();
    }, 120_000);

    it('links the picked invoices in one batch, and the order\'s Invoiced counts them', async () => {
      const res = await link(ar.token, 'crm_invoice', invoices.map((i) => i.id), { crm_sales_order: order.id });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      for (const i of invoices) expect(ref((await row('crm_invoice', i.id)).crm_sales_order)).toBe(order.id);
      const after = await row('crm_sales_order', order.id);
      expect(num(after.invoiced_amount) - num(before.invoiced_amount)).toBe(3_000);
    });

    it('links the picked payment, and the order\'s Received counts it', async () => {
      const res = await link(ar.token, 'crm_payment', [payment.id], { crm_sales_order: order.id });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(ref((await row('crm_payment', payment.id)).crm_sales_order)).toBe(order.id);
      const after = await row('crm_sales_order', order.id);
      expect(num(after.received_amount) - num(before.received_amount)).toBe(400);
    });
  });

  describe('Add on a payment plan step\'s Payments tab', () => {
    it('links the picked payment, and the step\'s Received counts it', async () => {
      const step = await insert('crm_billing_milestone', {
        name: `Batch step ${++k}`, crm_sales_order: order.id, planned_amount: 5_000, planned_date: '2026-12-01',
      });
      const pay = await insert('crm_payment', { crm_account: account.id, payment_date: '2026-10-12', amount: 700 }, ar.token);
      expect(pay.crm_billing_milestone ?? null, 'fixture: on no step yet').toBeNull();
      const res = await link(ar.token, 'crm_payment', [pay.id], { crm_billing_milestone: step.id });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(ref((await row('crm_payment', pay.id)).crm_billing_milestone)).toBe(step.id);
      expect(num((await row('crm_billing_milestone', step.id)).received_amount)).toBe(700);
    });
  });

  describe('Add on the order\'s Payment Plans tab', () => {
    it('links a step planned on the order\'s contract before the order, and the order\'s Planned counts it', async () => {
      const [acmeOrder] = await verify.rows('crm_sales_order', { name: 'Acme Annual Renewal 2025 Order' });
      expect(acmeOrder?.crm_contract, 'fixture: the seeded Acme order is under a contract').toBeTruthy();
      const step = await insert('crm_billing_milestone', {
        name: `Contract step ${++k}`, crm_contract: ref(acmeOrder!.crm_contract), planned_amount: 1_234, planned_date: '2026-12-01',
      });
      expect(step.crm_sales_order ?? null, 'fixture: on no order yet').toBeNull();
      const before = await row('crm_sales_order', acmeOrder!.id);
      const res = await link(admin, 'crm_billing_milestone', [step.id], { crm_sales_order: acmeOrder!.id });
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      expect(ref((await row('crm_billing_milestone', step.id)).crm_sales_order)).toBe(acmeOrder!.id);
      const after = await row('crm_sales_order', acmeOrder!.id);
      expect(num(after.planned_amount) - num(before.planned_amount)).toBe(1_234);
    });
  });

  describe('a pick the single save refuses is refused in the batch, and nothing is linked', () => {
    let acmeOrder: Rec;
    let foreign: Rec;
    let own: Rec;

    beforeAll(async () => {
      [acmeOrder] = await verify.rows('crm_sales_order', { name: 'Acme Annual Renewal 2025 Order' });
      const [wayne] = await verify.rows('crm_contract', { payment_terms: 'net_60' });
      foreign = await insert('crm_invoice', {
        ...INVOICE_KIND, invoice_number: `INV-OTHER-${++k}`, crm_contract: wayne!.id, issue_date: '2026-10-05', amount: 10,
      });
      own = await insert('crm_invoice', {
        ...INVOICE_KIND, invoice_number: `INV-OWN-${++k}`, crm_contract: ref(acmeOrder!.crm_contract), issue_date: '2026-10-05', amount: 10,
      });
    }, 120_000);

    it.each([
      ['en', 'is placed under another contract'],
      ['zh-CN', '归在另一份合同下'],
    ])('an order under another contract, in %s', async (locale, words) => {
      const res = await link(admin, 'crm_invoice', [own.id, foreign.id], { crm_sales_order: acmeOrder.id }, locale);
      expect(res.status, JSON.stringify(res.body)).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(res.body)).toContain(words);
      // Atomic: the invoice the order would have accepted is not linked either.
      expect((await row('crm_invoice', own.id)).crm_sales_order ?? null).toBeNull();
      expect((await row('crm_invoice', foreign.id)).crm_sales_order ?? null).toBeNull();
    });
  });

  describe('a sales rep, who reads invoices and payments', () => {
    let inv: Rec;
    let pay: Rec;

    beforeAll(async () => {
      inv = await insert('crm_invoice', {
        ...INVOICE_KIND, invoice_number: `INV-REP-${++k}`, crm_account: account.id, issue_date: '2026-10-05', due_date: '2026-11-05', amount: 10,
      }, ar.token);
      pay = await insert('crm_payment', { crm_account: account.id, payment_date: '2026-10-14', amount: 13 }, ar.token);
    });

    it('links no payment through the batch', async () => {
      const res = await link(rep.token, 'crm_payment', [pay.id], { crm_sales_order: order.id });
      expect(res.status, JSON.stringify(res.body)).toBe(403);
      expect(res.body.code).toBe('PERMISSION_DENIED');
      expect((await row('crm_payment', pay.id)).crm_sales_order ?? null).toBeNull();
    });

    it('links no invoice through the batch', async () => {
      const res = await link(rep.token, 'crm_invoice', [inv.id], { crm_sales_order: order.id });
      // Refused by the rep's permission set, not by the API method gate (405).
      expect(res.status, JSON.stringify(res.body)).toBe(403);
      expect(res.body.code).toBe('PERMISSION_DENIED');
      expect((await row('crm_invoice', inv.id)).crm_sales_order ?? null).toBeNull();
    });

    it('deletes no invoice through the batch, as no single delete either', async () => {
      const single = await verify.apiAs(rep.token, 'DELETE', `/data/crm_invoice/${inv.id}`);
      expect(single.status, await single.clone().text()).toBe(403);
      expect(((await single.json()) as Rec).code).toBe('PERMISSION_DENIED');
      const res = await verify.apiAs(rep.token, 'POST', '/batch', { operations: [{ object: 'crm_invoice', action: 'delete', id: inv.id }] });
      expect(res.status, await res.clone().text()).toBe(403);
      expect(((await res.json()) as Rec).code).toBe('PERMISSION_DENIED');
      expect(await row('crm_invoice', inv.id)).toBeTruthy();
    });
  });

  describe('multi-select Delete, as an AR accountant', () => {
    it('deletes the picked payments together, as one by one', async () => {
      const picked: Rec[] = [];
      for (const amount of [11, 12]) {
        picked.push(await insert('crm_payment', { crm_account: account.id, payment_date: '2026-10-15', amount }, ar.token));
      }
      const res = await verify.apiAs(ar.token, 'POST', '/batch', {
        operations: picked.map((p) => ({ object: 'crm_payment', action: 'delete', id: p.id })),
      });
      expect(res.status, await res.clone().text()).toBe(200);
      for (const p of picked) expect(await row('crm_payment', p.id)).toBeUndefined();
    });
  });
});
