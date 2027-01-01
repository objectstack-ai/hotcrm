// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import stack from './helpers/composed-stack';
import {
  EAST, SOUTH, bootSellerSuite, create, customer, finance, group, newContract, newOrder, newQuote, newRequest, next,
  ok, ref, rep, row, signedCopy, southRep, storedAs, verify, type Rec,
} from './helpers/seller-company';
import { approveContract, ensureProbePackage, PROBE_PACKAGE, type Person } from './helpers/verify-stack';

/**
 * Seller Is Not the Owning Company (hotcrm#3068), in a group of two companies:
 * the list on the five documents that carry a seller, and the companies the two
 * billing hand-offs name. One company, or none, is the end of
 * `test/seller-company-one-company.test.ts` (the list) and of
 * `test/flow-billing-handoff.test.ts` (the messages).
 *
 * The receiver is a server on this machine. Its address is built into the
 * flows, as a deployment that builds its own copy of HotCRM does, so it has to
 * be there before the app's files are read.
 */
const receiver = await vi.hoisted(async () => {
  const http = await import('node:http');
  const sent: Record<string, any>[] = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; }).on('end', () => { sent.push(JSON.parse(body)); res.writeHead(200).end(); });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  process.env.HOTCRM_BILLING_ENDPOINT = `http://127.0.0.1:${(server.address() as { port: number }).port}/billing`;
  process.env.OS_EGRESS_ALLOWED_TARGETS = '127.0.0.1';
  return { sent, close: () => new Promise((resolve) => server.close(resolve)) };
});
afterAll(receiver.close);
beforeAll(async () => { await bootSellerSuite('seller-not-owning.test'); }, 240_000);

const OBJECTS = ['crm_quote', 'crm_sales_order', 'crm_contract', 'crm_invoice_request', 'crm_invoice'] as const;
type Document = (typeof OBJECTS)[number];
const view = (object: string): Rec => (((stack as Rec).views as Rec[])
  .find((v) => v.list?.data?.object === object)!.listViews as Rec).seller_not_owning_company;
/** The list's conditions, as the query parameter both doors below take. */
const filterOf = (object: string): string =>
  `filter=${encodeURIComponent(JSON.stringify((view(object).filter as Rec[]).map((r) => [r.field, r.operator, r.value ?? null])))}`;
const sortOf = (object: string): [string, string] => {
  const [first] = view(object).sort as Rec[];
  return [first!.field, first!.order];
};
/** The ids `who` meets in the list, as the list orders them. */
const listed = async (who: Person, object: string): Promise<string[]> => {
  const [field, order] = sortOf(object);
  const body = await ok(who, 'GET', `${object}?${filterOf(object)}&sort=${order === 'desc' ? '-' : ''}${field}&top=200`);
  return ((body.records ?? body.data) as Rec[]).map((r) => String(r.id));
};

