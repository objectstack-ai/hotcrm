// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { expect } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { EAST_PROFILE, SOUTH_PROFILE, groupStack, joinUnit, type Group } from './group-stack';
import { committedFile, signUpPerson, systemUpdate, type Person } from './verify-stack';

/**
 * The people and documents of the seller company suites (hotcrm#3066):
 * `test/seller-company.test.ts` and `test/seller-company-locked.test.ts`. The
 * exported `let`s are filled by {@link bootSellerSuite}, which each file calls
 * in its `beforeAll`.
 *
 * Every write that a person makes is a REST call as that person.
 */

export type Rec = Record<string, any>;
export let group: Group;
export let verify: VerifyStack;
export let rep: Person;
export let southRep: Person;
export let finance: Person;
let k = 0;
/** The next number, for a name of its own. */
export const next = (): number => ++k;


/** Boot the group once, with its three people. The suite that asks names the domain of their addresses. */
export async function bootSellerSuite(domain: string): Promise<void> {
  group = await groupStack();
  verify = group.verify;
  rep = await signUpPerson(verify, `east@${domain}`, { name: 'East Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  southRep = await signUpPerson(verify, `south@${domain}`, { name: 'South Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, `fin@${domain}`, { name: 'Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'] });
  await joinUnit(group, rep.id, group.east);
  await joinUnit(group, southRep.id, group.south);
  // Shared finance sits at the head of the group: an approval step of a company
  // that has no accountant of its own goes there.
  await joinUnit(group, finance.id, group.top);
}

export const send = async (who: Person, method: string, path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, method, `/data/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
export const ok = async (who: Person, method: string, path: string, doc?: Rec): Promise<Rec> => {
  const { status, body } = await send(who, method, path, doc);
  expect(status, JSON.stringify(body)).toBeLessThan(300);
  return (body.record ?? body) as Rec;
};
export const create = async (who: Person, object: string, doc: Rec): Promise<string> => String((await ok(who, 'POST', object, doc)).id);
export const ref = (v: unknown): unknown => (v && typeof v === 'object' ? (v as Rec).id : v ?? null);
export const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
export const sellerOf = async (object: string, id: string): Promise<unknown> => ref((await row(object, id)).seller_company);
/** What the printed page reads, as `who` reads the record. */
export const printed = async (who: Person, object: string, id: string): Promise<{ name: unknown; tax: unknown }> => {
  const r = await ok(who, 'GET', `${object}/${id}`);
  return { name: r.seller_name ?? null, tax: r.seller_tax_id ?? null };
};
export const EAST = { name: EAST_PROFILE.legal_name, tax: EAST_PROFILE.tax_id };
export const SOUTH = { name: SOUTH_PROFILE.legal_name, tax: SOUTH_PROFILE.tax_id };

/** An account of the East rep's with its contact and Default Billing Info. */
export const customer = async (): Promise<{ account: string; contact: string }> => {
  const [account] = await verify.seed('crm_account', [{ name: `Seller Buyer ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Bo', last_name: `Buyer ${k}`, email: `bo${k}@seller-buyer.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Seller Buyer ${k} Ltd.`, tax_id: `91310000SC${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  return { account: String(account!.id), contact: String(contact!.id) };
};
export const newContract = async (extra: Rec = {}): Promise<string> => {
  const { account, contact } = await customer();
  return create(rep, 'crm_contract', {
    name: `Contract ${k}`, crm_account: account, crm_contact: contact, contract_type: 'subscription', contract_value: 12_000,
    billing_frequency: 'monthly', start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, ...extra,
  });
};
export const newQuote = async (extra: Rec = {}): Promise<string> => {
  const { account, contact } = await customer();
  return create(rep, 'crm_quote', {
    name: `Quote ${k}`, crm_account: account, crm_contact: contact, quote_date: '2026-12-01', expiration_date: '2027-06-01', ...extra,
  });
};
export const newOrder = async (extra: Rec = {}): Promise<string> => {
  const { account } = await customer();
  return create(rep, 'crm_sales_order', { name: `Order ${k}`, crm_account: account, ...extra });
};
/** Give the unit a new profile for one case, and put the old one back. */
export const renamed = async (unit: Rec, profile: Rec, act: () => Promise<void>): Promise<void> => {
  const before = { legal_name: unit.legal_name ?? null, tax_id: unit.tax_id ?? null, name: unit.name };
  await systemUpdate(verify, 'sys_business_unit', { id: unit.id, ...profile });
  try { await act(); } finally { await systemUpdate(verify, 'sys_business_unit', { id: unit.id, ...before }); }
};
/** A stored value written past every hook and lock: what a record older than the field holds. */
export const storedAs = async (object: string, id: string, doc: Rec): Promise<void> => {
  await (verify.kernel.getService<Rec>('objectql').getDriverForObject(object) as Rec).update(object, id, doc);
};
export const accountOf = async (order: string): Promise<unknown> => ref((await row('crm_sales_order', order)).crm_account);
/** A second order of the first one's customer. */
export const siblingOrder = async (order: string, extra: Rec = {}): Promise<string> =>
  create(rep, 'crm_sales_order', { name: `Order ${next()}`, crm_account: await accountOf(order), ...extra });
export const newRequest = (doc: Rec): Promise<string> => create(rep, 'crm_invoice_request', doc);
export const signedCopy = (as: Person = rep): Promise<string> => committedFile(verify, as.id);
