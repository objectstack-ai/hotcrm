// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { bootStackOnce, type VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { bootOptions, committedFile, seedClaimSettled, signUpPerson, switchFlow, type Person } from './helpers/verify-stack';
import { KIND_CELLS, KIND_HEADER } from './helpers/invoice-kind';

/**
 * Which company a document belongs to, and whose ERP number it carries, in a
 * group of two companies (hotcrm#3067), and that a new owner does not move it (hotcrm#3069).
 *
 *   Group (division, top)
 *   ├─ East (company)      ed, eva (finance)
 *   ├─ South (company)     sam, sofia (finance)
 *   └─ Finance (department)  hank — the head office, of no company
 *
 * The customer belongs to East, whose rep entered it, and the whole group
 * sells to it. A document of the customer belongs to the company of the
 * document it is made from, whoever writes it, and an ERP number is one per
 * company.
 *
 * A second company needs the Enterprise licence; `companies: 'any-number'` is
 * the platform's own stand-in for it in a test stack. One company, and none,
 * run on the community edition: `company-documents-one-company.test.ts`.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
const EAST = 'co_east';
const SOUTH = 'co_south';

let verify: VerifyStack;
let admin: string;
let ed: Person;
let eva: Person;
let sam: Person;
let sofia: Person;
let hank: Person;
let customer: Rec;
let contact: Rec;
let k = 0;

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 20_000, interval: 100 });
const send = async (who: Person, method: 'GET' | 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, method, `/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: unknown): Promise<Rec> => (await verify.rows(object, { id: String(id) }))[0] as Rec;
/** Create over REST as `who`, and read the stored row. */
const create = async (who: Person, object: string, doc: Rec): Promise<Rec> => {
  const res = await send(who, 'POST', `data/${object}`, doc);
  expect(res.status, `${object}: ${JSON.stringify(res.body)}`).toBe(201);
  return row(object, res.body.id ?? res.body.data?.id ?? res.body.record?.id);
};
const company = (r: Rec | undefined): unknown => r?.owning_company_id ?? null;

const deal = (who: Person, extra: Rec = {}): Promise<Rec> => create(who, 'crm_opportunity', {
  name: `Deal ${++k}`, crm_account: customer.id, stage: 'proposal', amount: 1_000, close_date: '2027-06-30', ...extra,
});
const order = (who: Person, extra: Rec = {}): Promise<Rec> => create(who, 'crm_sales_order', {
  name: `Order ${++k}`, crm_account: customer.id, crm_contact: contact.id, order_date: '2026-12-01', subtotal: 1_000, ...extra,
});
const invoiceDoc = (extra: Rec = {}): Rec => ({
  invoice_number: `CO-${++k}`, crm_account: customer.id, issue_date: '2026-12-01', amount: 100,
  invoice_type: 'vat_special', invoice_medium: 'paper', ...extra,
});
const importAs = (who: Person, object: string, mappingName: string, lines: string[]) =>
  send(who, 'POST', `data/${object}/import`, { mappingName, format: 'csv', csv: `${lines.join('\n')}\n` });
const invoices = (who: Person, rows: string[]) =>
  importAs(who, 'crm_invoice', 'crm_invoice_import', [`ERP Reference,Owning Company,Invoice Number,Account,Order,Issue Date,Total (Tax Incl.),Status,${KIND_HEADER}`, ...rows]);
const outcome = (res: { status: number; body: Rec }): string[] =>
  ((res.body.results ?? res.body.data?.results ?? []) as Rec[]).map((r) => r.code ?? r.action);
/** The stored rows of one ERP number, as `company: amount`, sorted. */
const held = async (object: string, erpRef: string): Promise<string[]> =>
  (await verify.rows(object, { erp_ref: erpRef })).map((r) => `${company(r) ?? 'none'}: ${r.amount}`).sort();

