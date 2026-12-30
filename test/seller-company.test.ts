// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import invoiceHooks from '../src/o2c/objects/invoice.hook';
import invoiceRequestHooks from '../src/o2c/objects/invoice_request.hook';
import quoteHooks from '../src/revenue/objects/quote.hook';
import contractHooks from '../src/sales/objects/contract.hook';
import salesOrderHooks from '../src/sales/objects/sales_order.hook';
import { joinUnit } from './helpers/group-stack';
import {
  EAST, SOUTH, accountOf, bootSellerSuite, create, customer, finance, group, newContract, newOrder, newQuote, newRequest, next, ok, printed, ref,
  renamed, rep, row, sellerOf, send, siblingOrder, signedCopy, southRep, storedAs, verify, type Rec,
} from './helpers/seller-company';
import {
  approveContract, committedFile, grantQuoteApproval, predicateUpdate, runShippedHook, signUpPerson, systemInsert, systemUpdate, type Person,
} from './helpers/verify-stack';

/**
 * The seller company in a group of two companies (hotcrm#3066): who sells is
 * filled from the company the record belongs to, an invoice request and an
 * invoice take it from what they come from, the printed quote and contract read
 * that company's profile, and the signature keeps a copy.
 *
 * Every write that a person makes is a REST call as that person. One company
 * alone is `test/seller-company-one-company.test.ts`, and a record whose seller
 * is locked `test/seller-company-locked.test.ts`.
 */

beforeAll(() => bootSellerSuite('seller-company.test'), 180_000);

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
    await storedAs('crm_sales_order', id, { seller_company: null });
    await ok(rep, 'PATCH', `crm_sales_order/${id}`, { description: 'Saved again.' });
    expect(await sellerOf('crm_sales_order', id)).toBe(group.east.id);
  });

  it('a contract imported past Draft is filled as well', async () => {
    const { account, contact } = await customer();
    const contract = await systemInsert(verify, 'crm_contract', {
      name: `Imported ${next()}`, crm_account: account, crm_contact: contact, contract_type: 'subscription', contract_value: 1_000,
      billing_frequency: 'monthly', start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
      owner_id: rep.id, owning_company_id: group.south.id, status: 'activated', signed_copy: await committedFile(verify, rep.id),
    });
    const stored = await row('crm_contract', String(contract.id));
    expect(ref(stored.seller_company)).toBe(group.south.id);
    expect(stored).toMatchObject({ seller_signed_name: SOUTH.name, seller_signed_tax_id: SOUTH.tax });
  });
});

describe('who sells to a customer the group shares (with hotcrm#3067)', () => {
  it('a South rep\'s contract for a customer of East prints South; one made from a deal of East prints East', async () => {
    const [account] = await verify.seed('crm_account', [{ name: `Shared ${next()}`, type: 'customer', owner_id: southRep.id, owning_company_id: group.east.id }]);
    const crm_account = account!.id;
    const [contact] = await verify.seed('crm_contact', [{ first_name: 'Sh', last_name: 'Ared', email: 'shared@seller.test', crm_account, owner_id: southRep.id }]);
    const [deal] = await verify.seed('crm_opportunity', [{
      name: `Deal ${next()}`, crm_account, stage: 'proposal', amount: 1_000, close_date: '2027-06-30', owner_id: southRep.id, owning_company_id: group.east.id,
    }]);
    expect(ref((await row('crm_account', String(crm_account))).owning_company_id)).toBe(group.east.id);
    for (const [extra, company, seller] of [[{}, group.south, SOUTH], [{ crm_opportunity: deal!.id }, group.east, EAST]] as const) {
      const id = await create(southRep, 'crm_contract', {
        name: `Shared contract ${next()}`, crm_account, crm_contact: contact!.id, contract_type: 'subscription', contract_value: 1_000,
        billing_frequency: 'monthly', start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, ...extra,
      });
      expect(await sellerOf('crm_contract', id)).toBe(company.id);
      expect(await printed(southRep, 'crm_contract', id)).toEqual(seller);
    }
  });
});