/** A document of East that names `seller`, and who may correct it. */
const DOCUMENTS: Record<Document, { make: (seller: unknown) => Promise<string>; by: () => Person }> = {
  crm_quote: { make: (seller_company) => newQuote({ seller_company }), by: () => rep },
  crm_sales_order: { make: (seller_company) => newOrder({ seller_company }), by: () => rep },
  crm_contract: { make: (seller_company) => newContract({ seller_company }), by: () => rep },
  crm_invoice_request: { make: async (seller_company) => newRequest({ crm_contract: await newContract({ seller_company }) }), by: () => rep },
  crm_invoice: {
    make: async (seller_company) => {
      const order = await newOrder({ seller_company });
      return create(finance, 'crm_invoice', {
        invoice_number: `SNO-${next()}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice',
        crm_account: ref((await row('crm_sales_order', order)).crm_account), crm_sales_order: order, issue_date: '2026-12-21', amount: 113, tax_amount: 13,
      });
    },
    by: () => finance,
  },
};

describe('the list', () => {
  it.each(OBJECTS)('%s: a document of East sold by South is in it, and is gone once the seller is corrected', async (object) => {
    const { make, by } = DOCUMENTS[object];
    const wrong = await make(group.south.id);
    const right = await make(group.east.id);
    const stored = await row(object, wrong);
    expect([ref(stored.owning_company_id), ref(stored.seller_company)]).toEqual([group.east.id, group.south.id]);
    expect(await listed(by(), object)).toContain(wrong);
    expect(await listed(by(), object)).not.toContain(right);

    await ok(by(), 'PATCH', `${object}/${wrong}`, { seller_company: group.east.id });
    expect(await listed(by(), object)).not.toContain(wrong);
  }, 30_000);

  it('a document of no company is in it when it names a seller, and is not when it names none', async () => {
    const sold = await newContract({ seller_company: group.south.id });
    const bare = await newContract();
    await storedAs('crm_contract', sold, { owning_company_id: null });
    await storedAs('crm_contract', bare, { owning_company_id: null, seller_company: null });
    const ids = await listed(rep, 'crm_contract');
    expect(ids).toContain(sold);
    expect(ids).not.toContain(bare);
  });

  it('a rep meets their own rows alone, newest first, and an export gives the same rows', async () => {
    const first = await newContract({ seller_company: group.south.id });
    const second = await newContract({ seller_company: group.south.id });
    // A contract follows its customer, so the other one is of a South customer.
    const [account] = await verify.seed('crm_account', [{ name: 'South Buyer', type: 'customer', owner_id: southRep.id }]);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Su', last_name: 'South', email: 'su@seller-buyer.test', crm_account: account!.id, owner_id: southRep.id,
    }]);
    const [southern] = await verify.seed('crm_contract', [{
      name: 'South sells for East', crm_account: account!.id, crm_contact: contact!.id, contract_type: 'subscription', contract_value: 1, billing_frequency: 'monthly',
      start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, status: 'draft', owner_id: southRep.id, seller_company: group.east.id,
    }]);
    expect(ref((await row('crm_contract', String(southern!.id))).owning_company_id), 'fixture: a contract of South').toBe(group.south.id);

    const own = await listed(rep, 'crm_contract');
    expect(own.slice(0, 2)).toEqual([second, first]);
    expect(own).not.toContain(String(southern!.id));
    expect(await listed(southRep, 'crm_contract')).toEqual([String(southern!.id)]);

    // HotCRM grants the export of these five objects to no role, and the list
    // changes that for nobody. The grant here is a throwaway set's.
    const door = `/data/crm_contract/export?format=json&${filterOf('crm_contract')}&orderby=${sortOf('crm_contract').join(':')}`;
    expect((await verify.apiAs(rep.token, 'GET', door)).status).toBe(403);
    const admin = await verify.signIn();
    await ensureProbePackage(verify, admin);
    const saved = await verify.apiAs(admin, 'PUT', `/meta/permission/probe_export?package=${PROBE_PACKAGE}`, {
      name: 'probe_export', label: 'Probe', description: 'Throwaway grant of test/seller-not-owning-company.test.ts.',
      objects: { crm_contract: { allowRead: true, allowExport: true } },
    });
    expect(saved.status, await saved.clone().text()).toBeLessThan(300);
    await verify.seed('sys_user_permission_set', [{ user_id: rep.id, permission_set: 'probe_export' }]);
    const res = await verify.apiAs(rep.token, 'GET', door);
    const text = await res.text();
    expect(res.status, text).toBe(200);
    const numbers: string[] = [];
    for (const id of own) numbers.push(String((await row('crm_contract', id)).contract_number));
    expect((JSON.parse(text) as Rec[]).map((r) => Object.values(r).find((v) => /^CTR-\d+$/.test(String(v))))).toEqual(numbers);
  }, 30_000);
});

describe('the billing hand-offs name the companies', () => {
  const unit = (company: Rec, profile: { name: string; tax: string }): Rec =>
    ({ id: company.id, name: company.name, legal_name: profile.name, tax_id: profile.tax });
  /** What the receiver got about `id`. The dispatcher's own idle ceiling is 30 s. */
  const received = (key: 'contract' | 'opportunity', id: string): Promise<Rec> => vi.waitFor(() => {
    const body = receiver.sent.find((b) => b[key]?.id === id);
    expect(body, 'nothing arrived').toBeDefined();
    return body!;
  }, { timeout: 45_000, interval: 100 });
  const activated = async (id: string): Promise<Rec> => {
    await approveContract(verify, id);
    await ok(rep, 'PATCH', `crm_contract/${id}`, { signed_copy: await signedCopy() });
    return received('contract', id);
  };

  it('contract_activated: the owning company and the seller, with what the company profile holds', async () => {
    const body = await activated(await newContract({ seller_company: group.south.id }));
    expect(body.version).toBe(2);
    expect(body.owning_company).toEqual(unit(group.east, EAST));
    expect(body.seller_company).toEqual(unit(group.south, SOUTH));
  }, 60_000);

  it('contract_activated of a contract of no company and no seller is sent, with both empty', async () => {
    const id = await newContract();
    await storedAs('crm_contract', id, { owning_company_id: null, seller_company: null });
    expect(await activated(id)).toMatchObject({ version: 2, owning_company: null, seller_company: null });
  }, 60_000);

  it('closed_won: the owning company, and no word of a seller', async () => {
    const { account } = await customer();
    const [won] = await verify.seed('crm_opportunity', [{
      name: `Deal ${next()}`, amount: 1_000, close_date: '2030-08-31', stage: 'negotiation', type: 'new_business', crm_account: account, owner_id: rep.id,
    }]);
    await verify.hooks.run('crm_opportunity', 'update', { id: won!.id, stage: 'closed_won', win_reason: 'better_price' }, { as: rep.token });
    const body = await received('opportunity', String(won!.id));
    expect(body.version).toBe(2);
    expect(body.owning_company).toEqual(unit(group.east, EAST));
    expect(body).not.toHaveProperty('seller_company');
  }, 60_000);
});