beforeAll(async () => {
  verify = await bootStackOnce(artifact, bootOptions({ companies: 'any-number' }));
  await seedClaimSettled(verify);
  admin = await verify.signIn();
  const person = (key: string, positions: string[], permissionSets: string[]) =>
    signUpPerson(verify, `${key}@company-documents.test`, { name: key, positions, permissionSets });
  ed = await person('ed', ['crm_sales_manager'], ['sales_manager']);
  sam = await person('sam', ['crm_sales_manager'], ['sales_manager']);
  eva = await person('eva', ['crm_ar_accountant'], ['ar_accountant']);
  sofia = await person('sofia', ['crm_ar_accountant'], ['ar_accountant']);
  hank = await person('hank', ['crm_ar_accountant'], ['ar_accountant']);

  const organization_id = String((await verify.contextFor(admin)).tenantId);
  const unit = (id: string, name: string, kind: string, parent?: string) => verify.seed('sys_business_unit', [{
    id, name, kind, active: true, organization_id, ...(parent ? { parent_business_unit_id: parent } : {}),
  }]);
  await unit('co_group', 'Group', 'division');
  await unit(EAST, 'East', 'company', 'co_group');
  await unit(SOUTH, 'South', 'company', 'co_group');
  await unit('co_finance', 'Finance', 'department', 'co_group');
  for (const [who, to] of [[ed, EAST], [eva, EAST], [sam, SOUTH], [sofia, SOUTH], [hank, 'co_finance']] as const) {
    await verify.seed('sys_business_unit_member', [{ user_id: who.id, business_unit_id: to, is_primary: true }]);
  }

  customer = await create(ed, 'crm_account', { name: 'Shared Customer', type: 'prospect', billing_address: { country: 'JP' } });
  contact = await create(ed, 'crm_contact', { first_name: 'Cho', last_name: 'Shared', email: 'cho@company-documents.test', crm_account: customer.id });
  // The account's own approval is another suite's subject.
  await verify.hooks.run('crm_account', 'update', { id: customer.id, approval_status: 'approved' }, { system: true });
}, 240_000);

describe('one customer for the whole group', () => {
  it('belongs to the company that entered it, with its contacts', () => {
    expect([company(customer), company(contact)]).toEqual([EAST, EAST]);
  });

  it('South cannot create a customer of the same name, or a contact of the same email', async () => {
    const twin = await send(sam, 'POST', 'data/crm_account', { name: 'Shared Customer', type: 'prospect', billing_address: { country: 'JP' } });
    expect([twin.status, JSON.stringify(twin.body).includes('UNIQUE_VIOLATION')], JSON.stringify(twin.body)).toEqual([409, true]);
    const person = await send(sam, 'POST', 'data/crm_contact', { first_name: 'Cho', last_name: 'Again', email: 'cho@company-documents.test', crm_account: customer.id });
    expect(person.status, JSON.stringify(person.body)).toBe(409);
    expect(await verify.rows('crm_account', { name: 'Shared Customer' })).toHaveLength(1);
  });
});

