// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import artifact from '../objectstack.config';
import stack from './helpers/composed-stack';
import { QuotePrintPage } from '../src/revenue/pages/quote_print.page';
import { ContractPrintPage } from '../src/sales/pages/contract_print.page';
import { approveContract, committedFile, hotcrmStack, signUpPerson, systemInsert, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * The seller company where there is one company, or none (hotcrm#3066): what
 * the open framework runs. Nobody is asked, the field is on no form, and the
 * printed document names the company, or the organization before a company
 * exists. Two companies are `test/seller-company.test.ts`.
 */

type Rec = Record<string, any>;
const OBJECTS = ['crm_quote', 'crm_sales_order', 'crm_contract', 'crm_invoice_request', 'crm_invoice'] as const;
let verify: VerifyStack;
let rep: Person;
let organization: Rec;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@seller-one-company.test', { name: 'Only Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  const { tenantId } = await verify.contextFor(rep.token);
  organization = (await verify.rows('sys_organization', { id: tenantId }))[0]!;
}, 180_000);

const call = async (method: string, path: string, doc?: Rec): Promise<Rec> => {
  const res = await verify.apiAs(rep.token, method, `/data/${path}`, doc);
  const body = (await res.json()) as Rec;
  expect(res.status, JSON.stringify(body)).toBeLessThan(300);
  return (body.record ?? body) as Rec;
};
const newContract = async (): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{ name: `One Buyer ${++k}`, type: 'customer', owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Bo', last_name: `One ${k}`, email: `bo${k}@seller-one-company.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  return String((await call('POST', 'crm_contract', {
    name: `One Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, contract_type: 'subscription', contract_value: 500,
    billing_frequency: 'monthly', start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12,
  })).id);
};
const seller = async (id: string): Promise<Rec> => {
  const r = await call('GET', `crm_contract/${id}`);
  return { company: r.seller_company ?? null, name: r.seller_name ?? null, tax: r.seller_tax_id ?? null };
};
/** `previous: undefined` leaves it unbound, as the console's New form does. */
const holds = (condition: unknown, record: Rec, previous?: Rec | null): boolean => {
  const result = ExpressionEngine.evaluate<boolean>(condition as never, { record, ...(previous === undefined ? {} : { previous }) } as never) as Rec;
  expect(result.ok, JSON.stringify(result)).toBe(true);
  return result.value === true;
};

describe('one company, or none', () => {
  it.each(OBJECTS)('%s: Seller Company is on no form and asked of nobody while it is empty', (object) => {
    const field = verify.metadata.object(object)!.fields.seller_company as Rec;
    // The New form: a condition it cannot evaluate would show the field.
    expect(holds(field.visibleWhen, {})).toBe(false);
    expect(holds(field.visibleWhen, { seller_company: null })).toBe(false);
    for (const [record, previous] of [[{}, null], [{ seller_company: null }, null], [{ id: 'r', seller_company: null }, { id: 'r', seller_company: null }], [{ id: 'r' }, { id: 'r' }]] as const) {
      expect(holds(field.visibleWhen, record, previous)).toBe(false);
      expect(holds(field.requiredWhen, record, previous)).toBe(false);
    }
    expect(holds(field.visibleWhen, { seller_company: 'bu_1' }, { seller_company: 'bu_1' })).toBe(true);
    // Emptied in Edit: it stays in view, marked required.
    expect(holds(field.visibleWhen, { id: 'r', seller_company: null }, { id: 'r', seller_company: 'bu_1' })).toBe(true);
    expect(holds(field.requiredWhen, { id: 'r', seller_company: null }, { id: 'r', seller_company: 'bu_1' })).toBe(true);
  });

  it('a contract signed by an organization with no company keeps the organization\'s name', async () => {
    const id = await newContract();
    await approveContract(verify, id);
    await call('PATCH', `crm_contract/${id}`, { signed_copy: await committedFile(verify, rep.id) });
    const { crm_account, crm_contact } = (await verify.rows('crm_contract', { id }))[0]!;
    const imported = await systemInsert(verify, 'crm_contract', {
      name: 'Imported', crm_account, crm_contact, billing_frequency: 'monthly', contract_type: 'subscription', contract_value: 1,
      start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, owner_id: rep.id, organization_id: organization.id,
      status: 'activated', signed_copy: await committedFile(verify, rep.id),
    });
    // The timeline tells of the signing, and shows no value of a hidden field.
    const told = async (record: unknown): Promise<string> => (await verify.rows('sys_activity', { object_name: 'crm_contract', record_id: record }, { as: rep.token }))
      .map((a) => String(a.summary)).join('\n');
    expect(await told(id)).toMatch(/^Status: Pending Signature → Activated/m);
    expect(await told(id)).not.toMatch(/seller/i);
    for (const record of [id, imported.id]) expect(await told(record)).not.toContain(organization.name);
    await systemUpdate(verify, 'sys_organization', { id: organization.id, name: 'Renamed Organization' });
    try {
      for (const signed of [id, String(imported.id)]) expect(await seller(signed)).toEqual({ company: null, name: organization.name, tax: null });
      expect((await seller(await newContract())).name, 'a draft prints the new one').toBe('Renamed Organization');
    } finally {
      await systemUpdate(verify, 'sys_organization', { id: organization.id, name: organization.name });
    }
  });

  it('prints the organization before there is a company, then the company, then its legal name; the signature keeps it', async () => {
    const id = await newContract();
    expect(await seller(id)).toEqual({ company: null, name: organization.name, tax: null });

    const [company] = await verify.seed('sys_business_unit', [{ name: 'Only Co', kind: 'company', active: true, organization_id: organization.id }]);
    await verify.seed('sys_business_unit_member', [{ business_unit_id: company!.id, user_id: rep.id, is_primary: true }]);
    const own = await newContract();
    expect(await seller(own), 'one company: nothing is filled').toEqual({ company: null, name: 'Only Co', tax: null });

    await systemUpdate(verify, 'sys_business_unit', { id: company!.id, legal_name: 'Only Company Limited', tax_id: 'TAX-ONLY-1' });
    expect(await seller(own)).toEqual({ company: null, name: 'Only Company Limited', tax: 'TAX-ONLY-1' });

    await approveContract(verify, own);
    await call('PATCH', `crm_contract/${own}`, { signed_copy: await committedFile(verify, rep.id) });
    await systemUpdate(verify, 'sys_business_unit', { id: company!.id, legal_name: 'Renamed Limited', tax_id: 'TAX-ONLY-2' });
    expect(await seller(own)).toEqual({ company: null, name: 'Only Company Limited', tax: 'TAX-ONLY-1' });
  });
});

describe('Seller Is Not the Owning Company (hotcrm#3068)', () => {
  it('is empty on the five documents, for documents of no company and of the one company', async () => {
    const company = (await verify.rows('sys_business_unit', { name: 'Only Co' }))[0]!;
    for (const owning_company_id of [null, company.id]) {
      const contract = (await verify.rows('crm_contract', { id: await newContract() }))[0]!;
      const of = { crm_account: contract.crm_account, crm_contact: contract.crm_contact, owner_id: rep.id };
      const made: Rec = {
        crm_contract: contract,
        crm_quote: (await verify.seed('crm_quote', [{ name: 'One Quote', ...of, quote_date: '2026-12-01', expiration_date: '2027-06-01' }]))[0],
        crm_sales_order: (await verify.seed('crm_sales_order', [{ name: 'One Order', crm_account: of.crm_account, owner_id: rep.id }]))[0],
        crm_invoice_request: (await verify.seed('crm_invoice_request', [{ crm_account: of.crm_account, crm_contract: contract.id, owner_id: rep.id, requested_by: rep.id }]))[0],
        crm_invoice: (await verify.seed('crm_invoice', [{
          invoice_number: `ONE-${++k}`, invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', crm_account: of.crm_account, issue_date: '2026-12-21', amount: 1,
        }]))[0],
      };
      for (const object of OBJECTS) {
        await (verify.kernel.getService<Rec>('objectql').getDriverForObject(object) as Rec).update(object, made[object].id, { owning_company_id });
      }
    }
    const admin = await verify.signIn();
    for (const object of OBJECTS) {
      const rules = ((((stack as Rec).views as Rec[]).find((v) => v.list?.data?.object === object)!.listViews as Rec).seller_not_owning_company.filter as Rec[])
        .map((r) => [r.field, r.operator, r.value ?? null]);
      const ids = async (query: string): Promise<unknown[]> => {
        const res = await verify.apiAs(admin, 'GET', `/data/${object}?top=500${query}`);
        const body = (await res.json()) as Rec;
        expect(res.status, JSON.stringify(body)).toBe(200);
        return (body.records ?? body.data) as Rec[];
      };
      expect((await ids('')).length, `${object}: there are documents`).toBeGreaterThanOrEqual(2);
      expect(await ids(`&filter=${encodeURIComponent(JSON.stringify(rules))}`), object).toEqual([]);
    }
  });
});

describe('the printed quote and contract', () => {
  const texts = (node: unknown): Rec[] => {
    if (Array.isArray(node)) return node.flatMap(texts);
    if (!node || typeof node !== 'object') return [];
    const n = node as Rec;
    return [...(n.type === 'element:text' ? [n] : []), ...Object.values(n).flatMap(texts)];
  };

  it.each([['quote', QuotePrintPage, 1], ['contract', ContractPrintPage, 2]] as const)('the %s names the seller, never the product', (_name, page, times) => {
    const blocks = texts(page.regions);
    expect(JSON.stringify(blocks.map((b) => b.properties))).not.toContain('HotCRM');
    const named = blocks.filter((b) => b.properties.content === '${record.seller_name}');
    expect(named).toHaveLength(times);
    const taxed = blocks.filter((b) => JSON.stringify(b.properties.content).includes('record.seller_tax_id'));
    expect(taxed).toHaveLength(1);
    // The number stands in the header under the name, labelled in each language.
    const header = texts((page.regions as Rec[]).find((r) => r.name === 'header')).map((b) => b.id);
    expect(header).toEqual([`${_name}_print_seller`, `${_name}_print_seller_tax`]);
    for (const locale of ['en', 'zh-CN', 'ja-JP', 'es-ES']) expect(taxed[0]!.properties.content[locale], locale).toMatch(/^.+[:：] ?\$\{record\.seller_tax_id\}$/);
    // Without a value the line is left out, not printed empty.
    for (const [block, field] of [...named.map((b) => [b, 'seller_name'] as const), [taxed[0]!, 'seller_tax_id'] as const]) {
      for (const value of [undefined, null, '']) expect(holds(block.visibleWhen, value === undefined ? {} : { [field]: value }, null)).toBe(false);
      expect(holds(block.visibleWhen, { [field]: 'X' }, null)).toBe(true);
    }
  });
});

describe('the seller has no effect on access (D5 of objectstack#43915)', () => {
  it('no permission set and no sharing rule of the app reads it', () => {
    const manifests = ((artifact as unknown as Rec).packages as Rec[]).map((p) => p.manifest as Rec);
    const sets = manifests.flatMap((m) => (m.permissions ?? []) as Rec[]);
    const rules = manifests.flatMap((m) => (m.sharingRules ?? []) as Rec[]);
    expect(sets.length).toBeGreaterThan(0);
    expect(rules.length).toBeGreaterThan(0);
    expect(JSON.stringify([sets, rules])).not.toContain('seller_');
  });
});
