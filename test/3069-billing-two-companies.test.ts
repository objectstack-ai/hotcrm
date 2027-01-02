// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootStackOnce, type VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { INVOICE_KIND } from './helpers/invoice-kind';
import { bootOptions, runScheduledFlow, seedClaimSettled, signUpPerson, type Person } from './helpers/verify-stack';
import { BILLING, billed, billingDocuments, type BillingSet } from './helpers/billing-documents';
import type { Rec } from './helpers/sales-documents';

/**
 * Two companies share a customer and keep their invoices, payments, invoice
 * requests and plan steps to themselves (hotcrm#3069 part C, second half), and
 * an invoice or a payment with no document (record 8284547557). The group is
 * that of `3069-sales-documents-two-companies.test.ts`; one company:
 * `3069-billing-one-company.test.ts`.
 */

const EAST = 'co_east';
const SOUTH = 'co_south';
const TOP = 'co_group';
const OFFICE = 'co_office';

let verify: VerifyStack;
let organization_id: string;
let admin: string;
let eastRep: Person;
let southRep: Person;
let customer: string;
let east: { order: string; set: BillingSet };
let south: { order: string; set: BillingSet };
const { one, row, send, account, document, force, letters, share, billedOrder, billingReach, idOf } = billingDocuments(() => verify);

const people = new Map<string, Person>();
const holds = async (position: string, unit: string): Promise<Person> => {
  const key = `${position} ${unit}`;
  const known = people.get(key);
  if (known) return known;
  const who = await signUpPerson(verify, `${position}-${unit}@billing-two.test`, { name: key });
  await verify.seed('sys_user_position', [{ user_id: who.id, position, organization_id, business_unit_id: unit }]);
  await verify.seed('sys_business_unit_member', [{ user_id: who.id, business_unit_id: unit, is_primary: true }]);
  people.set(key, who);
  return who;
};
const shareForReading = async (id: string, to: Person): Promise<void> => {
  expect((await share('crm_account', id, admin, to, 'read')).status).toBe(201);
  await vi.waitFor(async () => expect(await letters(to, 'crm_account', id, 'R')).toBe('R'), { timeout: 10_000, interval: 100 });
};
const refusal = (answer: { status: number; body: Rec }): unknown[] => [answer.status, answer.body.code ?? answer.body.error?.code];

beforeAll(async () => {
  verify = await bootStackOnce(artifact, bootOptions({ companies: 'any-number' }));
  await seedClaimSettled(verify);
  admin = await verify.signIn();
  organization_id = String((await verify.contextFor(admin)).tenantId);
  for (const [id, name, kind, parent] of [[TOP, 'Group', 'division', ''], [EAST, 'East', 'company', TOP], [SOUTH, 'South', 'company', TOP], [OFFICE, 'Head Office', 'department', TOP]]) {
    await verify.seed('sys_business_unit', [{ id, name, kind, active: true, organization_id, ...(parent ? { parent_business_unit_id: parent } : {}) }]);
  }
  eastRep = await holds('crm_sales_rep', EAST);
  southRep = await holds('crm_sales_rep', SOUTH);
  customer = await account(eastRep);
  east = await billedOrder(customer, eastRep);
  south = await billedOrder(customer, southRep);
  await shareForReading(customer, southRep);
}, 240_000);

it('each row has the company and the owner of its order, on one customer', async () => {
  for (const [{ set }, company, owner] of [[east, EAST, eastRep], [south, SOUTH, southRep]] as const) {
    for (const object of BILLING) {
      const stored = await row(object, set[object]);
      expect([stored?.crm_account, stored?.owning_company_id, stored?.owner_id], `${object} of ${company}`).toEqual([customer, company, owner.id]);
    }
  }
});

/** What a position does with a row of the company it is held in. */
const POSITIONS: [position: string, invoice: string, payment: string, request: string, step: string][] = [
  ['crm_sales_rep', 'R-', 'R-', 'RE', 'RE'],
  ['crm_sales_manager', 'R-', 'R-', 'RE', 'RE'],
  ['crm_sales_director', 'R-', 'R-', 'R-', 'R-'],
  ['crm_executive', 'R-', 'R-', 'R-', 'R-'],
  ['crm_finance_controller', 'RE', 'R-', 'RE', 'R-'],
  ['crm_ar_accountant', 'RE', 'RE', 'RE', 'R-'],
  ['crm_service_director', 'R-', 'R-', '--', '--'],
];
const NONE = ['--', '--', '--', '--'];