describe('a document of the head office', () => {
  it('belongs to no company and prints the organization; moved to a company, the next save fills its seller', async () => {
    const head = await signUpPerson(verify, 'head@seller-company.test', { name: 'Head Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
    await joinUnit(group, head.id, group.top);
    const [account] = await verify.seed('crm_account', [{ name: `Head Buyer ${next()}`, type: 'customer', owner_id: head.id }]);
    const [contact] = await verify.seed('crm_contact', [{ first_name: 'Hu', last_name: 'Buyer', email: 'hu@head.test', crm_account: account!.id, owner_id: head.id }]);
    const id = await create(head, 'crm_quote', {
      name: 'Head quote', crm_account: account!.id, crm_contact: contact!.id, quote_date: '2026-12-01', expiration_date: '2027-06-01',
    });
    expect(await row('crm_quote', id)).toMatchObject({ owning_company_id: null, seller_company: null });
    const organization = (await verify.rows('sys_organization', { id: group.organizationId }))[0]!.name;
    expect(await printed(head, 'crm_quote', id)).toEqual({ name: organization, tax: null });

    const moved = await verify.apiAs(await verify.signIn(), 'POST', '/data/crm_quote/move-company', { ids: [id], companyId: group.east.id });
    expect(moved.status, await moved.text()).toBe(200);
    await ok(head, 'PATCH', `crm_quote/${id}`, { description: 'Saved again.' });
    expect(await sellerOf('crm_quote', id)).toBe(group.east.id);
    expect(await printed(head, 'crm_quote', id)).toEqual(EAST);

    // One that has a seller keeps it when it is moved again, and after a save too.
    expect((await verify.apiAs(await verify.signIn(), 'POST', '/data/crm_quote/move-company', { ids: [id], companyId: group.south.id })).status).toBe(200);
    await ok({ token: await verify.signIn() } as Person, 'PATCH', `crm_quote/${id}`, { description: 'Saved in the south.' });
    expect(await row('crm_quote', id)).toMatchObject({ owning_company_id: group.south.id, seller_company: group.east.id });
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
      invoice_number: `WRONG-${next()}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice',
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

  it('the group\'s top unit and a company that was switched off are refused, and the picker offers neither', async () => {
    const closed = { name: '华西公司', kind: 'company', parent_business_unit_id: group.top.id, organization_id: group.organizationId };
    const [off] = await verify.seed('sys_business_unit', [{ ...closed, active: false }]);
    // A company with a department between it and its top unit.
    const [holding] = await verify.seed('sys_business_unit', [{ name: '海辰控股', kind: 'company', active: true, organization_id: group.organizationId }]);
    const [region] = await verify.seed('sys_business_unit', [{ name: '北区', kind: 'division', active: true, parent_business_unit_id: holding!.id, organization_id: group.organizationId }]);
    await verify.seed('sys_business_unit', [{ name: '北区公司', kind: 'company', active: true, parent_business_unit_id: region!.id, organization_id: group.organizationId }]);
    const id = await newContract();
    for (const [unit, reason] of [[group.top.id, undefined], [holding!.id, undefined], [off!.id, 'switched_off']] as const) {
      for (const [method, path, doc] of [
        ['PATCH', `crm_contract/${id}`, {}],
        ['POST', 'crm_sales_order', { name: `Order ${next()}`, crm_account: ref((await row('crm_contract', id)).crm_account) }],
      ] as const) {
        const res = await send(rep, method, path, { ...doc, seller_company: unit });
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body.error?.code ?? res.body.code).toBe('VALIDATION_FAILED');
        if (reason) expect(JSON.stringify(res.body)).toContain('switched off');
        else expect(JSON.stringify(res.body)).toContain('top unit');
      }
    }
    expect(await sellerOf('crm_contract', id)).toBe(group.east.id);
    // No code path writes the top unit, the system's included; an old document
    // may still be imported with the closed company that sold it.
    await expect(systemUpdate(verify, 'crm_contract', { id, seller_company: group.top.id })).rejects.toMatchObject({ code: 'VALIDATION_FAILED', status: 400 });
    await systemUpdate(verify, 'crm_contract', { id, seller_company: off!.id });
    expect(await sellerOf('crm_contract', id)).toBe(off!.id);

    const OPERATORS: Rec = { eq: (v: unknown) => v, ne: (v: unknown) => ({ $ne: v }) };
    const filters = verify.metadata.object('crm_contract')!.fields.seller_company.lookupFilters as Rec[];
    const where = Object.fromEntries(filters.map((f) => [f.field, OPERATORS[f.operator](f.value)]));
    const res = await verify.apiAs(rep.token, 'GET', `/data/sys_business_unit?limit=100&filter=${encodeURIComponent(JSON.stringify(where))}`);
    const names = (((await res.json()) as Rec).records as Rec[]).map((u) => u.name);
    expect(names).toEqual(expect.arrayContaining(['华东公司', '华南公司', '北区公司']));
    for (const name of ['海辰集团', '海辰控股', '华西公司', '北区']) expect(names).not.toContain(name);
  });

  it('a unit that a document names as its seller is not deleted', async () => {
    const [unit] = await verify.seed('sys_business_unit', [{
      name: '华中公司', kind: 'company', active: true, parent_business_unit_id: group.top.id, organization_id: group.organizationId,
    }]);
    const id = await newOrder({ seller_company: unit!.id });
    const res = await verify.apiAs(await verify.signIn(), 'DELETE', `/data/sys_business_unit/${unit!.id}`);
    expect(res.status).toBe(409);
    expect((await verify.rows('sys_business_unit', { id: unit!.id })).length).toBe(1);
    expect(await sellerOf('crm_sales_order', id)).toBe(unit!.id);
  });
});

describe('one update over several records (ADR-0058 Addendum II D3)', () => {
  it('signs none of them: each keeps the name of its own seller', async () => {
    const ids = [await newQuote({ seller_company: group.south.id }), await newQuote()];
    for (const id of ids) await systemUpdate(verify, 'crm_quote', { id, signed_copy: await signedCopy() });
    // Approved (#3207), so what refuses the rep below is the signature and not the approval.
    for (const id of ids) await grantQuoteApproval(verify, id);
    const doc = { status: 'accepted' };
    const refused = { code: 'RECORD_LOCKED', status: 409, message: expect.stringContaining('cannot sign several') };
    const system = verify.kernel.getService<Rec>('objectql').update('crm_quote', doc, { where: { id: { $in: ids } }, multi: true, context: { isSystem: true } });
    await expect(system).rejects.toMatchObject(refused);
    await expect(predicateUpdate(verify, 'crm_quote', doc, { id: { $in: ids } }, rep.token)).rejects.toMatchObject(refused);
    for (const id of ids) {
      const stored = await row('crm_quote', id);
      expect(stored.status).not.toBe('accepted');
      expect(stored.seller_signed_name ?? null).toBeNull();
    }
    for (const id of ids) await systemUpdate(verify, 'crm_quote', { id, ...doc });
    expect((await Promise.all(ids.map((id) => row('crm_quote', id)))).map((q) => q.seller_signed_name)).toEqual([SOUTH.name, EAST.name]);
  });

  it('fills none of them, and is not refused for one that is empty', async () => {
    const ids = [await newOrder({ seller_company: group.south.id }), await newOrder()];
    await storedAs('crm_sales_order', ids[1]!, { seller_company: null });
    await predicateUpdate(verify, 'crm_sales_order', { description: 'Both.' }, { id: { $in: ids } }, rep.token);
    expect((await Promise.all(ids.map((id) => row('crm_sales_order', id)))).map((o) => [o.description, ref(o.seller_company)]))
      .toEqual([['Both.', group.south.id], ['Both.', null]]);
  });
});

describe('the answer to a create', () => {
  it('carries the seller and the version that are stored, so the next change is not a conflict', async () => {
    const { account } = await customer();
    const created = await ok(rep, 'POST', 'crm_sales_order', { name: `Order ${next()}`, crm_account: account });
    const stored = await row('crm_sales_order', created.id);
    expect(ref(created.seller_company)).toBe(group.east.id);
    expect(created.updated_at).toBe(stored.updated_at);
    const res = await send(rep, 'PATCH', `crm_sales_order/${created.id}`, { description: 'Next.', expectedVersion: created.updated_at });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    // The version is judged: the one of the create is out of date now.
    expect((await send(rep, 'PATCH', `crm_sales_order/${created.id}`, { description: 'Late.', expectedVersion: created.updated_at })).status).toBe(409);
  });

  it('is shaped by the lowered body too, the form a served app runs', async () => {
    const id = await newOrder();
    const stored = await row('crm_sales_order', id);
    await storedAs('crm_sales_order', id, { seller_company: null });
    const result = { ...stored, seller_company: null, updated_at: '2020-01-01T00:00:00.000Z' };
    const hook = (salesOrderHooks as Rec[]).find((h) => h.name === 'sales_order_seller_company')!;
    await runShippedHook(verify, hook, { event: 'afterInsert', input: {}, result, as: rep.token });
    expect(await sellerOf('crm_sales_order', id)).toBe(group.east.id);
    expect(ref(result.seller_company)).toBe(group.east.id);
    expect(result.updated_at).toBe((await row('crm_sales_order', id)).updated_at);
  });
});

describe('invoice request and invoice take the seller of what they come from', () => {
  it('an order sold by 华南: its request and the invoice registered from it carry 华南', async () => {
    const { account } = await customer();
    const order = await systemInsert(verify, 'crm_sales_order', {
      name: `Order ${next()}`, crm_account: account, status: 'confirmed', owner_id: rep.id, subtotal: 100_000,
      owning_company_id: group.east.id, seller_company: group.south.id,
    });
    const id = await newRequest({ crm_sales_order: order.id });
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
      as: finance.token, recordId: id, params: { invoice_number: `SELLER-${next()}`, issue_date: '2026-12-21', invoice_type: 'vat_special', invoice_medium: 'e_invoice' },
    } as never);
    const [invoice] = await verify.rows('crm_invoice', { crm_invoice_request: id });
    expect(ref(invoice!.seller_company)).toBe(group.south.id);
  });

  it('a request made from a contract takes the contract\'s seller; another source changes it, and it can be changed', async () => {
    const contract = await newContract({ seller_company: group.south.id });
    const id = await newRequest({ crm_contract: contract });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.east.id);
    // The next save, which names the stored seller again, keeps it.
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { seller_company: group.east.id, notes: 'Bill East.' });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.east.id);
  });

  it('a request moved to another order takes that order\'s seller, also from one that names none', async () => {
    const south = await newOrder({ seller_company: group.south.id });
    const east = await siblingOrder(south);
    const id = await newRequest({ crm_sales_order: south });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
    // The form sends the stored seller back beside the new order: no choice of a person's.
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: east, seller_company: group.south.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.east.id);

    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: south });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
    await storedAs('crm_sales_order', east, { seller_company: null });
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: east });
    expect(await sellerOf('crm_invoice_request', id), 'the company the order belongs to').toBe(group.east.id);
    // The order's company, not the request's own: this order belongs to South.
    const third = await siblingOrder(south);
    await storedAs('crm_sales_order', third, { seller_company: null, owning_company_id: group.south.id });
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: third });
    expect(ref((await row('crm_invoice_request', id)).owning_company_id)).toBe(group.east.id);
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: east });
    // As the request made new from that order has it.
    expect(await sellerOf('crm_invoice_request', await newRequest({ crm_sales_order: east }))).toBe(group.east.id);

    // A seller named in the same save as the move is the person's choice.
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: south, seller_company: group.south.id });
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: east, seller_company: group.east.id });
    await ok(rep, 'PATCH', `crm_invoice_request/${id}`, { crm_sales_order: south, seller_company: group.east.id });
    expect(await sellerOf('crm_invoice_request', id)).toBe(group.south.id);
  });

  it('a request takes the order before the contract, and an invoice the request before both, then the contract', async () => {
    const contract = await newContract({ seller_company: group.east.id });
    const crm_account = ref((await row('crm_contract', contract)).crm_account);
    const order = await systemInsert(verify, 'crm_sales_order', {
      name: `Order ${next()}`, crm_account, crm_contract: contract, owner_id: rep.id, owning_company_id: group.east.id, seller_company: group.south.id,
    });
    const request = await newRequest({ crm_sales_order: order.id, crm_contract: contract });
    expect(await sellerOf('crm_invoice_request', request)).toBe(group.south.id);
    await ok(rep, 'PATCH', `crm_invoice_request/${request}`, { seller_company: group.east.id });
    await create(rep, 'crm_invoice_request_line', { crm_invoice_request: request, item_name: 'Licence', quantity: 1, unit_price: 1_130, tax_rate: 13 });
    await storedAs('crm_invoice_request', request, { status: 'to_invoice' });

    const invoice = (doc: Rec): Promise<Rec> => systemInsert(verify, 'crm_invoice', {
      invoice_number: `SOURCE-${next()}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', crm_account, issue_date: '2026-12-21', amount: 113, ...doc,
    });
    const fromRequest = await invoice({ crm_invoice_request: request, crm_sales_order: order.id, crm_contract: contract });
    expect(await sellerOf('crm_invoice', String(fromRequest.id)), 'the request, changed to East').toBe(group.east.id);
    const southern = await newContract({ seller_company: group.south.id });
    const fromContract = await invoice({ crm_account: ref((await row('crm_contract', southern)).crm_account), crm_contract: southern });
    expect(await sellerOf('crm_invoice', String(fromContract.id)), 'the contract').toBe(group.south.id);
  });

  it('an invoice entered by hand on an order takes the order\'s seller, and finance corrects it', async () => {
    const order = await newOrder({ seller_company: group.south.id });
    const { crm_account } = await row('crm_sales_order', order);
    const id = await create(finance, 'crm_invoice', {
      invoice_number: `HAND-${next()}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', crm_account: ref(crm_account),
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

  it('a company with no legal name, or one of spaces only, signs with its unit\'s name, and prints it before', async () => {
    const [bare] = await verify.seed('sys_business_unit', [{
      name: '华北公司二', legal_name: '   ', tax_id: '  ', kind: 'company', active: true, parent_business_unit_id: group.top.id, organization_id: group.organizationId,
    }]);
    const id = await newContract({ seller_company: bare!.id });
    expect(await printed(rep, 'crm_contract', id)).toEqual({ name: '华北公司二', tax: null });
    await approveContract(verify, id);
    await ok(rep, 'PATCH', `crm_contract/${id}`, { signed_copy: await signedCopy() });
    expect(await row('crm_contract', id)).toMatchObject({ status: 'activated', seller_signed_name: '华北公司二', seller_signed_tax_id: null });
    expect(await printed(rep, 'crm_contract', id)).toEqual({ name: '华北公司二', tax: null });
  });

  it('a unit of another organization never signs', async () => {
    const [foreign] = await verify.seed('sys_business_unit', [{ name: 'Foreign Co', legal_name: 'Foreign Limited', kind: 'company', active: true, organization_id: 'org_elsewhere' }]);
    const id = await newContract();
    await approveContract(verify, id);
    await storedAs('crm_contract', id, { seller_company: foreign!.id });
    await systemUpdate(verify, 'crm_contract', { id, signed_copy: await signedCopy() });
    const stored = await row('crm_contract', id);
    expect(stored.status).toBe('activated');
    expect(String(stored.seller_signed_name)).not.toContain('Foreign');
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

  it('one that needs an approval (#3207) signs with its own seller once a person may accept it, and not before', async () => {
    for (const [extra, seller] of [[{}, EAST], [{ seller_company: group.south.id }, SOUTH]] as const) {
      // No lines, so a sales manager approves it first.
      const id = await newQuote(extra);
      const accept = { status: 'accepted', signed_copy: await signedCopy() };
      const early = await send(rep, 'PATCH', `crm_quote/${id}`, accept);
      expect([early.status, early.body.error?.code ?? early.body.code], JSON.stringify(early.body)).toEqual([409, 'RECORD_LOCKED']);
      expect((await row('crm_quote', id)).seller_signed_name ?? null).toBeNull();
      await grantQuoteApproval(verify, id);
      await ok(rep, 'PATCH', `crm_quote/${id}`, { status: 'presented' });
      await ok(rep, 'PATCH', `crm_quote/${id}`, accept);
      expect(await row('crm_quote', id)).toMatchObject({ status: 'accepted', seller_signed_name: seller.name, seller_signed_tax_id: seller.tax });
    }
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
