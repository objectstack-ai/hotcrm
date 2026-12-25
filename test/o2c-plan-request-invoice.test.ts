// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import { RequestInvoiceAction } from '../src/o2c/actions/billing_milestone.actions';
import { BillingMilestoneRequestInvoiceFlow } from '../src/o2c/flows/billing-milestone-request-invoice.flow';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Invoicing 6 (hotcrm#3056, part of #3050, 「子单 6」), on the booted app:
 * Request Invoice on each payment plan step.
 *
 * - The button runs `billing_milestone_request_invoice` as the person, is
 *   offered to whoever may create invoice requests (sales, the
 *   administrator; not finance), and opens the new request's edit form.
 * - Through the action door, as the rep: a Draft request with the step's
 *   account, order and contract; one line, item 「order name + step name」,
 *   quantity 1, unit price = the step's Planned Amount, at the rate entered.
 *   A step under a contract alone names the contract's name.
 * - Copied only: the request names no step and carries no source field.
 * - The request's own rules still judge it: an account Pending in approval is
 *   refused with nothing written; a bad rate is refused before any write.
 * - The tax rate is the dialog's own number, as the rep reads it: 13 is 13%,
 *   0 is accepted, below 0 or above 100 is refused (hotcrm#3136).
 */

let verify: VerifyStack;
let rep: Person;
let finance: Person;
let admin: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await signUpPerson(verify, 'rep@o2c-plan-request-invoice.test', {
    name: 'Plan Request Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  finance = await signUpPerson(verify, 'fin@o2c-plan-request-invoice.test', {
    name: 'Plan Request Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const ref = (v: unknown): string => (v && typeof v === 'object' ? String((v as Rec).id ?? '') : String(v ?? ''));

/** The rep's account, a contract and an order under it, and one step of the order's plan. */
const fixture = async () => {
  const [account] = await verify.seed('crm_account', [{
    name: `Plan Request Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Plan', last_name: `Buyer ${k}`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Framework Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, contract_value: 50_000,
    start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12, status: 'draft', owner_id: rep.id,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Cloud Migration Order ${k}`, crm_account: account!.id, crm_contract: contract!.id, status: 'draft', owner_id: rep.id,
  }]);
  const [step] = await verify.seed('crm_billing_milestone', [{
    name: 'Advance 30%', crm_account: account!.id, crm_sales_order: order!.id, crm_contract: contract!.id,
    planned_amount: 33_900, planned_date: '2027-01-15',
  }]);
  return { account: account!, contract: contract!, order: order!, step: step! };
};

/** Request Invoice on `stepId` as `who`, through the action door the console uses. */
const requestInvoice = async (who: Person, stepId: string, params: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw('/api/v1/actions/crm_billing_milestone/request_invoice', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    body: JSON.stringify({ recordId: stepId, params }),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
/** The run's answer inside the action door's envelope. */
const runOf = (body: Rec): Rec => body.data?.result ?? body.result ?? body.data ?? body;

const requestsOf = async (accountId: string): Promise<Rec[]> => verify.rows('crm_invoice_request', { crm_account: accountId });

const permissionsOf = async (token: string): Promise<Rec> => {
  const res = await verify.apiAs(token, 'GET', '/auth/me/permissions');
  expect(res.status, await res.clone().text()).toBe(200);
  const body: Rec = await res.json();
  return (body.data ?? body).objects;
};
const offered = async (token: string, id: string, positions: string[]): Promise<boolean> => {
  const result = ExpressionEngine.evaluate<boolean>(RequestInvoiceAction.visible as never, {
    user: { id, positions },
    record: {},
    permissions: (await permissionsOf(token)) as never,
  } as never);
  expect(result.ok, JSON.stringify(result)).toBe(true);
  return (result as Rec).value === true;
};

describe('the button', () => {
  it('is registered on the payment plan step, runs the flow as the person and opens the new request for editing', () => {
    const registered = ((stack as Rec).actions as Rec[]).find((a) => a.objectName === 'crm_billing_milestone' && a.name === 'request_invoice');
    expect(registered, 'request_invoice is not registered').toBeTruthy();
    expect({ type: registered!.type, target: registered!.target }).toEqual({ type: 'flow', target: 'billing_milestone_request_invoice' });
    expect(BillingMilestoneRequestInvoiceFlow.runAs).toBe('user');
    expect(((stack as Rec).flows as Rec[]).some((f) => f.name === 'billing_milestone_request_invoice')).toBe(true);
    expect(registered!.onSuccess?.navigate).toBe('/apps/app.objectstack.hotcrm/crm_invoice_request/record/${result.output.requestId}/edit');
    const outputs = (BillingMilestoneRequestInvoiceFlow.variables ?? []).filter((v: Rec) => v.isOutput).map((v: Rec) => v.name);
    expect(outputs).toContain('requestId');
  });

  // hotcrm#3136. The rate was a param borrowing the line's Tax Rate, a percent
  // field, from `crm_invoice_request_line`: the console took the typed 13 as a
  // fraction and sent 0.13, and the Sales app, which loads no invoice request
  // line, drew a red 「cannot display this parameter」 box in its place. Both
  // come from the borrowing, so the param the booted app serves is pinned to
  // its own number with no field and no object to resolve. The console's own
  // percent conversion is the platform's (objectstack#45510), not pinned here.
  it('serves the tax rate as the dialog\'s own number, borrowing no field from another object', async () => {
    const res = await verify.apiAs(admin, 'GET', '/meta/action/request_invoice');
    expect(res.status, await res.clone().text()).toBe(200);
    const body = (await res.json()) as Rec;
    const served = ((body.data ?? body).item ?? body.data ?? body) as Rec;
    const rate = ((served.params ?? []) as Rec[]).find((p) => p.name === 'taxRate');
    expect(rate, `no taxRate param in ${JSON.stringify(served)}`).toBeTruthy();
    expect({
      type: rate!.type, required: rate!.required, field: rate!.field ?? null, objectOverride: rate!.objectOverride ?? null,
    }).toEqual({ type: 'number', required: true, field: null, objectOverride: null });
  });

  it('is offered to whoever may create invoice requests: sales and the administrator, not finance', async () => {
    const adminId = String((await verify.contextFor(admin)).userId);
    expect({
      rep: await offered(rep.token, rep.id, ['crm_sales_rep']),
      admin: await offered(admin, adminId, []),
      finance: await offered(finance.token, finance.id, ['crm_ar_accountant']),
    }).toEqual({ rep: true, admin: true, finance: false });
  });
});

describe('a draft request copied from the step, as the rep', () => {
  let f: Awaited<ReturnType<typeof fixture>>;
  let request: Rec;
  let lines: Rec[];
  let answer: Rec;
  beforeAll(async () => {
    f = await fixture();
    const res = await requestInvoice(rep, String(f.step.id), { taxRate: 13 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    answer = runOf(res.body);
    const made = await requestsOf(String(f.account.id));
    expect(made, 'no request was created').toHaveLength(1);
    request = made[0]!;
    lines = await verify.rows('crm_invoice_request_line', { crm_invoice_request: request.id });
  }, 60_000);

  it('is a Draft of the step\'s account, order and contract, requested by the rep', () => {
    expect({
      status: request.status, account: ref(request.crm_account), order: ref(request.crm_sales_order),
      contract: ref(request.crm_contract), requestedBy: ref(request.requested_by),
    }).toEqual({
      status: 'draft', account: f.account.id, order: f.order.id, contract: f.contract.id, requestedBy: rep.id,
    });
  });

  it('carries one line: the order\'s and the step\'s names, quantity 1, the Planned Amount, at the rate entered', () => {
    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect({
      item: line!.item_name, quantity: Number(line!.quantity), price: Number(line!.unit_price),
      rate: Number(line!.tax_rate), amount: Number(line!.amount), tax: Number(line!.tax),
    }).toEqual({
      item: `${f.order.name} – Advance 30%`, quantity: 1, price: 33_900, rate: 13, amount: 33_900, tax: 3_900,
    });
  });

  it('answers the new request, which the button opens', () => {
    expect(answer.output?.requestId).toBe(request.id);
    expect(answer.output?.requestNumber).toBe(request.request_number);
  });

  it('is copied, never linked: the request names no step and keeps no source', () => {
    const fields = Object.keys(((stack as Rec).objects as Rec[]).find((o) => o.name === 'crm_invoice_request')!.fields);
    expect(fields.filter((name) => /billing_milestone|source|origin/.test(name))).toEqual([]);
  });
});

describe('a step under a contract alone', () => {
  it('names the contract\'s name on the line, and the contract on the request', async () => {
    const f = await fixture();
    const [step] = await verify.seed('crm_billing_milestone', [{
      name: 'Year 2', crm_account: f.account.id, crm_contract: f.contract.id, planned_amount: 1_060, planned_date: '2027-06-01',
    }]);
    const res = await requestInvoice(rep, String(step!.id), { taxRate: 6 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const request = (await requestsOf(String(f.account.id)))[0]!;
    expect({ order: request.crm_sales_order ?? null, contract: ref(request.crm_contract) }).toEqual({ order: null, contract: f.contract.id });
    const [line] = await verify.rows('crm_invoice_request_line', { crm_invoice_request: request.id });
    expect({ item: line!.item_name, amount: Number(line!.amount), tax: Number(line!.tax) })
      .toEqual({ item: `${f.contract.name} – Year 2`, amount: 1_060, tax: 60 });
  }, 60_000);
});

describe('the request\'s own rules still judge it', () => {
  it('an account Pending in account approval is refused, with nothing written', async () => {
    const f = await fixture();
    await systemUpdate(verify, 'crm_account', { id: f.account.id, approval_status: 'pending' });
    const res = await requestInvoice(rep, String(f.step.id), { taxRate: 13 });
    expect(res.status, JSON.stringify(res.body)).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(res.body)).toContain('has not passed account approval yet');
    expect(await requestsOf(String(f.account.id))).toHaveLength(0);
  }, 60_000);

  it('a tax rate outside 0 to 100 is refused before anything is written', async () => {
    const f = await fixture();
    const res = await requestInvoice(rep, String(f.step.id), { taxRate: 130 });
    const run = runOf(res.body);
    expect({ status: run.status, message: run.refusalMessage }).toEqual({
      status: 'refused',
      message: (BillingMilestoneRequestInvoiceFlow.nodes as Rec[]).find((n) => n.id === 'refuse_rate')!.config.message,
    });
    expect(await requestsOf(String(f.account.id))).toHaveLength(0);
  }, 60_000);

  it('a tax rate below 0 is refused before anything is written', async () => {
    const f = await fixture();
    const res = await requestInvoice(rep, String(f.step.id), { taxRate: -1 });
    expect(runOf(res.body).status, JSON.stringify(res.body)).toBe('refused');
    expect(await requestsOf(String(f.account.id))).toHaveLength(0);
  }, 60_000);

  it('a tax rate of 0 is accepted: the request is created with a 0% line and no tax', async () => {
    const f = await fixture();
    const res = await requestInvoice(rep, String(f.step.id), { taxRate: 0 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const made = await requestsOf(String(f.account.id));
    expect(made).toHaveLength(1);
    const [line] = await verify.rows('crm_invoice_request_line', { crm_invoice_request: made[0]!.id });
    expect({ rate: Number(line!.tax_rate), amount: Number(line!.amount), tax: Number(line!.tax) })
      .toEqual({ rate: 0, amount: 33_900, tax: 0 });
  }, 60_000);

  it('finance, who creates no invoice requests, is refused at the insert, with nothing written', async () => {
    const f = await fixture();
    const res = await requestInvoice(finance, String(f.step.id), { taxRate: 13 });
    expect(res.status, JSON.stringify(res.body)).toBeGreaterThanOrEqual(400);
    expect(await requestsOf(String(f.account.id))).toHaveLength(0);
  }, 60_000);
});