describe.each(POSITIONS)('%s', (position, ...own) => {
  it('held in a company: its rows, and none of the other company, also on the customer they share', async () => {
    for (const [unit, mine, theirs] of [[EAST, east, south], [SOUTH, south, east]] as const) {
      const who = await holds(position, unit);
      if (unit === SOUTH) await shareForReading(customer, who);
      expect([await billingReach(who, mine.set, 'RE'), await billingReach(who, theirs.set, 'RE')], unit).toEqual([own, NONE]);
    }
  }, 60_000);

  if (position === 'crm_sales_rep') return; // own alone, wherever it is held
  it('held at the top unit: both; in the head-office department: none', async () => {
    const top = await holds(position, TOP);
    const office = await holds(position, OFFICE);
    expect([await billingReach(top, east.set, 'RE'), await billingReach(top, south.set, 'RE')]).toEqual([own, own]);
    expect([await billingReach(office, east.set, 'RE'), await billingReach(office, south.set, 'RE')]).toEqual([NONE, NONE]);
  }, 60_000);
});

it('what may be deleted, in one\'s own company alone', async () => {
  const [manager, finance] = [await holds('crm_sales_manager', SOUTH), await holds('crm_ar_accountant', SOUTH)];
  const [theirs, ours] = [await billedOrder(customer, eastRep), await billedOrder(customer, southRep)];
  expect([await billingReach(manager, theirs.set, 'D'), await billingReach(finance, theirs.set, 'D')]).toEqual([['-', '-', '-', '-'], ['-', '-', '-', '-']]);
  expect([await billingReach(manager, ours.set, 'D'), await billingReach(finance, ours.set, 'D')]).toEqual([['-', '-', '-', 'D'], ['-', 'D', '-', '-']]);
}, 60_000);

it('a row nobody owns gets its order\'s owner from billing_owner_fill, and stays in its company', async () => {
  const { order, set } = await billedOrder(customer, southRep);
  for (const object of BILLING) await force(object, set[object], { owner_id: null });
  // An owner of the other company, so a company taken from the owner would show.
  await force('crm_sales_order', order, { owner_id: eastRep.id });
  await runScheduledFlow(verify, 'billing_owner_fill');
  for (const object of BILLING) {
    const stored = await row(object, set[object]);
    expect([stored?.owner_id, stored?.owning_company_id], object).toEqual([eastRep.id, SOUTH]);
  }
}, 60_000);

