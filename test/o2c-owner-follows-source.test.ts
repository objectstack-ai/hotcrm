// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import {
  approveAccount, flowRuns, hotcrmStack, landedFlowRuns, recordEngineWrites, runRecordFlow, signUpPerson, systemInsert, systemUpdate, type Person,
} from './helpers/verify-stack';
import { INVOICE_KIND, KIND_CELLS, KIND_HEADER } from './helpers/invoice-kind';

/**
 * Whose a plan step, an invoice request, an invoice and a payment is
 * (hotcrm#3069, the maintainer's ruling of 2026-12-29: 「谁的订单谁看」): the
 * owner of its order, else of its contract, else of the customer, whoever
 * writes it and by whatever door (`src/o2c/objects/_owner-from-source.ts`),
 * and it follows when that document gets a new owner
 * (`src/o2c/flows/owner-follows-source.flow.ts`).
 *
 * The customer, the contract and the order below have three different owners,
 * so an answer names the document it came from. An organization without a
 * company, on the community edition; two companies are
 * `company-documents.test.ts`, and who may open what is
 * `o2c-owner-access-unchanged.test.ts`.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let manager: Person;
let finance: Person;
let customerOwner: Person;
let contractOwner: Person;
let orderOwner: Person;
let next: Person;
let nextOfContract: Person;
let nextOfCustomer: Person;
const name = new Map<string, string>();
let k = 0;

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 20_000, interval: 50 });
const send = async (who: Person, method: 'GET' | 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, method, `/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: unknown): Promise<Rec> => (await verify.rows(object, { id: String(id) }))[0] as Rec;
/** Put values in the table past the rules, as something before them may have stored them. */
const stored = (object: string, id: unknown, values: Rec): Promise<unknown> =>
  verify.kernel.getService<Rec>('objectql').getDriver(object).update(object, String(id), values, {});
