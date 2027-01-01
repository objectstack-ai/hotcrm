// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, afterAll, beforeAll, vi } from 'vitest';
import { bootStackOnce, type VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import { bootOptions, committedFile, grantQuoteApproval, seedClaimSettled, signUpPerson, switchFlow, type Person } from './helpers/verify-stack';
import { KIND_CELLS, KIND_HEADER } from './helpers/invoice-kind';

/**
 * Which company a document belongs to, and whose ERP number it carries, in a
 * group of two companies (hotcrm#3067), and that a new owner does not move it (hotcrm#3069).
 *
 *   Group (division, top)
 *   ├─ East (company)      ed, eva (finance)
 *   ├─ South (company)     sam, sofia (finance)
 *   └─ hank (finance)      the head office, of no company
 *
 * The customer belongs to East, whose manager entered it. South sells to it
 * too, so East shares it with South's manager and South's finance: a position
 * held in South reaches South's records alone (hotcrm#3069). A document of the customer belongs to the company of the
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
/** Another company's record reaches a person when somebody who reaches it shares it. */
const share = async (who: Person, object: string, record: Rec, to: Person, accessLevel: 'read' | 'edit'): Promise<void> => {
  const res = await send(who, 'POST', `data/${object}/${record.id}/shares`, { recipientType: 'user', recipientId: to.id, accessLevel });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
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
const payments = (who: Person, rows: string[]) =>
  importAs(who, 'crm_payment', 'crm_payment_import', ['ERP Reference,Owning Company,Account,Order,Payment Date,Amount,Method', ...rows]);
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
  for (const [who, to] of [[ed, EAST], [eva, EAST], [sam, SOUTH], [sofia, SOUTH], [hank, 'co_group']] as const) {
    await verify.seed('sys_business_unit_member', [{ user_id: who.id, business_unit_id: to, is_primary: true }]);
  }

  customer = await create(ed, 'crm_account', { name: 'Shared Customer', type: 'prospect', billing_address: { country: 'JP' } });
  await share(ed, 'crm_account', customer, sam, 'edit');
  await share(ed, 'crm_account', customer, sofia, 'read');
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
    await share(sam, 'crm_opportunity', opportunity, ed, 'read');
    const quote = await create(ed, 'crm_quote', { name: 'Q', crm_account: customer.id, crm_opportunity: opportunity.id, expiration_date: '2027-12-31' });
    const sold = await order(ed, { crm_opportunity: opportunity.id });
    const [contract] = await verify.seed('crm_contract', [{
      name: 'C', crm_account: customer.id, crm_contact: contact.id, crm_sales_order: sold.id, owner_id: ed.id, status: 'draft',
      contract_term_months: 12, start_date: '2027-01-01', end_date: '2027-12-31', contract_value: 1_000,
    }]);
    const [step] = await verify.seed('crm_billing_milestone', [{ name: 'S', crm_sales_order: sold.id, crm_account: customer.id, planned_amount: 1_000, planned_date: '2027-01-31' }]);
    const [request] = await verify.seed('crm_invoice_request', [{ crm_sales_order: sold.id, crm_account: customer.id, owner_id: ed.id, requested_by: ed.id }]);
    // The head office registers the invoice and the payment.
    const invoice = await create(hank, 'crm_invoice', invoiceDoc({ crm_sales_order: sold.id }));
    const payment = await create(hank, 'crm_payment', { crm_account: customer.id, crm_invoice: invoice.id, payment_date: '2026-12-02', amount: 50, method: 'bank_transfer' });
    const stored = {
      quote, order: sold, invoice, payment,
      contract: await row('crm_contract', contract!.id), step: await row('crm_billing_milestone', step!.id),
      request: await row('crm_invoice_request', request!.id),
    };
    expect(Object.fromEntries(Object.entries(stored).map(([name, r]) => [name, company(r)]))).toEqual({
      quote: SOUTH, order: SOUTH, invoice: SOUTH, payment: SOUTH, contract: SOUTH, step: SOUTH, request: SOUTH,
    });
  });

  it('with no source document it is its owner\'s company, and one of no company takes the customer\'s', async () => {
    const own = await order(sam);
    expect(company(own)).toBe(SOUTH);
    // Hank is of no company: his invoice would have none (hotcrm#3069, record 8284547557).
    const invoice = await create(hank, 'crm_invoice', invoiceDoc());
    expect(company(await row('crm_invoice', invoice.id))).toBe(EAST);
  });

  it('an accepted quote of South makes an order, a contract draft and a billing plan of South', async () => {
    await switchFlow(verify, 'quote_accepted_contract_draft', true);
    try {
      // No deal, and below the quote goes to East's owner: only the quote says South.
      const quote = await create(sam, 'crm_quote', {
        name: 'Accepted', crm_account: customer.id, crm_contact: contact.id, subtotal: 5_000, status: 'draft', expiration_date: '2027-12-31',
      });
      expect(company(quote)).toBe(SOUTH);
      // Handed to East before it is accepted: the owner no longer says South.
      await verify.hooks.run('crm_quote', 'update', { id: quote.id, owner_id: ed.id }, { system: true });
      await grantQuoteApproval(verify, String(quote.id)); // no lines, so its discount cannot be judged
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

describe('the contract an accepted quote drafts is of the quote\'s company, not of the deal\'s', () => {
  beforeAll(() => switchFlow(verify, 'quote_accepted_contract_draft', true));
  afterAll(() => switchFlow(verify, 'quote_accepted_contract_draft', false));

  /** `who` accepts `quote`; the company of the order and of the contract, once the order names the contract. */
  const accept = async (who: Person, quote: Rec): Promise<{ order: unknown; contract: unknown }> => {
    await grantQuoteApproval(verify, String(quote.id));
    const accepted = await send(who, 'PATCH', `data/crm_quote/${quote.id}`, { status: 'accepted', signed_copy: await committedFile(verify, who.id) });
    expect(accepted.status, JSON.stringify(accepted.body)).toBe(200);
    const made = await settle(async () => {
      const [o] = await verify.rows('crm_sales_order', { crm_quote: quote.id });
      expect(o?.crm_contract, 'the order names the drafted contract').toBeTruthy();
      return o as Rec;
    });
    return { order: company(made), contract: company(await row('crm_contract', made.crm_contract)) };
  };
  const quoteOn = (who: Person, opportunity: Rec, extra: Rec = {}): Promise<Rec> => create(who, 'crm_quote', {
    name: `Quote ${++k}`, crm_account: customer.id, crm_contact: contact.id, crm_opportunity: opportunity.id,
    subtotal: 1_000, status: 'draft', expiration_date: '2027-12-31', ...extra,
  });

  it('when the deal moved to East after South quoted it', async () => {
    const opportunity = await deal(sam);
    const quote = await quoteOn(sam, opportunity);
    await verify.hooks.run('crm_opportunity', 'update', { id: opportunity.id, owning_company_id: EAST }, { system: true });
    expect([company(quote), company(await row('crm_opportunity', opportunity.id))]).toEqual([SOUTH, EAST]);
    expect(await accept(sam, quote)).toEqual({ order: SOUTH, contract: SOUTH });
  });

  it('when a seller of both companies chose South on a quote of an East deal', async () => {
    const seller = await signUpPerson(verify, 'seller@company-documents.test', { name: 'seller', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'] });
    await verify.seed('sys_business_unit_member', [
      { user_id: seller.id, business_unit_id: EAST, is_primary: true }, { user_id: seller.id, business_unit_id: SOUTH, is_primary: false },
    ]);
    const opportunity = await deal(seller);
    const quote = await quoteOn(seller, opportunity, { owning_company_id: SOUTH });
    expect([company(opportunity), company(quote)]).toEqual([EAST, SOUTH]);
    expect(await accept(seller, quote)).toEqual({ order: SOUTH, contract: SOUTH });
  });
});

/**
 * Every record with the documents its company is read from, in order: the
 * confirmed table (hotcrm#3069), and the order the declarations hold it in.
 */
const SOURCES: Record<string, string[]> = {
  crm_quote: ['crm_opportunity'],
  // The Source Quote, and its place before the two others, is the revenue
  // module's (`src/revenue/extensions/sales-order-quote.extension.ts`).
  crm_sales_order: ['crm_quote', 'crm_contract', 'crm_opportunity'],
  crm_contract: ['crm_sales_order', 'crm_opportunity'],
  crm_billing_milestone: ['crm_sales_order', 'crm_contract'],
  crm_invoice_request: ['crm_sales_order', 'crm_contract'],
  crm_invoice: ['crm_invoice_request', 'crm_sales_order', 'crm_contract'],
  crm_payment: ['crm_invoice', 'crm_billing_milestone', 'crm_sales_order', 'crm_contract'],
};

/**
 * One source at a time is South's and every later one East's, as the customer
 * is; the owner is the head office's, of no company. So a source left out of
 * its list, or moved behind another, gives East or nothing.
 */
describe('which document decides, when the sources belong to different companies', () => {
  /** What each document needs besides its links. The company is named, so nothing is inherited here. */
  const filled = (object: string): Rec => ({
    crm_opportunity: { name: `Source ${++k}`, stage: 'proposal', amount: 1_000, close_date: '2027-06-30' },
    crm_quote: { name: `Source ${++k}`, status: 'draft', expiration_date: '2027-12-31' },
    crm_sales_order: { name: `Source ${++k}`, crm_contact: contact.id, order_date: '2026-12-01', subtotal: 1_000 },
    crm_contract: {
      name: `Source ${++k}`, crm_contact: contact.id, status: 'draft',
      contract_term_months: 12, start_date: '2027-01-01', end_date: '2027-12-31', contract_value: 1_000,
    },
    crm_billing_milestone: { name: `Source ${++k}`, planned_amount: 1_000, planned_date: '2027-01-31' },
    crm_invoice_request: { requested_by: hank.id, status: 'to_invoice', total_amount: 500 },
    crm_invoice: { invoice_number: `CO-${++k}`, issue_date: '2026-12-01', amount: 100, invoice_type: 'vat_special', invoice_medium: 'paper' },
    crm_payment: { payment_date: '2026-12-02', amount: 10, method: 'bank_transfer' },
  })[object] as Rec;
  const write = async (object: string, links: Rec): Promise<Rec> => {
    const [made] = await verify.seed(object, [{ crm_account: customer.id, owner_id: hank.id, ...filled(object), ...links }]);
    return row(object, made!.id);
  };

  it.each(Object.entries(SOURCES).flatMap(([object, sources]) => sources.map((source, at) => [object, source, sources.slice(at + 1)] as const)))(
    '%s: %s before %j', async (object, source, later) => {
      // Written last to first, each naming the later ones it can: the
      // documents of one row have to agree with each other.
      const links: Rec = {};
      for (const name of [...later].reverse().concat(source)) {
        const own = Object.fromEntries(Object.entries(links).filter(([field]) => SOURCES[name]?.includes(field)));
        const made = await write(name, { ...own, owning_company_id: name === source ? SOUTH : EAST });
        expect(company(made), `fixture: ${name}`).toBe(name === source ? SOUTH : EAST);
        links[name] = made.id;
      }
      expect(company(await write(object, links))).toBe(SOUTH);
    },
  );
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
        ['crm_billing_milestone', (await create(sam, 'crm_billing_milestone', { name: 'F', crm_account: customer.id, planned_amount: 1, planned_date: '2027-01-31', ...source })).id],
        ['crm_invoice_request', (await create(sam, 'crm_invoice_request', { crm_account: customer.id, ...source })).id],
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
    await share(ed, 'crm_account', shared, sofia, 'read');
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

    const receipts = (a: number, b: number) => payments(hank, [
      `RCPT-1,,,${east.order_number},2026-12-05,${a},Bank Transfer`,
      `RCPT-1,,,${south.order_number},2026-12-05,${b},Bank Transfer`,
    ]);
    expect(outcome(await receipts(1, 2))).toEqual(['created', 'created']);
    expect(outcome(await receipts(3, 4))).toEqual(['updated', 'updated']);
    expect(await held('crm_payment', 'RCPT-1')).toEqual([`${EAST}: 3`, `${SOUTH}: 4`]);
  });

  // ObjectStack 19.1.0 looks a number that is unique inside a company up in
  // the company of the row. Where the Order cell would itself decide that
  // company, the importer's company applies, and a readable order of another
  // company with the number refuses the row. An accountant of one company reads
  // its orders alone (hotcrm#3069 part C), so only the head office meets both.
  it('the invoice import\'s Order column finds an External Reference where the company is known, never across companies, and refuses a row whose company is unclear', async () => {
    const shared = await order(ed, { external_ref: 'SHOP-7' });
    const theirs = await order(sam, { external_ref: 'SHOP-7' });
    const eastOnly = await order(ed, { external_ref: 'SHOP-E8' });
    await order(sam, { external_ref: 'SHOP-S8' });
    const line = (erp: string, ref: string, to = '') => `${erp},${to},${erp},,${ref},2026-12-01,10,Issued,${KIND_CELLS}`;
    const answers = (res: { status: number; body: Rec }): unknown[] =>
      ((res.body.results ?? res.body.data?.results ?? []) as Rec[]).map((r) => [r.ok, r.code ?? r.action, r.field ?? null]);
    const NOT_FOUND = [[false, 'reference_not_found', 'crm_sales_order']];
    const stored = async (erp: string): Promise<unknown[]> =>
      (await verify.rows('crm_invoice', { erp_ref: erp })).map((r) => [r.crm_sales_order, company(r)]);

    // Eva's company holds the only SHOP-E8.
    const own = await invoices(eva, [line('INV-REF-1', 'SHOP-E8')]);
    expect(answers(own), JSON.stringify(own.body)).toEqual([[true, 'created', null]]);
    expect(await stored('INV-REF-1')).toEqual([[eastOnly.id, EAST]]);
    // Both companies hold SHOP-7: the row names its company, and finds East's.
    const named = await invoices(eva, [line('INV-REF-2', 'SHOP-7', 'East')]);
    expect(answers(named), JSON.stringify(named.body)).toEqual([[true, 'created', null]]);
    expect(await stored('INV-REF-2')).toEqual([[shared.id, EAST]]);
    // And without it, each accountant finds the order of their own company.
    for (const [who, erp, mine] of [[eva, 'INV-REF-4', [shared.id, EAST]], [sofia, 'INV-REF-5', [theirs.id, SOUTH]]] as const) {
      const res = await invoices(who, [line(erp, 'SHOP-7')]);
      expect(answers(res), JSON.stringify(res.body)).toEqual([[true, 'created', null]]);
      expect(await stored(erp)).toEqual([mine]);
    }

    for (const [who, erp, ref, why] of [
      [eva, 'INV-REF-3', 'SHOP-S8', 'only South holds it: never crossed to'],
      [hank, 'INV-REF-7', 'SHOP-7', 'he reads both, and the row names no company'],
      [hank, 'INV-REF-6', 'SHOP-E8', 'Hank is of no company'],
    ] as const) {
      const res = await invoices(who, [line(erp, ref)]);
      expect(answers(res), `${why}: ${JSON.stringify(res.body)}`).toEqual(NOT_FOUND);
      expect(await stored(erp), why).toEqual([]);
    }
  });

  // Each row answered as [ok, code or action, field].
  const answered = (res: { status: number; body: Rec }): unknown[] =>
    ((res.body.results ?? res.body.data?.results ?? []) as Rec[]).map((r) => [r.ok, r.code ?? r.action, r.field ?? null]);

  // Which named document settles the row's company for the Order cell: one
  // that comes before the order among the row's company sources (the
  // `SOURCES` table above). A document after it, a contract, cannot: the
  // Order cell would itself decide that company first.
  it('the Order column finds an External Reference in the company of an invoice request or a plan step the row names, but not of a contract', async () => {
    await order(ed, { external_ref: 'SHOP-C9' });
    const south = await order(sam, { external_ref: 'SHOP-C9' });
    const [madeContract] = await verify.seed('crm_contract', [{
      name: `C ${++k}`, crm_account: customer.id, crm_contact: contact.id, crm_sales_order: south.id, owner_id: sam.id, status: 'draft',
      contract_term_months: 12, start_date: '2027-01-01', end_date: '2027-12-31', contract_value: 1_000, owning_company_id: SOUTH,
    }]);
    const [madeRequest] = await verify.seed('crm_invoice_request', [{
      crm_sales_order: south.id, crm_account: customer.id, owner_id: sam.id, requested_by: sam.id, status: 'to_invoice', total_amount: 500, owning_company_id: SOUTH,
    }]);
    const stepName = `Step ${++k}`;
    const [madeStep] = await verify.seed('crm_billing_milestone', [{
      name: stepName, crm_sales_order: south.id, crm_account: customer.id, planned_amount: 1_000, planned_date: '2027-01-31', owning_company_id: SOUTH,
    }]);
    const contract = await row('crm_contract', madeContract!.id);
    const request = await row('crm_invoice_request', madeRequest!.id);
    expect([contract, request, await row('crm_billing_milestone', madeStep!.id)].map(company), 'fixture').toEqual([SOUTH, SOUTH, SOUTH]);
    const invoiceFile = (lines: string[]) => importAs(hank, 'crm_invoice', 'crm_invoice_import', [
      `ERP Reference,Owning Company,Invoice Number,Account,Order,Contract,Invoice Request,Issue Date,Total (Tax Incl.),Status,${KIND_HEADER}`, ...lines,
    ]);
    const paymentFile = (lines: string[]) => importAs(hank, 'crm_payment', 'crm_payment_import', [
      'ERP Reference,Owning Company,Account,Order,Contract,Billing Milestone,Payment Date,Amount,Method', ...lines,
    ]);
    const found = async (object: string, erp: string): Promise<unknown[]> =>
      (await verify.rows(object, { erp_ref: erp })).map((r) => [r.crm_sales_order, company(r)]);
    const UNSETTLED = [[false, 'reference_not_found', 'crm_sales_order']];

    // Hank reads both companies, and both hold SHOP-C9; each row names a South document.
    const byRequest = await invoiceFile([`INV-REF-R,,INV-REF-R,,SHOP-C9,,${request.request_number},2026-12-01,10,Issued,${KIND_CELLS}`]);
    expect(answered(byRequest), JSON.stringify(byRequest.body)).toEqual([[true, 'created', null]]);
    expect(await found('crm_invoice', 'INV-REF-R')).toEqual([[south.id, SOUTH]]);
    const byStep = await paymentFile([`RCPT-REF-P,,,SHOP-C9,,${stepName},2026-12-05,10,Bank Transfer`]);
    expect(answered(byStep), JSON.stringify(byStep.body)).toEqual([[true, 'created', null]]);
    expect(await found('crm_payment', 'RCPT-REF-P')).toEqual([[south.id, SOUTH]]);

    const invoiceByContract = await invoiceFile([`INV-REF-C,,INV-REF-C,,SHOP-C9,${contract.contract_number},,2026-12-01,10,Issued,${KIND_CELLS}`]);
    expect(answered(invoiceByContract), JSON.stringify(invoiceByContract.body)).toEqual(UNSETTLED);
    const paymentByContract = await paymentFile([`RCPT-REF-C,,,SHOP-C9,${contract.contract_number},,2026-12-05,10,Bank Transfer`]);
    expect(answered(paymentByContract), JSON.stringify(paymentByContract.body)).toEqual(UNSETTLED);
    expect([await found('crm_invoice', 'INV-REF-C'), await found('crm_payment', 'RCPT-REF-C')]).toEqual([[], []]);
  });

  it('naming a company the importer may not write for, with a reference only that company holds, writes nothing, and answers as for a reference nobody holds', async () => {
    const south = await order(sam, { external_ref: 'SHOP-S10' });
    const line = (erp: string, ref: string) => `${erp},South,${erp},,${ref},2026-12-01,10,Issued,${KIND_CELLS}`;
    // Eva is East's only, and opens no order of South (hotcrm#3069 part C):
    // the two answers do not tell her which reference South holds.
    const held_ = await invoices(eva, [line('INV-REF-H', 'SHOP-S10')]);
    const absent = await invoices(eva, [line('INV-REF-N', 'SHOP-NONE-10')]);
    expect(answered(held_), JSON.stringify(held_.body)).toEqual([[false, 'reference_not_found', 'crm_sales_order']]);
    expect(answered(absent), JSON.stringify(absent.body)).toEqual([[false, 'reference_not_found', 'crm_sales_order']]);
    expect(await verify.rows('crm_invoice', { erp_ref: { $in: ['INV-REF-H', 'INV-REF-N'] } })).toEqual([]);
    expect((await send(eva, 'GET', `data/crm_sales_order/${south.id}`)).status).toBe(404);
  });

  it('the Owning Company column names it, for a person who reaches that company', async () => {
    const line = (to: string) => `INV-003,${to},N-003,Shared Customer,,2026-12-01,30,Issued,${KIND_CELLS}`;
    // Sofia reads the customer and holds her position in South alone.
    const refused = await invoices(sofia, [line('East')]);
    expect(outcome(refused), JSON.stringify(refused.body)).toEqual(['PERMISSION_DENIED']);
    expect(await held('crm_invoice', 'INV-003')).toEqual([]);
    // A member of both companies names either.
    const both = await signUpPerson(verify, 'both@company-documents.test', { name: 'both', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
    await verify.seed('sys_business_unit_member', [
      { user_id: both.id, business_unit_id: EAST, is_primary: true }, { user_id: both.id, business_unit_id: SOUTH, is_primary: false },
    ]);
    expect(outcome(await invoices(both, [line('South'), line('East')]))).toEqual(['created', 'created']);
    expect(await held('crm_invoice', 'INV-003')).toEqual([`${EAST}: 30`, `${SOUTH}: 30`]);
    // The payment import's column, the same.
    const receipt = (to: string, amount: number) => `RCPT-3,${to},Shared Customer,,2026-12-05,${amount},Bank Transfer`;
    expect(outcome(await payments(both, [receipt('South', 30), receipt('East', 40)]))).toEqual(['created', 'created']);
    expect(outcome(await payments(both, [receipt('South', 35)]))).toEqual(['updated']);
    expect(await held('crm_payment', 'RCPT-3')).toEqual([`${EAST}: 40`, `${SOUTH}: 35`]);
  });

  it('a deposit that gets the order of another company later is a second payment, unless it is moved there first or the file names the first one\'s company', async () => {
    const south = await order(sam);
    const deposit = (ref: string, to = '', order_number = '') => `${ref},${to},Shared Customer,${order_number},2026-12-05,500,Bank Transfer`;
    // The company is written at create; the row with the order looks in South.
    // Hank reads both companies; an accountant of East opens no order of South.
    expect(outcome(await payments(eva, [deposit('DEP-1')]))).toEqual(['created']);
    expect(outcome(await payments(hank, [deposit('DEP-1', '', south.order_number)]))).toEqual(['created']);
    expect(await held('crm_payment', 'DEP-1')).toEqual([`${EAST}: 500`, `${SOUTH}: 500`]);
    // A deposit that stays with East: Owning Company, in both files.
    expect(outcome(await payments(eva, [deposit('DEP-2')]))).toEqual(['created']);
    expect(outcome(await payments(hank, [deposit('DEP-2', 'East', south.order_number)]))).toEqual(['updated']);
    expect(await held('crm_payment', 'DEP-2')).toEqual([`${EAST}: 500`]);
    // Hank is of no company, so his deposit takes the customer's, East. Without a move he deletes it, and the number goes with it.
    expect(outcome(await payments(hank, [deposit('DEP-3')]))).toEqual(['created']);
    const [first] = await verify.rows('crm_payment', { erp_ref: 'DEP-3' });
    expect([company(first), (await verify.apiAs(hank.token, 'DELETE', `/data/crm_payment/${first!.id}`)).status]).toEqual([EAST, 200]);
    expect(outcome(await payments(hank, [deposit('DEP-3', '', south.order_number)]))).toEqual(['created']);
    expect(outcome(await payments(hank, [deposit('DEP-3', '', south.order_number)]))).toEqual(['updated']);
    expect(await held('crm_payment', 'DEP-3')).toEqual([`${SOUTH}: 500`]);
  });

  it('a deposit the head office imports is found again only with Owning Company filled in: without it the second file is refused, and nothing is doubled', async () => {
    const deposit = (ref: string, amount: number, to = '') => `${ref},${to},Shared Customer,,2026-12-05,${amount},Bank Transfer`;
    expect(outcome(await payments(hank, [deposit('DEP-6', 500)]))).toEqual(['created']);
    expect(await held('crm_payment', 'DEP-6')).toEqual([`${EAST}: 500`]);
    const again = await payments(hank, [deposit('DEP-6', 600)]);
    expect(outcome(again), JSON.stringify(again.body)).toEqual(['UNIQUE_VIOLATION']);
    expect(await held('crm_payment', 'DEP-6')).toEqual([`${EAST}: 500`]);
    expect(outcome(await payments(hank, [deposit('DEP-6', 600, 'East')]))).toEqual(['updated']);
    expect(await held('crm_payment', 'DEP-6')).toEqual([`${EAST}: 600`]);
  });

  it('Move to Another Company first, then the import with the order: the same record, now of the order\'s company', async () => {
    const south = await order(sam);
    const move = async (token: string, object: string, id: unknown): Promise<number> =>
      (await verify.apiAs(token, 'POST', `/data/${object}/move-company`, { ids: [String(id)], companyId: SOUTH })).status;
    // The head office's accountant moves a payment: Hank's has the customer's company, Eva's her
    // own: East. Eva writes for East alone, so she moves none to South and opens no order of South.
    const deposit = (ref: string, order_number = '') => `${ref},,Shared Customer,${order_number},2026-12-05,500,Bank Transfer`;
    for (const [ref, who, from] of [['DEP-4', hank, EAST], ['DEP-5', eva, EAST]] as const) {
      expect(outcome(await payments(who, [deposit(ref)]))).toEqual(['created']);
      const [first] = await verify.rows('crm_payment', { erp_ref: ref });
      expect([company(first), await move(eva.token, 'crm_payment', first!.id)], ref).toEqual([from, 400]);
      expect(await move(hank.token, 'crm_payment', first!.id), ref).toBe(200);
      expect(outcome(await payments(hank, [deposit(ref, south.order_number)])), ref).toEqual(['updated']);
      const after = await verify.rows('crm_payment', { erp_ref: ref });
      expect(after.map((r) => [r.id, company(r), r.crm_sales_order]), ref).toEqual([[first!.id, SOUTH, south.id]]);
    }
    // An invoice is refused until the administrator moves it; the accountant may not.
    const line = (order_number = '') => `INV-MOVE,,MOVE-1,Shared Customer,${order_number},2026-12-01,100,Issued,${KIND_CELLS}`;
    expect(outcome(await invoices(eva, [line()]))).toEqual(['created']);
    expect(outcome(await invoices(hank, [line(south.order_number)]))).toEqual(['DUPLICATE_VALUE']);
    const [invoice] = await verify.rows('crm_invoice', { erp_ref: 'INV-MOVE' });
    expect(await move(eva.token, 'crm_invoice', invoice!.id)).toBe(400);
    expect(await held('crm_invoice', 'INV-MOVE')).toEqual([`${EAST}: 100`]);
    expect(await move(admin, 'crm_invoice', invoice!.id)).toBe(200);
    expect(outcome(await invoices(hank, [line(south.order_number)]))).toEqual(['updated']);
    expect(await held('crm_invoice', 'INV-MOVE')).toEqual([`${SOUTH}: 100`]);
  });
});
