// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import { RecordPaymentAction } from '../src/o2c/actions/billing_milestone.actions';
import { BillingMilestoneRecordPaymentFlow } from '../src/o2c/flows/billing-milestone-record-payment.flow';
import { hotcrmStack, signUpPerson, today, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Record Payment on a payment plan step (hotcrm#2947, ruling 5A): a button on
 * the step that opens a payment form with the step, its order and its
 * contract filled in, for the people who may create payments. No permission
 * changes with it, and the payment names no invoice (hotcrm#2803, #2806).
 *
 *  - The action is registered on `crm_billing_milestone` and opens the flow.
 *  - The OFFER: its `visible`, evaluated with the effective object
 *    permissions the server publishes at `/auth/me/permissions` (the map the
 *    console evaluates `current_user.can(…)` against): finance and the
 *    administrator see it, sales does not.
 *  - The PREFILL and the write, as finance through the flow door the action
 *    uses: the form carries the step, its order and its contract and the
 *    amount still open; submitted, it records one payment naming all three.
 *  - A person who may not create payments is refused at the insert, as on
 *    any other New: the flow runs as the person.
 *  - A closed step is refused before the form, with nothing recorded
 *    (hotcrm#2966): its order Cancelled, or the step received in full. A
 *    step with no order skips the order read and still opens the form.
 */

let verify: VerifyStack;
let admin: string;
let finance: Person;
let order: Rec;
let step: Rec;
let k = 0;

const PERSONAS: Record<string, { positions: string[]; set: string }> = {
  finance: { positions: ['crm_ar_accountant'], set: 'ar_accountant' },
  rep: { positions: ['crm_sales_rep'], set: 'sales_rep' },
  manager: { positions: ['crm_sales_manager'], set: 'sales_manager' },
};
const who: Record<string, Person> = {};

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  for (const [name, p] of Object.entries(PERSONAS)) {
    who[name] = await signUpPerson(verify, `${name}@o2c-record-payment.test`, {
      name: `Record Payment ${name}`, positions: p.positions, permissionSets: [p.set],
    });
  }
  who.admin = { token: admin, id: String((await verify.contextFor(admin)).userId) };
  finance = who.finance!;
  // A seeded order under a contract, and a step of its plan written as the
  // administrator, with 200 already received on it.
  const orders = await verify.rows('crm_sales_order', {});
  order = orders.find((o: Rec) => o.crm_contract && o.status !== 'cancelled')!;
  expect(order, 'fixture: the seed holds an order under a contract').toBeTruthy();
  step = await verify.hooks.run('crm_billing_milestone', 'insert', {
    name: `Record payment step ${++k}`, crm_sales_order: order.id, planned_amount: 1_000, planned_date: '2026-12-01',
  }, { as: admin });
  await verify.hooks.run('crm_payment', 'insert', {
    crm_billing_milestone: step.id, payment_date: '2026-11-01', amount: 200,
  }, { as: admin });
  await vi.waitFor(async () => expect(Number((await verify.rows('crm_billing_milestone', { id: step.id }))[0]!.open_amount)).toBe(800),
    { timeout: 10_000, interval: 50 });
}, 180_000);

const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

const permissionsOf = async (persona: string): Promise<Rec> => {
  const res = await verify.apiAs(who[persona]!.token, 'GET', '/auth/me/permissions');
  expect(res.status, await res.clone().text()).toBe(200);
  const body: Rec = await res.json();
  return (body.data ?? body).objects;
};

const offered = async (persona: string): Promise<boolean> => {
  const result = ExpressionEngine.evaluate<boolean>(RecordPaymentAction.visible as never, {
    user: { id: who[persona]!.id, positions: PERSONAS[persona]?.positions ?? [] },
    record: step,
    permissions: (await permissionsOf(persona)) as never,
  } as never);
  expect(result.ok, `record_payment.visible did not evaluate for ${persona}: ${JSON.stringify(result)}`).toBe(true);
  return (result as Rec).value === true;
};

/** Start Record Payment on `stepId` as `person`, through the flow door the action uses. */
const start = (stepId: string, person: Person) =>
  verify.flows.run(RecordPaymentAction.target as string, { recordId: stepId, objectName: 'crm_billing_milestone' }, { as: person.token }) as Promise<Rec>;

const fieldOf = (run: Rec, name: string): Rec | undefined =>
  ((run.screen?.fields ?? []) as Rec[]).find((f) => f.name === name);

describe('the action', () => {
  it('is registered on the payment plan step and opens the Record Payment flow', () => {
    const registered = ((stack as Rec).actions as Rec[]).find((a) => a.name === 'record_payment');
    expect(registered, 'record_payment is not registered').toBeTruthy();
    expect(registered!.objectName).toBe('crm_billing_milestone');
    expect(registered!.type).toBe('flow');
    expect(registered!.target).toBe('billing_milestone_record_payment');
    expect(BillingMilestoneRecordPaymentFlow.name).toBe('billing_milestone_record_payment');
    expect(BillingMilestoneRecordPaymentFlow.runAs).toBe('user');
    expect(((stack as Rec).flows as Rec[]).some((f) => f.name === BillingMilestoneRecordPaymentFlow.name)).toBe(true);
  });

  it('is offered to those who may create payments, and not to sales', async () => {
    expect({
      finance: await offered('finance'),
      admin: await offered('admin'),
      rep: await offered('rep'),
      manager: await offered('manager'),
    }).toEqual({ finance: true, admin: true, rep: false, manager: false });
  });
});

describe('the form, as finance', () => {
  let run: Rec;
  beforeAll(async () => {
    run = await start(String(step.id), finance);
  }, 60_000);

  it('carries the step, its order and its contract, and the amount still open', () => {
    expect(run.status, `the run: ${JSON.stringify(run.error ?? run.status)}`).toBe('paused');
    expect(fieldOf(run, 'stepLink')?.defaultValue).toBe(step.id);
    expect(fieldOf(run, 'orderLink')?.defaultValue).toBe(order.id);
    expect(fieldOf(run, 'contractLink')?.defaultValue).toBe(order.crm_contract);
    expect(Number(fieldOf(run, 'amount')?.defaultValue)).toBe(800);
    expect(fieldOf(run, 'paymentDate')?.defaultValue).toBe(today());
    // No invoice anywhere on it (hotcrm#2803).
    expect(((run.screen?.fields ?? []) as Rec[]).map((f) => f.name)).not.toContain('invoice');
  });

  it('records one payment naming the step, the order and the contract', async () => {
    const done = (await verify.flows.resume(run as never, {
      paymentDate: '2026-12-05', amount: 300, method: 'bank_transfer',
    }, { as: finance.token })) as Rec;
    expect(done.status, `the run: ${JSON.stringify(done.error ?? done.status)}`).toBe('paused');
    const paymentId = fieldOf(done, 'paymentLink')?.defaultValue;
    expect(paymentId, 'the result screen links no payment').toBeTruthy();
    const payment = await stored('crm_payment', String(paymentId));
    expect({
      step: payment.crm_billing_milestone, order: payment.crm_sales_order, contract: payment.crm_contract,
      account: payment.crm_account, amount: Number(payment.amount), date: payment.payment_date, invoice: payment.crm_invoice ?? null,
    }).toEqual({
      step: step.id, order: order.id, contract: order.crm_contract,
      account: order.crm_account, amount: 300, date: '2026-12-05', invoice: null,
    });
    await vi.waitFor(async () => expect(Number((await stored('crm_billing_milestone', String(step.id))).received_amount)).toBe(500),
      { timeout: 10_000, interval: 50 });
  });
});

describe('no permission comes with it', () => {
  it('refuses a sales manager, who reads the step but may not create payments, at the insert, and records nothing', async () => {
    const manager = who.manager!;
    const before = (await verify.rows('crm_payment', { crm_billing_milestone: step.id })).length;
    const run = await start(String(step.id), manager);
    // The manager reads the step, so the form opens …
    expect(run.status, `the run: ${JSON.stringify(run.error ?? run.status)}`).toBe('paused');
    expect(fieldOf(run, 'amount'), 'the manager did not reach the payment form').toBeTruthy();
    // … and the insert, made as the manager, is refused by the permission set.
    const done = await verify.flows.resume(run as never, { paymentDate: '2026-12-05', amount: 10, method: 'other' }, { as: manager.token })
      .catch((e: Rec) => e) as Rec;
    // The run fails at the insert, and the cause is the permission set: the
    // flow's FLOW_FAILED envelope carries the engine's PERMISSION_DENIED.
    expect(done, 'the insert was accepted').toBeTruthy();
    expect({ code: done.code, status: done.status ?? done.statusCode }).toEqual({ code: 'FLOW_FAILED', status: 400 });
    expect(done.details?.innerRefusal?.code).toBe('PERMISSION_DENIED');
    expect(((done.details?.summary?.nodes ?? []) as Rec[]).find((x) => x.status === 'failure')?.nodeId).toBe('create_payment');
    expect(fieldOf(done, 'paymentLink')?.defaultValue, 'a sales manager recorded a payment').toBeFalsy();
    expect((await verify.rows('crm_payment', { crm_billing_milestone: step.id })).length).toBe(before);
  });
});

/** The message of the flow's refusing `end` node `node`. */
const refusalOf = (node: string): string => {
  const end = (BillingMilestoneRecordPaymentFlow.nodes as Rec[]).find((x) => x.id === node);
  if (!end) throw new Error(`billing_milestone_record_payment has no ${node} node`);
  return String(end.config.message);
};

/** A fresh step of the order's plan, written as the administrator. */
const newStep = (fields: Rec): Promise<Rec> => verify.hooks.run('crm_billing_milestone', 'insert', {
  name: `Record payment step ${++k}`, planned_amount: 1_000, planned_date: '2026-12-01', ...fields,
}, { as: admin }) as Promise<Rec>;

const paymentsOn = async (stepId: string): Promise<number> => (await verify.rows('crm_payment', { crm_billing_milestone: stepId })).length;

describe('closed steps are refused, with nothing recorded (hotcrm#2966)', () => {
  it('a step whose order is cancelled', async () => {
    // A step of an open order, whose order is then cancelled at the driver,
    // past the hooks and flows: the cancellation's own plan trim would
    // otherwise take the step away, and the case is a step still standing on
    // a cancelled order. Open and nothing received: but for the order it would
    // open the form, so the refusal can only be the cancelled one.
    const open = (await verify.rows('crm_sales_order', {})).find((o: Rec) => o.id !== order.id && o.status !== 'cancelled');
    expect(open, 'fixture: the seed holds a second open order').toBeTruthy();
    const closed = await newStep({ crm_sales_order: open!.id });
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_sales_order').update('crm_sales_order', open!.id, { status: 'cancelled' });
    expect((await stored('crm_sales_order', String(open!.id))).status, 'fixture: the order is cancelled').toBe('cancelled');
    expect(Number((await stored('crm_billing_milestone', String(closed.id))).received_amount ?? 0), 'fixture: nothing received').toBe(0);

    const run = await start(String(closed.id), finance);
    expect(run.status, `the run: ${JSON.stringify(run.error ?? run.status)}`).toBe('refused');
    expect(run.refusalMessage).toBe(refusalOf('refuse_cancelled'));
    expect(fieldOf(run, 'amount'), 'the payment form opened').toBeUndefined();
    expect(await paymentsOn(String(closed.id))).toBe(0);
  }, 60_000);

  it('a step already received in full', async () => {
    // An open order's step whose payments have reached its Planned Amount.
    const full = await newStep({ crm_sales_order: order.id, planned_amount: 500 });
    await verify.hooks.run('crm_payment', 'insert', {
      crm_billing_milestone: full.id, payment_date: '2026-11-01', amount: 500,
    }, { as: admin });
    await vi.waitFor(async () => expect(Number((await stored('crm_billing_milestone', String(full.id))).received_amount)).toBe(500),
      { timeout: 10_000, interval: 50 });

    const run = await start(String(full.id), finance);
    expect(run.status, `the run: ${JSON.stringify(run.error ?? run.status)}`).toBe('refused');
    expect(run.refusalMessage).toBe(refusalOf('refuse_received'));
    expect(fieldOf(run, 'amount'), 'the payment form opened').toBeUndefined();
    expect(await paymentsOn(String(full.id))).toBe(1);
  }, 60_000);

  it('opens the form on a step received in part, and on a step that names no order', async () => {
    // The fixture step: 1,000 planned, part received, its order open.
    expect((await start(String(step.id), finance)).status).toBe('paused');
    // A step under the contract alone: the order read is skipped, never
    // refused on an empty id.
    const contractOnly = await newStep({ crm_contract: order.crm_contract, crm_account: order.crm_account });
    expect(contractOnly.crm_sales_order ?? null, 'fixture: the step names no order').toBeNull();
    const run = await start(String(contractOnly.id), finance);
    expect(run.status, `the run: ${JSON.stringify(run.error ?? run.status)}`).toBe('paused');
    expect(Number(fieldOf(run, 'amount')?.defaultValue)).toBe(1_000);
    expect(fieldOf(run, 'contractLink')?.defaultValue).toBe(order.crm_contract);
  }, 60_000);
});