/** The stored owner, by the name of the person: `the order's`, `the contract's`, … */
const ownerOf = async (object: string, id: unknown): Promise<string> => {
  const id_ = (await row(object, id)).owner_id;
  return id_ == null ? 'nobody' : name.get(String(id_)) ?? String(id_);
};
const create = async (who: Person, object: string, doc: Rec): Promise<string> => {
  const res = await send(who, 'POST', `data/${object}`, doc);
  expect(res.status, `${object}: ${JSON.stringify(res.body)}`).toBe(201);
  return String(res.body.id ?? res.body.data?.id ?? res.body.record?.id);
};
const changeOwner = async (who: Person, object: string, id: string, to: Person): Promise<void> => {
  const res = await send(who, 'POST', `data/${object}/${id}/change-owner`, { ownerId: to.id });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

/** A customer with a contract and two orders: one under the contract, one on its own. */
interface Deal { account: string; accountName: string; contract: string; order: Rec; underContract: Rec }
const deal = async (): Promise<Deal> => {
  const accountName = `Owner Customer ${++k}`;
  const account = String((await systemInsert(verify, 'crm_account', {
    name: accountName, type: 'prospect', owner_id: customerOwner.id, billing_address: { country: 'JP' },
  })).id);
  await approveAccount(verify, account);
  const contact = await systemInsert(verify, 'crm_contact', {
    first_name: 'Owner', last_name: `Buyer ${k}`, email: `owner-buyer-${k}@owner-follows.test`, crm_account: account, owner_id: customerOwner.id,
  });
  const contract = String((await systemInsert(verify, 'crm_contract', {
    name: `Contract ${k}`, crm_account: account, crm_contact: contact.id, owner_id: contractOwner.id, status: 'draft',
    contract_term_months: 12, start_date: '2027-01-01', end_date: '2027-12-31', contract_value: 100_000,
  })).id);
  const order = (extra: Rec = {}) => systemInsert(verify, 'crm_sales_order', {
    name: `Order ${k}`, crm_account: account, order_date: '2026-12-01', status: 'confirmed', subtotal: 50_000, owner_id: orderOwner.id, ...extra,
  });
  const own = await order();
  const under = await order({ crm_contract: contract });
  return { account, accountName, contract, order: await row('crm_sales_order', own.id), underContract: await row('crm_sales_order', under.id) };
};

/** What each object needs besides its sources. */
const REST_OF: Record<string, () => Rec> = {
  crm_billing_milestone: () => ({ name: `Step ${++k}`, planned_amount: 100, planned_date: '2027-01-31' }),
  crm_invoice_request: () => ({}),
  crm_invoice: () => ({ invoice_number: `OWN-${++k}`, issue_date: '2026-12-01', amount: 100, ...INVOICE_KIND }),
  crm_payment: () => ({ payment_date: '2026-12-02', amount: 100, method: 'bank_transfer' }),
};
const OBJECTS = Object.keys(REST_OF);
const writerOf = (object: string): Person => (object === 'crm_invoice' || object === 'crm_payment' ? finance : manager);

beforeAll(async () => {
  verify = await hotcrmStack();
  const person = async (key: string, label: string, position: string, set: string): Promise<Person> => {
    const who = await signUpPerson(verify, `${key}@owner-follows.test`, { name: label, positions: [position], permissionSets: [set] });
    name.set(who.id, label);
    return who;
  };
  customerOwner = await person('cora', "the customer's", 'crm_sales_rep', 'sales_rep');
  contractOwner = await person('carl', "the contract's", 'crm_sales_rep', 'sales_rep');
  orderOwner = await person('ola', "the order's", 'crm_sales_rep', 'sales_rep');
  next = await person('nils', 'the new owner', 'crm_sales_rep', 'sales_rep');
  nextOfContract = await person('nell', "the contract's new owner", 'crm_sales_rep', 'sales_rep');
  nextOfCustomer = await person('noa', "the customer's new owner", 'crm_sales_rep', 'sales_rep');
  manager = await person('mia', 'the manager', 'crm_sales_manager', 'sales_manager');
  finance = await person('fay', 'finance', 'crm_ar_accountant', 'ar_accountant');
}, 240_000);

/** The four hooks that give the owner at each save. */
const HOOKS: Record<string, string> = {
  crm_billing_milestone: 'billing_milestone_owner_from_source',
  crm_invoice_request: 'invoice_request_owner_from_source',
  crm_invoice: 'invoice_owner_from_source',
  crm_payment: 'payment_owner_from_source',
};

describe('created: the owner of the order, else of the contract, else of the customer', () => {
  it.each(Object.entries(HOOKS))('%s (%s), from the form, by a person who is none of them', async (object) => {
    const d = await deal();
    const made = async (source: Rec): Promise<string> =>
      ownerOf(object, await create(writerOf(object), object, { ...REST_OF[object]!(), crm_account: d.account, ...source }));
    expect({
      order: await made({ crm_sales_order: d.order.id }),
      contract: await made({ crm_contract: d.contract }),
      'an order under a contract': await made({ crm_sales_order: d.underContract.id, crm_contract: d.contract }),
    }).toEqual({ order: "the order's", contract: "the contract's", 'an order under a contract': "the order's" });
  });

  it.each(['crm_invoice', 'crm_payment'])('%s with neither is the customer\'s', async (object) => {
    const d = await deal();
    expect(await ownerOf(object, await create(finance, object, { ...REST_OF[object]!(), crm_account: d.account }))).toBe("the customer's");
  });

  it('a customer without an owner leaves the row with whoever entered it', async () => {
    const account = await systemInsert(verify, 'crm_account', { name: `Nobody's ${++k}`, type: 'prospect', billing_address: { country: 'JP' } });
    expect(await ownerOf('crm_payment', await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_account: account.id }))).toBe('finance');
  });

  it('an order without an owner is passed over: the contract\'s', async () => {
    const d = await deal();
    await systemUpdate(verify, 'crm_sales_order', { id: d.underContract.id, owner_id: null });
    expect(await ownerOf('crm_payment', await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_sales_order: d.underContract.id }))).toBe("the contract's");
  });

  it('an owner the caller names is replaced, a person\'s and a system write\'s', async () => {
    const d = await deal();
    const doc = (): Rec => ({ ...REST_OF.crm_payment!(), crm_account: d.account, crm_sales_order: d.order.id, owner_id: next.id });
    expect(await ownerOf('crm_payment', await create(finance, 'crm_payment', doc()))).toBe("the order's");
    expect(await ownerOf('crm_payment', (await systemInsert(verify, 'crm_payment', doc())).id)).toBe("the order's");
  });

  it.each(OBJECTS.filter((o) => o !== 'crm_payment'))('naming another owner of %s without the right to change owners is refused', async (object) => {
    const d = await deal();
    const doc = { ...REST_OF[object]!(), crm_account: d.account, crm_sales_order: d.order.id, owner_id: next.id };
    const res = await send(writerOf(object), 'POST', `data/${object}`, doc);
    expect([res.status, res.body.code ?? res.body.error?.code], JSON.stringify(res.body)).toEqual([403, 'PERMISSION_DENIED']);
    expect(await verify.rows(object, { crm_account: d.account })).toEqual([]);
  });

  it('the create answers with the owner and the time of the stored row, also with no document', async () => {
    const d = await deal();
    const res = await send(finance, 'POST', 'data/crm_payment', { ...REST_OF.crm_payment!(), crm_account: d.account });
    const answered = (res.body.record ?? res.body.data ?? res.body) as Rec;
    const kept = await row('crm_payment', answered.id);
    expect([name.get(answered.owner_id), answered.updated_at]).toEqual(["the customer's", kept.updated_at]);
  });

  it('a document of another organization gives no owner (AGENTS.md rule 10)', async () => {
    const d = await deal();
    await stored('crm_sales_order', d.underContract.id, { organization_id: 'org_elsewhere' });
    expect(await ownerOf('crm_payment', await create(finance, 'crm_payment', {
      ...REST_OF.crm_payment!(), crm_account: d.account, crm_contract: d.contract, crm_sales_order: d.underContract.id,
    }))).toBe("the contract's");
  });

  it('a payment on a plan step alone takes the step\'s order; one naming another order takes the order it names', async () => {
    const d = await deal();
    const step = await create(manager, 'crm_billing_milestone', { ...REST_OF.crm_billing_milestone!(), crm_contract: d.contract });
    expect(await ownerOf('crm_payment', await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_billing_milestone: step }))).toBe("the contract's");
    expect(await ownerOf('crm_payment', await create(finance, 'crm_payment', {
      ...REST_OF.crm_payment!(), crm_billing_milestone: step, crm_sales_order: d.underContract.id,
    }))).toBe("the order's");
  });
});