describe('a document belongs to the company of the document it is made from', () => {
  it('South sells to East\'s customer: every document of the deal is South\'s, whoever writes it', async () => {
    const opportunity = await deal(sam);
    expect(company(opportunity)).toBe(SOUTH);
    // Written by East's manager, so none of these is the writer's company.
    const quote = await create(ed, 'crm_quote', { name: 'Q', crm_account: customer.id, crm_opportunity: opportunity.id, expiration_date: '2027-12-31' });
    const sold = await order(ed, { crm_opportunity: opportunity.id });
    const [contract] = await verify.seed('crm_contract', [{
      name: 'C', crm_account: customer.id, crm_contact: contact.id, crm_sales_order: sold.id, owner_id: ed.id, status: 'draft',
      contract_term_months: 12, start_date: '2027-01-01', end_date: '2027-12-31', contract_value: 1_000,
    }]);
    const [step] = await verify.seed('crm_billing_milestone', [{ name: 'S', crm_sales_order: sold.id, crm_account: customer.id, planned_amount: 1_000, planned_date: '2027-01-31' }]);
    const [request] = await verify.seed('crm_invoice_request', [{ crm_sales_order: sold.id, crm_account: customer.id, owner_id: ed.id, requested_by: ed.id }]);
    const [project] = await verify.seed('crm_project', [{ name: 'P', crm_account: customer.id, crm_sales_order: sold.id, owner_id: ed.id, status: 'draft' }]);
    // The head office registers the invoice and the payment.
    const invoice = await create(hank, 'crm_invoice', invoiceDoc({ crm_sales_order: sold.id }));
    const payment = await create(hank, 'crm_payment', { crm_account: customer.id, crm_invoice: invoice.id, payment_date: '2026-12-02', amount: 50, method: 'bank_transfer' });
    const stored = {
      quote, order: sold, invoice, payment,
      contract: await row('crm_contract', contract!.id), step: await row('crm_billing_milestone', step!.id),
      request: await row('crm_invoice_request', request!.id), project: await row('crm_project', project!.id),
    };
    expect(Object.fromEntries(Object.entries(stored).map(([name, r]) => [name, company(r)]))).toEqual({
      quote: SOUTH, order: SOUTH, invoice: SOUTH, payment: SOUTH, contract: SOUTH, step: SOUTH, request: SOUTH, project: SOUTH,
    });
  });

  it('with no source document it is its owner\'s company, never the customer\'s', async () => {
    const own = await order(sam);
    expect(company(own)).toBe(SOUTH);
    // The head office's owner is of no company: the document names none.
    expect(company(await create(hank, 'crm_invoice', invoiceDoc()))).toBeNull();
  });

  it('an accepted quote of South makes an order, a contract draft and a billing plan of South', async () => {
    await switchFlow(verify, 'quote_accepted_contract_draft', true);
    try {
      // No deal: the order can take the company from the quote alone.
      const quote = await create(sam, 'crm_quote', {
        name: 'Accepted', crm_account: customer.id, crm_contact: contact.id, subtotal: 5_000, status: 'draft', expiration_date: '2027-12-31',
      });
      expect(company(quote)).toBe(SOUTH);
      // Handed to East before it is accepted: the owner no longer says South.
      await verify.hooks.run('crm_quote', 'update', { id: quote.id, owner_id: ed.id }, { system: true });
      const accepted = await send(ed, 'PATCH', `data/crm_quote/${quote.id}`, { status: 'accepted', signed_copy: await committedFile(verify, ed.id) });
      expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
      const made = await settle(async () => {
        const [o] = await verify.rows('crm_sales_order', { crm_quote: quote.id });
        expect(o, 'the order').toBeTruthy();
        return o as Rec;
      });
      expect(company(made)).toBe(SOUTH);
      const draft = await settle(async () => {
        const [c] = await verify.rows('crm_contract', { crm_account: customer.id, contract_value: 5_000 });
        expect(c, 'the contract draft').toBeTruthy();
        return c as Rec;
      });
      expect([company(draft), draft.owner_id]).toEqual([SOUTH, ed.id]);

      await verify.hooks.run('crm_sales_order', 'update', { id: made.id, status: 'confirmed' }, { system: true });
      const plan = await settle(async () => {
        const steps = await verify.rows('crm_billing_milestone', { crm_sales_order: made.id });
        expect(steps.length, 'the generated plan').toBeGreaterThan(0);
        return steps;
      });
      expect(plan.map(company)).toEqual(plan.map(() => SOUTH));
    } finally {
      await switchFlow(verify, 'quote_accepted_contract_draft', false);
    }
  });
});

/**
 * hotcrm#3069: the owner is the owner of the order, the contract or, with
 * neither, the customer. Another owner is not another company.
 */
