// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { approveAccount, hotcrmStack, signUpPerson, systemInsert, type Person } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * Who may open, change and delete a plan step, an invoice request, an invoice
 * and a payment (hotcrm#3069, part A).
 *
 * The four objects still follow their customer, so the owner of a row decides
 * nothing here: this file pins the answers as they were before the owner became
 * the owner of the order (`o2c-owner-follows-source.test.ts`), and it was run
 * unchanged on the commit before that change. What the owner will decide comes
 * with the part of hotcrm#3069 that ends the following.
 *
 * Every answer is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
const people: Record<string, Person> = {};
const rows: Record<string, string[]> = {};
let k = 0;

const send = async (who: Person, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, method, `/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const create = async (who: Person, object: string, doc: Rec): Promise<string> => {
  const res = await send(who, 'POST', `data/${object}`, doc);
  expect(res.status, `${object}: ${JSON.stringify(res.body)}`).toBe(201);
  return String(res.body.id ?? res.body.data?.id ?? res.body.record?.id);
};

/**
 * Six people around one customer: its owner, the owner of the order under it
 * (who does not read the customer), the finance person who enters the invoices
 * and payments, a second one who entered none, a sales manager who writes the
 * plan and the request, and a rep with nothing to do with it.
 */
const WHO = ['customer owner', 'order owner', 'finance who enters', 'other finance', 'sales manager', 'another rep'] as const;

beforeAll(async () => {
  verify = await hotcrmStack();
  const person = async (name: (typeof WHO)[number], position: string, set: string): Promise<void> => {
    people[name] = await signUpPerson(verify, `${name.replaceAll(' ', '-')}@owner-access.test`, { name, positions: [position], permissionSets: [set] });
  };
  for (const rep of ['customer owner', 'order owner', 'another rep'] as const) await person(rep, 'crm_sales_rep', 'sales_rep');
  for (const finance of ['finance who enters', 'other finance'] as const) await person(finance, 'crm_ar_accountant', 'ar_accountant');
  await person('sales manager', 'crm_sales_manager', 'sales_manager');

  const account = await create(people['customer owner']!, 'crm_account', { name: 'Access Customer', type: 'prospect', billing_address: { country: 'JP' } });
  await approveAccount(verify, account);
  const order = await systemInsert(verify, 'crm_sales_order', {
    name: 'Access Order', crm_account: account, order_date: '2026-12-01', status: 'confirmed', subtotal: 10_000, owner_id: people['order owner']!.id,
  });
  const source = { crm_account: account, crm_sales_order: order.id };
  const [enters, manager] = [people['finance who enters']!, people['sales manager']!];
  // Two of each: one to open and change, one to delete.
  for (const n of [1, 2]) {
    (rows.crm_billing_milestone ??= []).push(await create(manager, 'crm_billing_milestone', { name: `Step ${n}`, ...source, planned_amount: 10, planned_date: '2027-01-31' }));
    (rows.crm_invoice_request ??= []).push(await create(manager, 'crm_invoice_request', { ...source }));
    (rows.crm_invoice ??= []).push(await create(enters, 'crm_invoice', { invoice_number: `ACC-${n}`, issue_date: '2026-12-01', amount: 10, ...INVOICE_KIND, ...source }));
    (rows.crm_payment ??= []).push(await create(enters, 'crm_payment', { ...source, payment_date: '2026-12-02', amount: 10, method: 'bank_transfer' }));
  }
}, 240_000);

const CHANGE: Record<string, () => Rec> = {
  crm_billing_milestone: () => ({ description: `note ${++k}` }),
  crm_invoice_request: () => ({ notes: `note ${++k}` }),
  crm_invoice: () => ({ due_date: `2027-01-${String((++k % 27) + 1).padStart(2, '0')}` }),
  crm_payment: () => ({ payment_date: `2026-12-${String((++k % 27) + 1).padStart(2, '0')}` }),
};

/** Who opens the row (by id and in the list), who changes it, and the first asked who deletes one: names of {@link WHO}. */
const answers = async (object: string): Promise<Record<'read' | 'list' | 'edit' | 'delete', string[]>> => {
  const out: Record<'read' | 'list' | 'edit' | 'delete', string[]> = { read: [], list: [], edit: [], delete: [] };
  const [kept, spare] = rows[object] as [string, string];
  for (const name of WHO) {
    const who = people[name]!;
    if ((await send(who, 'GET', `data/${object}/${kept}`)).status === 200) out.read.push(name);
    const listed = await send(who, 'POST', `data/${object}/query`, { where: { id: kept }, limit: 5 });
    if (JSON.stringify(listed.body).includes(kept)) out.list.push(name);
    if ((await send(who, 'PATCH', `data/${object}/${kept}`, CHANGE[object]!())).status === 200) out.edit.push(name);
  }
  for (const name of [...WHO].reverse()) {
    const target = (await verify.rows(object, { id: spare }))[0];
    if (!target) break;
    // The last of the list first, so the person who entered the row is not the
    // one asked; a deleted row answers nobody else.
    if ([200, 204].includes((await send(people[name]!, 'DELETE', `data/${object}/${spare}`)).status)) out.delete.push(name);
  }
  return out;
};

describe('the owner of a row changes nobody\'s access while it follows its customer', () => {
  it('reads, lists, edits and deletes as before', async () => {
    const all: Rec = {};
    for (const object of Object.keys(CHANGE)) all[object] = await answers(object);
    expect(all).toMatchInlineSnapshot(`
      {
        "crm_billing_milestone": {
          "delete": [
            "sales manager",
          ],
          "edit": [
            "customer owner",
            "sales manager",
          ],
          "list": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
          "read": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
        },
        "crm_invoice": {
          "delete": [],
          "edit": [
            "finance who enters",
            "other finance",
          ],
          "list": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
          "read": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
        },
        "crm_invoice_request": {
          "delete": [],
          "edit": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
          "list": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
          "read": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
        },
        "crm_payment": {
          "delete": [
            "other finance",
          ],
          "edit": [
            "finance who enters",
            "other finance",
          ],
          "list": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
          "read": [
            "customer owner",
            "finance who enters",
            "other finance",
            "sales manager",
          ],
        },
      }
    `);
  });
});