describe('created by the other doors', () => {
  it('the plan step of a confirmed order, and Record Payment and Request Invoice on it', async () => {
    const d = await deal();
    await systemUpdate(verify, 'crm_sales_order', { id: d.order.id, status: 'draft' });
    await systemUpdate(verify, 'crm_sales_order', { id: d.order.id, status: 'confirmed' });
    const step = await settle(async () => {
      const [s] = await verify.rows('crm_billing_milestone', { crm_sales_order: d.order.id });
      expect(s).toBeTruthy();
      return s as Rec;
    });
    expect([step.origin, await ownerOf('crm_billing_milestone', step.id)]).toEqual(['order_confirmation', "the order's"]);

    const paying = await verify.flows.run('billing_milestone_record_payment', { recordId: step.id, objectName: 'crm_billing_milestone' }, { as: finance.token }) as Rec;
    await verify.flows.resume(paying as never, { paymentDate: '2026-12-05', amount: 300, method: 'bank_transfer' }, { as: finance.token });
    const [payment] = await verify.rows('crm_payment', { crm_billing_milestone: step.id });
    expect(await ownerOf('crm_payment', payment!.id)).toBe("the order's");

    const asked = await send(manager, 'POST', 'actions/crm_billing_milestone/request_invoice', { recordId: step.id, params: { taxRate: 13 } });
    expect(asked.status, JSON.stringify(asked.body)).toBe(200);
    const [request] = await verify.rows('crm_invoice_request', { crm_sales_order: d.order.id });
    // Whose it is and who asked are two people: the approval goes by the second.
    expect([await ownerOf('crm_invoice_request', request!.id), name.get(request!.requested_by)]).toEqual(["the order's", 'the manager']);
  });

  it('Register Invoice, pressed by finance', async () => {
    const d = await deal();
    const request = await systemInsert(verify, 'crm_invoice_request', { crm_account: d.account, crm_sales_order: d.order.id, requested_by: manager.id });
    await systemInsert(verify, 'crm_invoice_request_line', { crm_invoice_request: request.id, item_name: 'Work', quantity: 1, unit_price: 113, tax_rate: 13 });
    // The approval is another suite's subject.
    await stored('crm_invoice_request', request.id, { status: 'to_invoice' });
    const res = await send(finance, 'POST', 'actions/crm_invoice_request/register_invoice', {
      recordId: request.id, params: { invoice_number: `REG-OWN-${++k}`, issue_date: '2026-12-20', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
    });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: request.id });
    expect(await ownerOf('crm_invoice', invoice!.id)).toBe("the order's");
  });

  it('an import, one file with a row per source', async () => {
    const d = await deal();
    const ref = `OWN-IMP-${++k}`;
    const line = (n: number, account: string, order: string) => `${ref}-${n},OWN-I-${k}-${n},${account},${order},2026-12-01,${n},Issued,${KIND_CELLS}`;
    const load = () => send(finance, 'POST', 'data/crm_invoice/import', {
      mappingName: 'crm_invoice_import', format: 'csv',
      csv: `${[`ERP Reference,Invoice Number,Account,Order,Issue Date,Total (Tax Incl.),Status,${KIND_HEADER}`,
        line(1, '', String(d.order.order_number)), line(2, d.accountName, '')].join('\n')}\n`,
    });
    const outcome = (r: { body: Rec }): string[] => ((r.body.results ?? r.body.data?.results ?? []) as Rec[]).map((x) => x.code ?? x.action);
    const owners = async (): Promise<string[]> => Promise.all([1, 2].map(async (n) => ownerOf('crm_invoice', (await verify.rows('crm_invoice', { erp_ref: `${ref}-${n}` }))[0]!.id)));
    expect(outcome(await load())).toEqual(['created', 'created']);
    expect(await owners()).toEqual(["the order's", "the customer's"]);
    // The same file again finds both rows.
    expect(outcome(await load())).toEqual(['updated', 'updated']);
    expect(await owners()).toEqual(["the order's", "the customer's"]);
  });

  it('a REST batch, atomic', async () => {
    const d = await deal();
    const res = await send(finance, 'POST', 'batch', { atomic: true, operations: [
      { object: 'crm_payment', action: 'create', data: { ...REST_OF.crm_payment!(), amount: 41, crm_account: d.account, crm_sales_order: d.order.id } },
      { object: 'crm_payment', action: 'create', data: { ...REST_OF.crm_payment!(), amount: 42, crm_account: d.account, crm_contract: d.contract } },
      { object: 'crm_payment', action: 'create', data: { ...REST_OF.crm_payment!(), amount: 43, crm_account: d.account } },
    ] });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const made = await verify.rows('crm_payment', { crm_account: d.account });
    expect(Object.fromEntries(await Promise.all(made.map(async (p) => [Number(p.amount), await ownerOf('crm_payment', p.id)])))).toEqual({
      41: "the order's", 42: "the contract's", 43: "the customer's",
    });
  });
});