describe('a new owner of the document does not move the company of its rows', () => {
  const both = async (object: string, id: unknown): Promise<unknown[]> => {
    const r = await row(object, id);
    return [company(r), r.owner_id];
  };
  const changeOwner = async (object: string, id: string, to: Person): Promise<void> => {
    const res = await verify.apiAs(admin, 'POST', `/data/${object}/${id}/change-owner`, { ownerId: to.id });
    expect(res.status, await res.clone().text()).toBe(200);
  };

  it('an order and a contract of South go to a person of East: their rows follow, and stay South\'s', async () => {
    const sold = await order(sam);
    const [contract] = await verify.seed('crm_contract', [{
      name: 'Follow', crm_account: customer.id, crm_contact: contact.id, owner_id: sam.id, status: 'draft',
      contract_term_months: 12, start_date: '2027-01-01', end_date: '2027-12-31', contract_value: 1_000,
    }]);
    const made: [string, unknown][] = [];
    for (const source of [{ crm_sales_order: sold.id }, { crm_contract: contract!.id }]) {
      made.push(
        ['crm_billing_milestone', (await create(ed, 'crm_billing_milestone', { name: 'F', crm_account: customer.id, planned_amount: 1, planned_date: '2027-01-31', ...source })).id],
        ['crm_invoice_request', (await create(ed, 'crm_invoice_request', { crm_account: customer.id, ...source })).id],
        ['crm_invoice', (await create(hank, 'crm_invoice', invoiceDoc(source))).id],
        ['crm_payment', (await create(hank, 'crm_payment', { crm_account: customer.id, payment_date: '2026-12-02', amount: 1, method: 'bank_transfer', ...source })).id],
      );
    }
    const now = () => Promise.all(made.map(([object, id]) => both(object, id)));
    expect(await now()).toEqual(made.map(() => [SOUTH, sam.id]));
    await changeOwner('crm_sales_order', sold.id, ed);
    await changeOwner('crm_contract', String(contract!.id), ed);
    await settle(async () => expect(await now()).toEqual(made.map(() => [SOUTH, ed.id])));
  });

  it('a deposit with no document: the salesperson of the customer has it, in the company of the person who entered it', async () => {
    const shared = await create(ed, 'crm_account', { name: 'Deposit Customer', type: 'prospect', billing_address: { country: 'JP' } });
    const deposit = await create(sofia, 'crm_payment', { crm_account: shared.id, payment_date: '2026-12-02', amount: 1, method: 'bank_transfer' });
    expect(await both('crm_payment', deposit.id)).toEqual([SOUTH, ed.id]);
    await changeOwner('crm_account', shared.id, sam);
    await settle(async () => expect(await both('crm_payment', deposit.id)).toEqual([SOUTH, sam.id]));
    const east = await create(eva, 'crm_payment', { crm_account: shared.id, payment_date: '2026-12-02', amount: 1, method: 'bank_transfer' });
    expect(await both('crm_payment', east.id)).toEqual([EAST, sam.id]);
  });

  it('a payment of one order on a plan step of another: the company of the step, the owner of its own order', async () => {
    const [east, south] = [await order(ed), await order(sam)];
    const step = await create(sam, 'crm_billing_milestone', { name: 'S', crm_account: customer.id, crm_sales_order: south.id, planned_amount: 1, planned_date: '2027-01-31' });
    const mixed = await send(hank, 'POST', 'data/crm_payment', {
      crm_account: customer.id, crm_sales_order: east.id, crm_billing_milestone: step.id, payment_date: '2026-12-02', amount: 1, method: 'bank_transfer',
    });
    expect(mixed.status, JSON.stringify(mixed.body)).toBe(201);
    expect(await both('crm_payment', mixed.body.id ?? mixed.body.record?.id)).toEqual([SOUTH, ed.id]);
  });
});

