// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { KIND_CELLS, KIND_HEADER } from './helpers/invoice-kind';

/**
 * ERP numbers and their imports in an organization of no company, and of one
 * (hotcrm#3067): on the community edition, and as before the numbers became
 * one per company. The group of two is `company-documents.test.ts`.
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

const send = async (path: string, doc: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(finance.token, 'POST', `/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const load = async (ref: string, ...amounts: number[]): Promise<string[]> => {
  const { body } = await send('data/crm_invoice/import', {
    mappingName: 'crm_invoice_import',
    format: 'csv',
    csv: `${[
      `ERP Reference,Invoice Number,Account,Issue Date,Total (Tax Incl.),Status,${KIND_HEADER}`,
      ...amounts.map((amount, i) => `${ref},ONE-${ref}-${i},${account.name},2026-12-01,${amount},Issued,${KIND_CELLS}`),
    ].join('\n')}\n`,
  });
  return ((body.results ?? body.data?.results) as Rec[]).map((r) => r.code ?? r.action);
};
const held = async (ref: string): Promise<Array<[unknown, number]>> =>
  (await verify.rows('crm_invoice', { erp_ref: ref })).map((r) => [r.owning_company_id ?? null, Number(r.amount)]);
const unit = (id: string, kind: string) =>
  verify.seed('sys_business_unit', [{ id, name: id, kind, active: true, organization_id }]);

/** One number: a file adds its invoice, the next updates it, and nobody enters it a second time. */
const onePerOrganization = async (ref: string, company: string | null): Promise<void> => {
  expect(await load(ref, 100)).toEqual(['created']);
  expect(await load(ref, 150)).toEqual(['updated']);
  expect(await held(ref)).toEqual([[company, 150]]);
  expect(await load(`${ref}-TWICE`, 1, 2)).toEqual(['DUPLICATE_MATCH_KEY', 'DUPLICATE_MATCH_KEY']);
  const again = await send('data/crm_invoice', {
    invoice_number: `ONE-${++k}`, crm_account: account.id, issue_date: '2026-12-01', amount: 1, erp_ref: ref,
    invoice_type: 'vat_special', invoice_medium: 'paper',
  });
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

  it('an invoice from before the company is not entered twice: it is marked by os migrate owning-companies first', async () => {
    // The upgrade's own order, in the changeset: an unmarked record is no
    // company's, so a file of the company does not find it.
    expect(await held('NONE-1')).toEqual([[null, 150]]);
    await verify.hooks.run('crm_invoice', 'update', { id: (await verify.rows('crm_invoice', { erp_ref: 'NONE-1' }))[0]!.id, owning_company_id: 'one_co' }, { system: true });
    expect(await load('NONE-1', 175)).toEqual(['updated']);
    expect(await held('NONE-1')).toEqual([['one_co', 175]]);
  });
});