describe('it follows', () => {
  /** One row of each object on the order, on the contract alone, on the order under the contract, and the two that may stand on the customer alone. */
  const ledger = async (d: Deal): Promise<Record<string, Record<string, string>>> => {
    const out: Record<string, Record<string, string>> = { order: {}, contract: {}, underContract: {}, customer: {} };
    for (const object of OBJECTS) {
      const made = (source: Rec) => create(writerOf(object), object, { ...REST_OF[object]!(), crm_account: d.account, ...source });
      out.order![object] = await made({ crm_sales_order: d.order.id });
      out.contract![object] = await made({ crm_contract: d.contract });
      out.underContract![object] = await made({ crm_sales_order: d.underContract.id });
      if (writerOf(object) === finance) out.customer![object] = await made({});
    }
    return out;
  };
  /** The distinct owners per source: one name each when every object followed. */
  const owners = async (l: Record<string, Record<string, string>>): Promise<Record<string, string>> =>
    Object.fromEntries(await Promise.all(Object.entries(l).map(async ([source, ids]) =>
      [source, [...new Set(await Promise.all(Object.entries(ids).map(([object, id]) => ownerOf(object, id))))].join(' + ')])));

  it('Change Owner on the order, the contract and the customer each moves the rows it decides for, and no other', async () => {
    const d = await deal();
    const l = await ledger(d);
    const start = { order: "the order's", contract: "the contract's", underContract: "the order's", customer: "the customer's" };
    expect(await owners(l)).toEqual(start);

    // The manager may hand an order over and may not edit an invoice.
    expect((await send(manager, 'PATCH', `data/crm_invoice/${l.order!.crm_invoice}`, { due_date: '2027-03-01' })).status).toBe(403);
    await changeOwner(manager, 'crm_sales_order', String(d.order.id), next);
    await settle(async () => expect(await owners(l)).toEqual({ ...start, order: 'the new owner' }));

    // Three different people, so a row that follows the wrong document shows.
    const afterContract = { ...start, order: 'the new owner', contract: "the contract's new owner" };
    await changeOwner(manager, 'crm_contract', d.contract, nextOfContract);
    await settle(async () => expect(await owners(l)).toEqual(afterContract));

    await changeOwner(manager, 'crm_account', d.account, nextOfCustomer);
    const runs = await landedFlowRuns(verify, 'account_owner_follow', d.account);
    expect(runs.map((r) => r.status)).toEqual(['completed']);
    expect(await owners(l)).toEqual({ ...afterContract, customer: "the customer's new owner" });
  });

  it('any other edit of the order starts nothing, and an order that loses its owner keeps its rows\' owner until it has one', async () => {
    const d = await deal();
    const payment = await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_sales_order: d.order.id });
    await systemUpdate(verify, 'crm_sales_order', { id: d.order.id, description: 'note' });
    await systemUpdate(verify, 'crm_sales_order', { id: d.order.id, owner_id: null });
    expect(await flowRuns(verify, 'sales_order_owner_follow', String(d.order.id))).toEqual([]);
    expect(await ownerOf('crm_payment', payment)).toBe("the order's");
    await systemUpdate(verify, 'crm_sales_order', { id: d.order.id, owner_id: next.id });
    await settle(async () => expect(await ownerOf('crm_payment', payment)).toBe('the new owner'));
  });

  it('a row that gets another source document takes its owner', async () => {
    const d = await deal();
    const other = await systemInsert(verify, 'crm_sales_order', {
      name: 'Other', crm_account: d.account, order_date: '2026-12-01', status: 'confirmed', subtotal: 1, owner_id: next.id,
    });
    const payment = await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_account: d.account });
    const seen: string[] = [await ownerOf('crm_payment', payment)];
    for (const source of [{ crm_contract: d.contract }, { crm_sales_order: d.underContract.id }, { crm_contract: null, crm_sales_order: other.id }, { crm_sales_order: null }]) {
      const res = await send(finance, 'PATCH', `data/crm_payment/${payment}`, source);
      expect(res.status, JSON.stringify(res.body)).toBe(200);
      seen.push(await ownerOf('crm_payment', payment));
    }
    expect(seen).toEqual(["the customer's", "the contract's", "the order's", 'the new owner', "the customer's"]);
  });

  it('a row from before the rule keeps its owner through any edit, until its order gets a new one', async () => {
    const d = await deal();
    const invoice = await create(finance, 'crm_invoice', { ...REST_OF.crm_invoice!(), crm_account: d.account, crm_sales_order: d.underContract.id });
    // As the versions before it stored the row: the person who entered it.
    await systemUpdate(verify, 'crm_invoice', { id: invoice, owner_id: finance.id });
    const stored = await row('crm_invoice', invoice);
    // An edit form sends every field back.
    const edit = await send(finance, 'PATCH', `data/crm_invoice/${invoice}`, {
      crm_account: stored.crm_account, crm_sales_order: stored.crm_sales_order, crm_contract: stored.crm_contract, due_date: '2027-02-01',
    });
    expect(edit.status, JSON.stringify(edit.body)).toBe(200);
    expect(await ownerOf('crm_invoice', invoice)).toBe('finance');
    // The contract does not decide for a row of an order.
    await changeOwner(manager, 'crm_contract', d.contract, next);
    await landedFlowRuns(verify, 'contract_owner_follow', d.contract);
    expect(await ownerOf('crm_invoice', invoice)).toBe('finance');
    await changeOwner(manager, 'crm_sales_order', String(d.underContract.id), next);
    await settle(async () => expect(await ownerOf('crm_invoice', invoice)).toBe('the new owner'));
  });

  it('a row that gets a contract beside its order keeps its owner: the order still decides', async () => {
    const d = await deal();
    const payment = await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_account: d.account, crm_sales_order: d.underContract.id });
    await stored('crm_payment', payment, { crm_contract: null, owner_id: finance.id });
    const res = await send(finance, 'PATCH', `data/crm_payment/${payment}`, { crm_contract: d.contract });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect([(await row('crm_payment', payment)).crm_contract, await ownerOf('crm_payment', payment)]).toEqual([d.contract, 'finance']);
  });

  it('a row of another organization does not follow (AGENTS.md rule 10)', async () => {
    const d = await deal();
    const made = () => create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_account: d.account, crm_sales_order: d.order.id });
    const [here, elsewhere] = [await made(), await made()];
    await stored('crm_payment', elsewhere, { organization_id: 'org_elsewhere' });
    await changeOwner(manager, 'crm_sales_order', String(d.order.id), next);
    await landedFlowRuns(verify, 'sales_order_owner_follow', String(d.order.id));
    expect([await ownerOf('crm_payment', here), await ownerOf('crm_payment', elsewhere)]).toEqual(['the new owner', "the order's"]);
  });

  it('an order that has lost its owner again when the run reads it back moves nothing', async () => {
    const d = await deal();
    const payment = await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_account: d.account, crm_sales_order: d.order.id });
    await systemUpdate(verify, 'crm_sales_order', { id: d.order.id, owner_id: null });
    // The write the run was started by named an owner; the stored order has none.
    const run = await runRecordFlow(verify, 'sales_order_owner_follow', 'crm_sales_order', { ...d.order, owner_id: next.id });
    expect(run.success, JSON.stringify(run)).toBe(true);
    expect(await ownerOf('crm_payment', payment)).toBe("the order's");
  });

  it('a row that breaks a rule of today holds back itself only', async () => {
    const d = await deal();
    const made = () => create(finance, 'crm_invoice', { ...REST_OF.crm_invoice!(), crm_account: d.account, crm_sales_order: d.order.id });
    const [first, broken, last] = [await made(), await made(), await made()];
    // Due before it was issued: any update of it is refused.
    await stored('crm_invoice', broken, { due_date: '2020-01-01' });
    const payment = await create(finance, 'crm_payment', { ...REST_OF.crm_payment!(), crm_account: d.account, crm_sales_order: d.order.id });
    await changeOwner(manager, 'crm_sales_order', String(d.order.id), next);
    await settle(async () => expect(await ownerOf('crm_payment', payment)).toBe('the new owner'));
    expect(await Promise.all([first, broken, last].map((id) => ownerOf('crm_invoice', id)))).toEqual(['the new owner', "the order's", 'the new owner']);
  });

  it('500 invoices and payments of one contract follow in one hand-over', async () => {
    const d = await deal();
    const seeded = (object: string, doc: (n: number) => Rec) =>
      verify.seed(object, Array.from({ length: 500 }, (_, n) => ({ crm_account: d.account, crm_contract: d.contract, ...doc(n) })));
    await seeded('crm_invoice', (n) => ({ invoice_number: `BULK-${d.contract}-${n}`, issue_date: '2026-12-01', amount: 1, ...INVOICE_KIND }));
    await seeded('crm_payment', () => ({ payment_date: '2026-12-02', amount: 1, method: 'other' }));
    const held = async (object: string): Promise<string[]> =>
      [...new Set((await verify.rows(object, { crm_contract: d.contract })).map((r) => name.get(r.owner_id) ?? String(r.owner_id)))];
    expect([await held('crm_invoice'), await held('crm_payment')]).toEqual([["the contract's"], ["the contract's"]]);
    const recorder = recordEngineWrites(verify);
    try {
      await changeOwner(manager, 'crm_contract', d.contract, next);
      await settle(async () => expect([await held('crm_invoice'), await held('crm_payment')]).toEqual([['the new owner'], ['the new owner']]));
      // One statement each, not one per row.
      expect([recorder.of('crm_invoice', 'update').length, recorder.of('crm_payment', 'update').length]).toEqual([1, 1]);
    } finally {
      recorder.restore();
    }
    expect((await verify.rows('crm_invoice', { crm_contract: d.contract, owner_id: next.id })).length).toBe(500);
  }, 180_000);
});

describe('nobody writes the owner by hand', () => {
  it.each(['crm_invoice', 'crm_payment'])('Change Owner is off on %s', async (object) => {
    const d = await deal();
    const id = await create(finance, object, { ...REST_OF[object]!(), crm_account: d.account, crm_sales_order: d.order.id });
    const res = await send({ token: await verify.signIn(), id: '' }, 'POST', `data/${object}/${id}/change-owner`, { ownerId: next.id });
    expect([res.status, res.body.code ?? res.body.error?.code], JSON.stringify(res.body)).toEqual([403, 'CHANGE_OWNER_DISABLED']);
  });

  it.each(OBJECTS)('a plain edit of the owner of %s changes nothing, by its writer and by an administrator', async (object) => {
    const d = await deal();
    const writer = writerOf(object);
    const id = await create(writer, object, { ...REST_OF[object]!(), crm_account: d.account, crm_sales_order: d.order.id });
    for (const who of [writer, { token: await verify.signIn(), id: '' }]) {
      await send(who, 'PATCH', `data/${object}/${id}`, { owner_id: next.id });
      expect(await ownerOf(object, id)).toBe("the order's");
    }
  });
});