describe('an invoice or a payment with no document, on East\'s customer (record 8284547557)', () => {
  const ASKED = ['crm_sales_manager', 'crm_ar_accountant', 'crm_finance_controller'] as const;
  /** Who of East's and South's reads it. */
  const readers = async (object: string, id: string): Promise<string[]> => {
    const got = [];
    for (const unit of [EAST, SOUTH]) {
      for (const position of ASKED) if (await letters(await holds(position, unit), object, id, 'R') === 'R') got.push(`${position} ${unit}`);
    }
    return got;
  };
  const all = (unit: string): string[] => ASKED.map((position) => `${position} ${unit}`);
  const recorded = async (object: 'crm_invoice' | 'crm_payment', unit: string): Promise<string> => {
    const by = await holds('crm_ar_accountant', unit);
    if (unit === SOUTH) await shareForReading(customer, by);
    const made = await send(by, 'POST', `/data/${object}`, { ...billed(object), crm_account: customer });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    return idOf(made);
  };

  it.each(['crm_invoice', 'crm_payment'] as const)('%s: East\'s rep owns it; South\'s stays South\'s, and the top unit\'s becomes East\'s', async (object) => {
    for (const [unit, company] of [[SOUTH, SOUTH], [TOP, EAST], [EAST, EAST]] as const) {
      const id = await recorded(object, unit);
      const stored = await row(object, id);
      expect([stored?.owner_id, stored?.owning_company_id], `recorded in ${unit}`).toEqual([eastRep.id, company]);
      expect(await letters(eastRep, object, id, 'R')).toBe('R');
      expect(await letters(southRep, object, id, 'R')).toBe('-');
      expect(await readers(object, id), `recorded in ${unit}`).toEqual(all(company));
    }
  }, 120_000);

  it('the create answers with the row as stored', async () => {
    const made = await send(await holds('crm_ar_accountant', TOP), 'POST', '/data/crm_payment', { ...billed('crm_payment'), crm_account: customer });
    const stored = await row('crm_payment', idOf(made));
    expect([made.body.record?.owner_id, made.body.record?.owning_company_id, Date.parse(made.body.record?.updated_at)])
      .toEqual([eastRep.id, EAST, new Date(stored?.updated_at).getTime()]);
  }, 60_000);

  it('linked to a document later, or its customer handed over, it stays in the company it has', async () => {
    const top = await holds('crm_ar_accountant', TOP);
    for (const unit of [SOUTH, TOP]) {
      const id = await recorded('crm_payment', unit);
      const had = (await row('crm_payment', id))?.owning_company_id;
      const other = had === EAST ? south : east;
      const linked = await send(top, 'PATCH', `/data/crm_payment/${id}`, { crm_sales_order: other.order });
      expect(linked.status, JSON.stringify(linked.body)).toBe(200);
      const stored = await row('crm_payment', id);
      expect([stored?.owning_company_id, stored?.owner_id], `${unit}: the company stays, the owner is the order's`)
        .toEqual([had, other === south ? southRep.id : eastRep.id]);
    }
  }, 60_000);

  it('a customer of no company gives none', async () => {
    const nowhere = await account();
    const made = await send(await holds('crm_ar_accountant', TOP), 'POST', '/data/crm_payment', { ...billed('crm_payment'), crm_account: nowhere });
    expect([made.status, (await row('crm_payment', idOf(made)))?.owning_company_id ?? null], JSON.stringify(made.body)).toEqual([201, null]);
  }, 60_000);
});