describe('an ERP number is one per company', () => {
  it('two companies hold the same invoice, payment and order reference; one company does not hold it twice', async () => {
    const pay = (extra: Rec) => ({ crm_account: customer.id, payment_date: '2026-12-02', amount: 10, method: 'bank_transfer', ...extra });
    for (const [object, write, first, second] of [
      ['crm_invoice', () => invoiceDoc({ erp_ref: 'DUP-1' }), eva, sofia],
      ['crm_payment', () => pay({ erp_ref: 'DUP-1' }), eva, sofia],
      ['crm_sales_order', () => ({ name: 'Ref', crm_account: customer.id, order_date: '2026-12-01', external_ref: 'DUP-1' }), ed, sam],
    ] as const) {
      expect(company(await create(first, object, write())), object).toBe(EAST);
      expect(company(await create(second, object, write())), object).toBe(SOUTH);
      const again = await send(second, 'POST', `data/${object}`, write());
      expect([again.status, JSON.stringify(again.body).includes('UNIQUE_VIOLATION')], `${object}: ${JSON.stringify(again.body)}`).toEqual([409, true]);
    }
  });

  it('each company\'s finance imports its own INV-001: two invoices, and each file updates its own', async () => {
    const line = (amount: number, number: string) => `INV-001,,${number},Shared Customer,,2026-12-01,${amount},Issued,${KIND_CELLS}`;
    expect(outcome(await invoices(eva, [line(100, 'E-001')]))).toEqual(['created']);
    expect(outcome(await invoices(sofia, [line(200, 'S-001')]))).toEqual(['created']);
    expect(await held('crm_invoice', 'INV-001')).toEqual([`${EAST}: 100`, `${SOUTH}: 200`]);
    expect(outcome(await invoices(sofia, [line(250, 'S-001')]))).toEqual(['updated']);
    expect(await held('crm_invoice', 'INV-001')).toEqual([`${EAST}: 100`, `${SOUTH}: 250`]);
  });

  it('an order file matched by External Reference updates the order of its own company', async () => {
    // HotCRM ships no order mapping: the general import, matched by the reference.
    const load = (who: Person, subtotal: number) => send(who, 'POST', 'data/crm_sales_order/import', {
      format: 'json', writeMode: 'upsert', matchFields: ['external_ref'],
      rows: [{ external_ref: 'WEB-1', name: 'Web order', crm_account: 'Shared Customer', order_date: '2026-12-01', subtotal }],
    });
    const first = await load(ed, 100);
    expect(outcome(first), JSON.stringify(first.body)).toEqual(['created']);
    expect(outcome(await load(sam, 200))).toEqual(['created']);
    expect(outcome(await load(sam, 250))).toEqual(['updated']);
    const stored = await verify.rows('crm_sales_order', { external_ref: 'WEB-1' });
    expect(stored.map((r) => [company(r), Number(r.subtotal)]).sort()).toEqual([[EAST, 100], [SOUTH, 250]]);
  });

  it('the tax Invoice Number stays one per customer, whichever company issues it', async () => {
    const number = `TAX-${++k}`;
    expect(company(await create(eva, 'crm_invoice', invoiceDoc({ invoice_number: number })))).toBe(EAST);
    const second = await send(sofia, 'POST', 'data/crm_invoice', invoiceDoc({ invoice_number: number }));
    expect([second.status, second.body.code], JSON.stringify(second.body)).toEqual([409, 'DUPLICATE_VALUE']);
  });

  it('the head office imports one file for both: each row goes to the company of its order', async () => {
    const east = await order(ed);
    const south = await order(sam);
    const file = (a: number, b: number) => [
      `INV-002,,E-002,,${east.order_number},2026-12-01,${a},Issued,${KIND_CELLS}`,
      `INV-002,,S-002,,${south.order_number},2026-12-01,${b},Issued,${KIND_CELLS}`,
    ];
    const first = await invoices(hank, file(10, 20));
    expect(outcome(first), JSON.stringify(first.body)).toEqual(['created', 'created']);
    expect(outcome(await invoices(hank, file(11, 21)))).toEqual(['updated', 'updated']);
    expect(await held('crm_invoice', 'INV-002')).toEqual([`${EAST}: 11`, `${SOUTH}: 21`]);

    const receipts = (a: number, b: number) => importAs(hank, 'crm_payment', 'crm_payment_import', [
      'ERP Reference,Owning Company,Account,Order,Payment Date,Amount,Method',
      `RCPT-1,,,${east.order_number},2026-12-05,${a},Bank Transfer`,
      `RCPT-1,,,${south.order_number},2026-12-05,${b},Bank Transfer`,
    ]);
    expect(outcome(await receipts(1, 2))).toEqual(['created', 'created']);
    expect(outcome(await receipts(3, 4))).toEqual(['updated', 'updated']);
    expect(await held('crm_payment', 'RCPT-1')).toEqual([`${EAST}: 3`, `${SOUTH}: 4`]);
  });

  it('the Owning Company column names it, for a person who reaches that company', async () => {
    const line = (to: string) => `INV-003,${to},N-003,Shared Customer,,2026-12-01,30,Issued,${KIND_CELLS}`;
    // Hank is of no company and may name none.
    const refused = await invoices(hank, [line('South')]);
    expect(outcome(refused), JSON.stringify(refused.body)).toEqual(['PERMISSION_DENIED']);
    expect(await held('crm_invoice', 'INV-003')).toEqual([]);
    // A member of both companies names either.
    const both = await signUpPerson(verify, 'both@company-documents.test', { name: 'both', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
    await verify.seed('sys_business_unit_member', [
      { user_id: both.id, business_unit_id: EAST, is_primary: true }, { user_id: both.id, business_unit_id: SOUTH, is_primary: false },
    ]);
    expect(outcome(await invoices(both, [line('South'), line('East')]))).toEqual(['created', 'created']);
    expect(await held('crm_invoice', 'INV-003')).toEqual([`${EAST}: 30`, `${SOUTH}: 30`]);
  });
});
