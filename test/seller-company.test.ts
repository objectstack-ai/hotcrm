// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import invoiceHooks from '../src/o2c/objects/invoice.hook';
import invoiceRequestHooks from '../src/o2c/objects/invoice_request.hook';
import quoteHooks from '../src/revenue/objects/quote.hook';
import contractHooks from '../src/sales/objects/contract.hook';
import salesOrderHooks from '../src/sales/objects/sales_order.hook';
import { EAST_PROFILE, SOUTH_PROFILE, groupStack, joinUnit, type Group } from './helpers/group-stack';
import { approveContract, committedFile, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * The seller company in a group of two companies (hotcrm#3066): who sells is
 * filled from the company the record belongs to, an invoice request and an
 * invoice take it from what they come from, the printed quote and contract read
 * that company's profile, and the signature keeps a copy.
 *
 * Every write that a person makes is a REST call as that person. One company
 * alone is `test/seller-company-one-company.test.ts`.
 */

type Rec = Record<string, any>;
let group: Group;
let verify: VerifyStack;
let rep: Person;
let southRep: Person;
let finance: Person;
let k = 0;

beforeAll(async () => {
  group = await groupStack();
  verify = group.verify;
  rep = await signUpPerson(verify, 'east@seller-company.test', { name: 'East Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  southRep = await signUpPerson(verify, 'south@seller-company.test', { name: 'South Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, 'fin@seller-company.test', { name: 'Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
  await joinUnit(group, rep.id, group.east);
  await joinUnit(group, southRep.id, group.south);
  // Shared finance sits at the head of the group: an approval step of a company
  // that has no accountant of its own goes there.
  await joinUnit(group, finance.id, group.top);
}, 180_000);

const send = async (who: Person, method: string, path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, method, `/data/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const ok = async (who: Person, method: string, path: string, doc?: Rec): Promise<Rec> => {
  const { status, body } = await send(who, method, path, doc);
  expect(status, JSON.stringify(body)).toBeLessThan(300);
  return (body.record ?? body) as Rec;
};
const create = async (who: Person, object: string, doc: Rec): Promise<string> => String((await ok(who, 'POST', object, doc)).id);
const ref = (v: unknown): unknown => (v && typeof v === 'object' ? (v as Rec).id : v ?? null);
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
const sellerOf = async (object: string, id: string): Promise<unknown> => ref((await row(object, id)).seller_company);
/** What the printed page reads, as `who` reads the record. */
const printed = async (who: Person, object: string, id: string): Promise<{ name: unknown; tax: unknown }> => {
  const r = await ok(who, 'GET', `${object}/${id}`);
  return { name: r.seller_name ?? null, tax: r.seller_tax_id ?? null };
};
const EAST = { name: EAST_PROFILE.legal_name, tax: EAST_PROFILE.tax_id };
const SOUTH = { name: SOUTH_PROFILE.legal_name, tax: SOUTH_PROFILE.tax_id };

/** An account of the East rep's with its contact and Default Billing Info. */
const customer = async (): Promise<{ account: string; contact: string }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Seller Buyer ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Bo', last_name: `Buyer ${k}`, email: `bo${k}@seller-company.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Seller Buyer ${k} Ltd.`, tax_id: `91310000SC${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  return { account: String(account!.id), contact: String(contact!.id) };
};
const newContract = async (extra: Rec = {}): Promise<string> => {
  const { account, contact } = await customer();
  return create(rep, 'crm_contract', {
    name: `Contract ${k}`, crm_account: account, crm_contact: contact, contract_type: 'subscription', contract_value: 12_000,
    billing_frequency: 'monthly', start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, ...extra,
  });
};
const newQuote = async (extra: Rec = {}): Promise<string> => {
  const { account, contact } = await customer();
  return create(rep, 'crm_quote', {
    name: `Quote ${k}`, crm_account: account, crm_contact: contact, quote_date: '2026-12-01', expiration_date: '2027-06-01', ...extra,
  });
};
const newOrder = async (extra: Rec = {}): Promise<string> => {
  const { account } = await customer();
  return create(rep, 'crm_sales_order', { name: `Order ${k}`, crm_account: account, ...extra });
};
/** Give the unit a new profile for one case, and put the old one back. */
const renamed = async (unit: Rec, profile: Rec, act: () => Promise<void>): Promise<void> => {
  const before = { legal_name: unit.legal_name ?? null, tax_id: unit.tax_id ?? null, name: unit.name };
  await systemUpdate(verify, 'sys_business_unit', { id: unit.id, ...profile });
  try { await act(); } finally { await systemUpdate(verify, 'sys_business_unit', { id: unit.id, ...before }); }
};

describe('the hooks', () => {
  it('the five objects carry one each, after every guard of the object', () => {
    for (const [hooks, name] of [
      [quoteHooks, 'quote_seller_company'], [salesOrderHooks, 'sales_order_seller_company'], [contractHooks, 'contract_seller_company'],
      [invoiceRequestHooks, 'invoice_request_seller_company'], [invoiceHooks, 'invoice_seller_company'],
    ] as const) {
      const own = (hooks as Rec[]).find((h) => h.name === name)!;
      const others = (hooks as Rec[]).filter((h) => h.object === own.object && h.name !== name && (h.events as string[]).some((e) => e.startsWith('before')));
      expect(own.priority, name).toBeGreaterThan(Math.max(...others.map((h) => h.priority ?? 100)));
    }
  });
});

describe('the default: the company the record belongs to', () => {
  it('a new quote, order and contract of an East rep carry East', async () => {
    for (const [object, id] of [
      ['crm_quote', await newQuote()], ['crm_sales_order', await newOrder()], ['crm_contract', await newContract()],
    ] as const) {
      expect(ref((await row(object, id)).owning_company_id), object).toBe(group.east.id);
      expect(await sellerOf(object, id), object).toBe(group.east.id);
    }
  });

  it('a seller named on the form is kept', async () => {
    expect(await sellerOf('crm_sales_order', await newOrder({ seller_company: group.south.id }))).toBe(group.south.id);
  });

  it('a record saved before the field existed is filled on a person\'s next save', async () => {
    const id = await newOrder();
    const driver = verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_sales_order') as Rec;
    await driver.update('crm_sales_order', id, { seller_company: null });
    await ok(rep, 'PATCH', `crm_sales_order/${id}`, { description: 'Saved again.' });
    expect(await sellerOf('crm_sales_order', id)).toBe(group.east.id);
  });

  it('a contract imported past Draft is filled as well', async () => {
    const { account, contact } = await customer();
    const contract = await systemInsert(verify, 'crm_contract', {
      name: `Imported ${k}`, crm_account: account, crm_contact: contact, contract_type: 'subscription', contract_value: 1_000,
      billing_frequency: 'monthly', start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
      owner_id: rep.id, owning_company_id: group.south.id, status: 'activated', signed_copy: await committedFile(verify, rep.id),
    });
    const stored = await row('crm_contract', String(contract.id));
    expect(ref(stored.seller_company)).toBe(group.south.id);
    expect(stored).toMatchObject({ seller_signed_name: SOUTH.name, seller_signed_tax_id: SOUTH.tax });
  });
});

describe('what a person may write', () => {
  it('a unit that is no company is refused, on the five objects', async () => {
    const [department] = await verify.seed('sys_business_unit', [{
      name: '华东销售部', kind: 'department', active: true, parent_business_unit_id: group.east.id, organization_id: group.organizationId,
    }]);
    const order = await newOrder();
    const request = await create(rep, 'crm_invoice_request', { crm_sales_order: order });
    for (const path of [
      `crm_quote/${await newQuote()}`, `crm_sales_order/${order}`, `crm_contract/${await newContract()}`, `crm_invoice_request/${request}`,
    ]) {
      const res = await send(rep, 'PATCH', path, { seller_company: department!.id });
      expect(res.status, path).toBe(400);
      expect(res.body.error?.code ?? res.body.code, path).toBe('VALIDATION_FAILED');
      expect(JSON.stringify(res.body), path).toContain('seller_company');
    }
    const invoice = await send(finance, 'POST', 'crm_invoice', {
      invoice_number: `WRONG-${++k}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice',
      crm_account: ref((await row('crm_sales_order', order)).crm_account), crm_sales_order: order,
      issue_date: '2026-12-21', amount: 113, seller_company: department!.id,
    });
    expect(invoice.status, JSON.stringify(invoice.body)).toBe(400);
    expect(JSON.stringify(invoice.body)).toContain('seller_company');
  });

  it('a filled seller is changed, never cleared', async () => {
    const id = await newOrder();
    const cleared = await send(rep, 'PATCH', `crm_sales_order/${id}`, { seller_company: null });
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(400);
    expect(cleared.body.error?.code ?? cleared.body.code).toBe('VALIDATION_FAILED');
    await ok(rep, 'PATCH', `crm_sales_order/${id}`, { seller_company: group.south.id });
    expect(await sellerOf('crm_sales_order', id)).toBe(group.south.id);
  });

  it('a contract past Draft keeps its seller', async () => {
    const id = await newContract();
    await approveContract(verify, id);
    await send(rep, 'PATCH', `crm_contract/${id}`, { seller_company: group.south.id });
    expect(await sellerOf('crm_contract', id)).toBe(group.east.id);
  });
});

describe('invoice request and invoice take the seller of what they come from', () => {
  const request = (doc: Rec): Promise<string> => create(rep, 'crm_invoice_request', doc);

  it('an order sold by 华南: its request and the invoice registered from it carry 华南', async () => {
    const { account } = await customer();
    const order = await systemInsert(verify, 'crm_sales_order', {
      name: `Order ${k}`, crm_account: account, status: 'confirmed', owner_id: rep.id, subtotal: 100_000,
      owning_company_id: group.east.id, seller_company: group.south.id,
    });
    const id = await request({ crm_sales_order: order.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);

    await create(rep, 'crm_invoice_request_line', { crm_invoice_request: id, item_name: 'Licence', quantity: 1, unit_price: 1_130, tax_rate: 13 });
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { status: 'in_approval' });
    await vi.waitFor(async () => {
      const [open] = await verify.rows('sys_approval_request', { object_name: 'crm_invoice_request', record_id: id, status: 'pending' });
      expect(open).toBeTruthy();
      const res = await verify.apiAs(finance.token, 'POST', `/approvals/requests/${open!.id}/approve`, { comment: 'Approved in test.' });
      expect(res.status, await res.clone().text()).toBe(200);
    }, { timeout: 15_000, interval: 200 });
    await vi.waitFor(async () => expect((await row('crm_invoice_request', id)).status).toBe('to_invoice'), { timeout: 15_000, interval: 100 });

    await verify.actions.run('crm_invoice_request', 'register_invoice', {
      as: finance.token, recordId: id, params: { invoice_number: `SELLER-${++k}`, issue_date: '2026-12-21', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
    } as never);
    const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: id });
    expect(ref(invoice!.seller_company)).toBe(group.south.id);
  });

  it('a request made from a contract takes the contract\'s seller; another source changes it, and it can be changed', async () => {
    const contract = await newContract({ seller_company: group.south.id });
    const id = await request({ crm_contract: contract });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.east.id);
    // The next save, which names the stored seller again, keeps it.
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { seller_company: group.east.id, notes: 'Bill East.' });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.east.id);
  });

  it('an invoice entered by hand on an order takes the order\'s seller, and finance corrects it', async () => {
    const order = await newOrder({ seller_company: group.south.id });
    const { crm_account } = await row('crm_sales_order', order);
    const id = await create(finance, 'crm_invoice', {
      invoice_number: `HAND-${++k}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', crm_account: ref(crm_account),
      crm_sales_order: order, issue_date: '2026-12-21', amount: 113, tax_amount: 13,
    });
    expect(await sellerOf('crm_invoice', id)).toBe(group.south.id);
    await ok(finance, 'PATCH', `crm_invoice/${id}`, { seller_company: group.east.id });
    expect(await sellerOf('crm_invoice', id)).toBe(group.east.id);
  });
});

describe('what the printed quote and contract name, read by a sales rep', () => {
  it('a 华南 contract prints 华南\'s legal name and tax number', async () => {
    expect(await printed(rep, 'crm_contract', await newContract({ seller_company: group.south.id }))).toEqual(SOUTH);
    expect(await printed(rep, 'crm_quote', await newQuote())).toEqual(EAST);
  });

  it('a company with an empty profile prints its unit\'s name and no tax number', async () => {
    const [bare] = await verify.seed('sys_business_unit', [{
      name: '华北公司', kind: 'company', active: true, parent_business_unit_id: group.top.id, organization_id: group.organizationId,
    }]);
    expect(await printed(rep, 'crm_contract', await newContract({ seller_company: bare!.id }))).toEqual({ name: '华北公司', tax: null });
  });
});

describe('the signature keeps the seller', () => {
  const RENAMED = { name: '华南新名', legal_name: '海辰南方集团有限公司', tax_id: '91440000RENAMED9Z' };

  it('a contract activated under one name prints it after the company is renamed; a draft prints the new one', async () => {
    const signed = await newContract({ seller_company: group.south.id });
    const draft = await newContract({ seller_company: group.south.id });
    await approveContract(verify, signed);
    await ok(rep, 'PATCH', `crm_contract/${signed}`, { signed_copy: await committedFile(verify, rep.id) });
    expect(await row('crm_contract', signed)).toMatchObject({
      status: 'activated', seller_signed_name: SOUTH.name, seller_signed_tax_id: SOUTH.tax,
    });
    await renamed(group.south, RENAMED, async () => {
      expect(await printed(rep, 'crm_contract', signed)).toEqual(SOUTH);
      expect(await printed(rep, 'crm_contract', draft)).toEqual({ name: RENAMED.legal_name, tax: RENAMED.tax_id });
      // Nor does a later save copy it again, or a person write it.
      await send(rep, 'PATCH', `crm_contract/${signed}`, { description: 'Filed.', seller_signed_name: 'Forged' });
      expect(await printed(rep, 'crm_contract', signed)).toEqual(SOUTH);
    });
  });

  it('a quote is signed when it is accepted', async () => {
    const id = await newQuote({ seller_company: group.south.id });
    expect((await row('crm_quote', id)).seller_signed_name ?? null).toBeNull();
    await systemUpdate(verify, 'crm_quote', { id, status: 'accepted', signed_copy: await committedFile(verify, rep.id) });
    await renamed(group.south, RENAMED, async () => {
      expect(await printed(rep, 'crm_quote', id)).toEqual(SOUTH);
    });
    // An accepted quote is frozen, its seller included.
    expect((await send(rep, 'PATCH', `crm_quote/${id}`, { seller_company: group.east.id })).status).toBeGreaterThanOrEqual(400);
    expect(await sellerOf('crm_quote', id)).toBe(group.south.id);
  });
});

describe('the seller has no effect on access (D5 of objectstack#43915)', () => {
  it('another seller lets nobody in and nobody out, and moves the record to no other company', async () => {
    const id = await newContract();
    const reads = async (): Promise<number[]> => {
      const answers: number[] = [];
      for (const who of [rep, southRep, finance]) answers.push((await send(who, 'GET', `crm_contract/${id}`)).status);
      return answers;
    };
    const before = await reads();
    expect(before.slice(0, 2)).toEqual([200, 404]);
    await ok(rep, 'PATCH', `crm_contract/${id}`, { seller_company: group.south.id });
    expect(await reads()).toEqual(before);
    expect(ref((await row('crm_contract', id)).owning_company_id)).toBe(group.east.id);
    // The South rep still writes nothing on it, and the East rep still does.
    expect((await send(southRep, 'PATCH', `crm_contract/${id}`, { description: 'Mine?' })).status).toBe(404);
    await ok(rep, 'PATCH', `crm_contract/${id}`, { description: 'Still mine.' });
  });
});