describe('a rule that counts what the writer cannot open, and names none of it', () => {
  let finance: Person;
  beforeAll(async () => {
    finance = await holds('crm_ar_accountant', SOUTH);
    await shareForReading(customer, finance);
  });
  const SECRET = 777;

  it('invoice_number_unique_unseen: a number East issued to the customer is refused, and only the number is repeated', async () => {
    const number = String((await row('crm_invoice', east.set.crm_invoice))?.invoice_number);
    const fresh = await send(finance, 'POST', '/data/crm_invoice', { ...billed('crm_invoice'), crm_account: customer, crm_sales_order: south.order });
    expect(fresh.status, JSON.stringify(fresh.body)).toBe(201);
    const answers = [
      await send(finance, 'POST', '/data/crm_invoice', { ...billed('crm_invoice'), invoice_number: number, crm_account: customer, crm_sales_order: south.order }),
      await send(finance, 'PATCH', `/data/crm_invoice/${idOf(fresh)}`, { invoice_number: number }),
    ];
    const name = String((await row('crm_account', customer))?.name);
    for (const answer of answers) {
      expect(refusal(answer), JSON.stringify(answer.body)).toEqual([409, 'DUPLICATE_VALUE']);
      expect(JSON.stringify(answer.body)).toContain('that you cannot open');
      for (const hidden of [name, east.set.crm_invoice, 'East']) expect(JSON.stringify(answer.body)).not.toContain(hidden);
    }
    // One they can open is named, as before.
    const mine = String((await row('crm_invoice', south.set.crm_invoice))?.invoice_number);
    const again = await send(finance, 'POST', '/data/crm_invoice', { ...billed('crm_invoice'), invoice_number: mine, crm_account: customer });
    expect([...refusal(again), JSON.stringify(again.body).includes(`already issued to ${name}`)]).toEqual([409, 'DUPLICATE_VALUE', true]);
  }, 60_000);

  it.each(['crm_invoice', 'crm_payment'] as const)('%s on a plan step of East the head office linked is not moved to another account (invoice_source_unseen, payment_source_unseen)', async (object) => {
    const id = await one(object, { ...billed(object), crm_account: customer, crm_sales_order: south.order });
    await force(object, id, { crm_sales_order: null, crm_billing_milestone: east.set.crm_billing_milestone });
    const elsewhere = await account(southRep);
    const moved = await send(finance, 'PATCH', `/data/${object}/${id}`, { crm_account: elsewhere });
    expect(refusal(moved), JSON.stringify(moved.body)).toEqual([400, 'VALIDATION_FAILED']);
    expect(JSON.stringify(moved.body)).toContain('that you cannot open');
    expect((await row(object, id))?.crm_account).toBe(customer);
    // Without the step it goes.
    const free = await send(finance, 'PATCH', `/data/${object}/${id}`, { crm_account: elsewhere, crm_billing_milestone: null });
    expect(free.status, JSON.stringify(free.body)).toBe(200);
  }, 60_000);

  it('invoice_figures: an order under a contract of East still gives its payment terms', async () => {
    const contract = await document('crm_contract', customer, eastRep, { payment_terms: 'net_60' });
    const { order } = await billedOrder(customer, southRep);
    await force('crm_sales_order', order, { crm_contract: contract });
    expect(await letters(finance, 'crm_contract', contract, 'R'), 'the premise').toBe('-');
    const made = await send(finance, 'POST', '/data/crm_invoice', { ...billed('crm_invoice'), crm_sales_order: order });
    expect([made.status, (await row('crm_invoice', idOf(made)))?.due_date?.slice(0, 10)], JSON.stringify(made.body)).toEqual([201, '2027-01-30']);
  }, 60_000);

  it('invoice_request_billing_reminder: details East invoiced with are not First Use, and only the fields that differ are listed', async () => {
    const info = await one('crm_billing_info', { crm_account: customer, invoice_title: 'Shared', tax_id: 'TX-1', bank_name: 'Bank A' });
    const theirs = await one('crm_invoice_request', { crm_account: customer, crm_sales_order: east.order, crm_billing_info: info });
    await force('crm_invoice_request', theirs, { status: 'to_invoice', invoice_title: 'Shared', tax_id: 'TX-1', bank_name: 'Bank Before' });
    const made = await send(southRep, 'POST', '/data/crm_invoice_request', { crm_sales_order: south.order, crm_billing_info: info });
    expect(made.status, JSON.stringify(made.body)).toBe(201);
    const stored = await row('crm_invoice_request', idOf(made));
    expect([stored?.billing_reminder, stored?.billing_differences]).toEqual([['differs_from_last'], ['bank_name']]);
    expect(JSON.stringify(made.body)).not.toContain('Bank Before');
  }, 60_000);

  describe('invoice_named_source_open, invoice_request_named_source_open: naming a record of East is answered as one that does not exist', () => {
    const same = async (who: Person, method: string, path: string, body: (id: string) => Rec, hidden: string): Promise<void> => {
      const nowhere = await send(who, method, path, body('nowhere'));
      const answer = await send(who, method, path, body(hidden));
      expect(refusal(answer), JSON.stringify(answer.body)).toEqual([400, 'VALIDATION_FAILED']);
      expect(JSON.stringify(answer.body)).toBe(JSON.stringify(nowhere.body));
    };

    it('an invoice on a request', async () => {
      const request = await one('crm_invoice_request', { crm_account: customer, crm_sales_order: east.order });
      for (const status of ['draft', 'to_invoice']) {
        await force('crm_invoice_request', request, { status, total_amount: SECRET });
        const doc = { ...billed('crm_invoice'), amount: 99_999 };
        await same(finance, 'POST', '/data/crm_invoice', (id) => ({ ...doc, crm_invoice_request: id }), request);
      }
    }, 60_000);

    it('an invoice on an account of East, with a number used there', async () => {
      const hidden = await account(eastRep);
      const doc = { ...billed('crm_invoice') };
      await one('crm_invoice', { ...doc, crm_account: hidden });
      await same(finance, 'POST', '/data/crm_invoice', (id) => ({ ...doc, crm_account: id }), hidden);
    }, 60_000);

    it('a request on an account in approval', async () => {
      const pending = await account(eastRep);
      await force('crm_account', pending, { approval_status: 'pending' });
      await same(southRep, 'POST', '/data/crm_invoice_request', (id) => ({ crm_account: id }), pending);
    }, 60_000);

    it('a request moved onto an order and submitted in one write', async () => {
      const request = idOf(await send(southRep, 'POST', '/data/crm_invoice_request', { crm_sales_order: south.order }));
      await one('crm_invoice_request_line', { crm_invoice_request: request, item_name: 'x', quantity: 1, unit_price: 99_999, tax_rate: 13 });
      const submit = { status: 'in_approval', invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', invoice_title: 'T', tax_id: 'X', receiving_email: 'a@b.test' };
      await same(southRep, 'PATCH', `/data/crm_invoice_request/${request}`, (id) => ({ ...submit, crm_sales_order: id }), east.order);
    }, 60_000);
  });

  describe('the script buttons answer on a record of East as on one that does not exist', () => {
    const press = (who: Person, action: string, recordId: string, params: Rec) => send(who, 'POST', `/actions/${action}`, { recordId, params });

    it('Register Invoice', async () => {
      const request = await one('crm_invoice_request', { crm_account: customer, crm_sales_order: east.order });
      await one('crm_invoice_request_line', { crm_invoice_request: request, item_name: 'x', quantity: 1, unit_price: 10, tax_rate: 13 });
      await force('crm_invoice_request', request, { status: 'to_invoice' });
      const params = { invoice_number: 'B3069-SCRIPT', issue_date: '2026-12-01', ...INVOICE_KIND };
      const answer = await press(finance, 'crm_invoice_request/register_invoice', request, params);
      expect(refusal(answer), JSON.stringify(answer.body)).toEqual([404, 'RECORD_NOT_FOUND']);
      expect((await press(await holds('crm_ar_accountant', EAST), 'crm_invoice_request/register_invoice', request, params)).status).toBe(200);
    }, 60_000);

    it('Register Red Reversal', async () => {
      const invoice = await one('crm_invoice', { ...billed('crm_invoice'), crm_account: customer, crm_sales_order: east.order });
      const answer = await press(finance, 'crm_invoice/register_red_reversal', invoice, {
        red_invoice_number: 'R-1', red_issue_date: '2026-12-02', red_confirmation_number: 'C-1', red_initiator: 'seller', red_confirmation_status: 'not_needed',
      });
      expect(refusal(answer), JSON.stringify(answer.body)).toEqual([404, 'RECORD_NOT_FOUND']);
    }, 60_000);

    it('Copy from Order Lines, by a requester whose order is now East\'s', async () => {
      const request = idOf(await send(southRep, 'POST', '/data/crm_invoice_request', { crm_sales_order: south.order }));
      await force('crm_invoice_request', request, { crm_sales_order: east.order, owner_id: eastRep.id, owning_company_id: EAST });
      expect(await letters(southRep, 'crm_invoice_request', request, 'R')).toBe('-');
      const answer = await press(southRep, 'crm_invoice_request/copy_order_lines', request, { tax_rate: 13 });
      expect(refusal(answer), JSON.stringify(answer.body)).toEqual([404, 'RECORD_NOT_FOUND']);
    }, 60_000);
  });

  it('Record Payment on a step of East\'s order with a customer East\'s finance cannot open', async () => {
    const theirs = await account(southRep);
    const contract = await document('crm_contract', theirs, southRep);
    const { order, set } = await billedOrder(theirs, eastRep);
    await force('crm_sales_order', order, { crm_contract: contract });
    await force('crm_billing_milestone', set.crm_billing_milestone, { crm_contract: contract });
    const by = await holds('crm_ar_accountant', EAST);
    expect([await letters(by, 'crm_account', theirs, 'R'), await letters(by, 'crm_contract', contract, 'R')], 'the premise').toEqual(['-', '-']);
    const run = await verify.flows.run('billing_milestone_record_payment', { recordId: set.crm_billing_milestone, objectName: 'crm_billing_milestone' }, { as: by.token });
    const done = (await verify.flows.resume(run as never, { paymentDate: '2026-12-05', amount: 7, method: 'other' }, { as: by.token })) as Rec;
    const made = (await verify.rows('crm_payment', { crm_sales_order: order })).find((r) => Number(r.amount) === 7);
    expect([made?.crm_account, made?.crm_contract, made?.owner_id, made?.owning_company_id], JSON.stringify(done).slice(0, 600)).toEqual([theirs, contract, eastRep.id, EAST]);
  }, 60_000);
});
