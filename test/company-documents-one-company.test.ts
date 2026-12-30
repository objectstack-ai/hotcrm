// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { KIND_CELLS, KIND_HEADER } from './helpers/invoice-kind';

/**
 * ERP numbers and their imports in an organization of no company, and of one
 * (hotcrm#3067), on the community edition: one set of numbers for everyone
 * without a company, and with one for its members; a person outside it is a
 * set of their own. The group of two is `company-documents.test.ts`.
 *
 * The two describes run in order on one stack: the company is added between
 * them. Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let organization_id: string;
let finance: Person;
let account: Rec;
let k = 0;

const send = async (path: string, doc: Rec, who: Person = finance): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, 'POST', `/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const load = (ref: string, ...amounts: number[]): Promise<string[]> => loadAs(finance, ref, ...amounts);
const loadAs = async (who: Person, ref: string, ...amounts: number[]): Promise<string[]> => {
  const { body } = await send('data/crm_invoice/import', {
    mappingName: 'crm_invoice_import',
    format: 'csv',
    csv: `${[
      `ERP Reference,Invoice Number,Account,Issue Date,Total (Tax Incl.),Status,${KIND_HEADER}`,
      ...amounts.map((amount, i) => `${ref},ONE-${ref}-${i},${account.name},2026-12-01,${amount},Issued,${KIND_CELLS}`),
    ].join('\n')}\n`,
  }, who);
  return ((body.results ?? body.data?.results) as Rec[]).map((r) => r.code ?? r.action);
};
const held = async (ref: string): Promise<Array<[unknown, number]>> =>
  (await verify.rows('crm_invoice', { erp_ref: ref })).map((r) => [r.owning_company_id ?? null, Number(r.amount)]);
const unit = (id: string, kind: string) =>
  verify.seed('sys_business_unit', [{ id, name: id, kind, active: true, organization_id }]);

const invoiceDoc = (ref: string): Rec => ({
  invoice_number: `ONE-${++k}`, crm_account: account.id, issue_date: '2026-12-01', amount: 1, erp_ref: ref,
  invoice_type: 'vat_special', invoice_medium: 'paper',
});

/** One number: a file adds its invoice, the next updates it, and nobody enters it a second time. */
const onePerOrganization = async (ref: string, company: string | null): Promise<void> => {
  expect(await load(ref, 100)).toEqual(['created']);
  expect(await load(ref, 150)).toEqual(['updated']);
  expect(await held(ref)).toEqual([[company, 150]]);
  expect(await load(`${ref}-TWICE`, 1, 2)).toEqual(['DUPLICATE_MATCH_KEY', 'DUPLICATE_MATCH_KEY']);
  const again = await send('data/crm_invoice', invoiceDoc(ref));
  expect([again.status, JSON.stringify(again.body).includes('UNIQUE_VIOLATION')], JSON.stringify(again.body)).toEqual([409, true]);
};

beforeAll(async () => {
  verify = await hotcrmStack();
  organization_id = String((await verify.contextFor(await verify.signIn())).tenantId);
  finance = await signUpPerson(verify, 'ar@one-company.test', { name: 'AR', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
  [account] = await verify.seed('crm_account', [{ name: 'One Company Customer', type: 'prospect', billing_address: { country: 'JP' } }]) as [Rec];
}, 180_000);

describe('an organization without a company', () => {
  it('has one set of ERP references', async () => {
    await onePerOrganization('NONE-1', null);
  });
});

describe('an organization of one company', () => {
  beforeAll(async () => {
    await unit('one_co', 'company');
    await verify.seed('sys_business_unit_member', [{ user_id: finance.id, business_unit_id: 'one_co', is_primary: true }]);
  });

  it('has one set of ERP references', async () => {
    await onePerOrganization('ONE-1', 'one_co');
  });

  it('a person outside it is of no company, whose numbers a member\'s import does not find, until they join it', async () => {
    // An integration's user, often in no business unit.
    const outsider = await signUpPerson(verify, 'robot@one-company.test', { name: 'Robot', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
    const pay = (erp_ref: string, amount: number): Rec =>
      ({ crm_account: account.id, payment_date: '2026-12-02', amount, method: 'bank_transfer', erp_ref });
    const payment = async (who: Person, ref: string, amount: number): Promise<string> => {
      const { body } = await send('data/crm_payment/import', {
        mappingName: 'crm_payment_import', format: 'csv',
        csv: `ERP Reference,Account,Payment Date,Amount,Method\n${ref},${account.name},2026-12-02,${amount},Bank Transfer\n`,
      }, who);
      const [r] = (body.results ?? body.data?.results) as Rec[];
      return r!.code ?? r!.action;
    };
    const paid = async (ref: string): Promise<string[]> =>
      (await verify.rows('crm_payment', { erp_ref: ref })).map((r) => `${r.owning_company_id ?? 'none'}: ${r.amount}`).sort();

    expect([await payment(finance, 'SOLO-1', 100), await payment(outsider, 'SOLO-1', 100)]).toEqual(['created', 'created']);
    expect(await paid('SOLO-1')).toEqual(['none: 100', 'one_co: 100']);
    expect([
      (await send('data/crm_payment', pay('SOLO-2', 100))).status, (await send('data/crm_payment', pay('SOLO-2', 100), outsider)).status,
    ]).toEqual([201, 201]);
    // An invoice of the same Invoice Number is refused instead.
    expect([await load('SOLO-3', 100), await loadAs(outsider, 'SOLO-3', 100)]).toEqual([['created'], ['DUPLICATE_VALUE']]);

    await verify.seed('sys_business_unit_member', [{ user_id: outsider.id, business_unit_id: 'one_co', is_primary: true }]);
    expect([await payment(finance, 'SOLO-4', 100), await payment(outsider, 'SOLO-4', 150)]).toEqual(['created', 'updated']);
    expect(await paid('SOLO-4')).toEqual(['one_co: 150']);
  });

  it('an invoice from before the company is updated by its number once the company is written on it', async () => {
    // An unmarked record is no company's, so a file of the company does not
    // find it. `os migrate owning-companies --apply` writes the company on an
    // upgraded database; here the test writes the field itself.
    expect(await held('NONE-1')).toEqual([[null, 150]]);
    await verify.hooks.run('crm_invoice', 'update', { id: (await verify.rows('crm_invoice', { erp_ref: 'NONE-1' }))[0]!.id, owning_company_id: 'one_co' }, { system: true });
    expect(await load('NONE-1', 175)).toEqual(['updated']);
    expect(await held('NONE-1')).toEqual([['one_co', 175]]);
  });
});
