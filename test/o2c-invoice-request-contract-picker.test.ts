// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { committedFile, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';
import { INVOICEABLE_CONTRACT_STATUSES } from '../src/o2c/objects/_invoice-request-status';
import invoiceRequestHooks from '../src/o2c/objects/invoice_request.hook';

/**
 * An invoice request's Contract picker lists only the account's contracts the
 * request may be submitted on (hotcrm#3249): Activated, Expired and
 * Terminated, the statuses `invoice_request_quota` accepts on a submit with no
 * order (hotcrm#3146, `contract_not_active`). Before, the picker listed the
 * account's Draft, In Approval and Pending Signature contracts too, and the
 * submit refused them. The Order picker had the same fix (hotcrm#3224,
 * `o2c-invoice-request-order-picker.test.ts`).
 *
 * The rule is one `lookupFilters` entry on `crm_contract`,
 * `status in INVOICEABLE_CONTRACT_STATUSES`, beside the field's
 * `dependsOn: ['crm_account']`, which scopes the candidate query to the
 * request's account.
 *
 * Pinned here on the booted app, as a sales rep:
 *
 *   - the entry as the registry serves it to the console;
 *   - what the picker's query admits on an account with a contract in each of
 *     the six statuses: the Activated, the Expired and the Terminated one, not
 *     another account's;
 *   - the picker and the submit agree status by status — the hook spells its
 *     list inside its sandboxed body, so this is what keeps the two equal;
 *   - the picker narrows the choice only: the Draft contract an order fills
 *     in is kept and saved, and an existing request on a Pending Signature
 *     contract still reads back with it and still saves an edit.
 *
 * Every write a person makes is a REST call as that person.
 */

type Rec = Record<string, any>;
type Entry = { field: string; operator: string; value: unknown };

const CONTRACT_STATUSES = ['draft', 'in_approval', 'pending_signature', 'activated', 'expired', 'terminated'] as const;

let verify: VerifyStack;
let rep: Person;
let k = 0;
let home: Rec;
let other: Rec;
const contracts: Record<string, string> = {};
let otherActivated: string;

const send = async (method: 'GET' | 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${rep.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

/** An account of the rep's, with its Default Billing Info and a contact. */
const accountOf = async (): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Contract Picker Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Contract Picker Buyer ${k} Ltd.`, tax_id: `91310000CP${k}X`,
    default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', is_default: true,
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Contract', last_name: `Picker ${k}`, email: `picker${k}@o2c-invoice-request-contract-picker.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  return { id: String(account!.id), contact: String(contact!.id) };
};

/**
 * A contract of `account` in `status`. Expired and Terminated are reached from
 * Activated, as a contract reaches them; the others are seeded as they are.
 */
const contractOn = async (account: Rec, status: string): Promise<string> => {
  const seeded = status === 'expired' || status === 'terminated' ? 'activated' : status;
  const [c] = await verify.seed('crm_contract', [{
    name: `Contract Picker ${status} ${++k}`, crm_account: account.id, crm_contact: account.contact, contract_form: 'framework',
    contract_value: 50_000, start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, payment_terms: 'net_30',
    status: seeded, ...(seeded === 'activated' ? { signed_copy: await committedFile(verify, rep.id) } : {}), owner_id: rep.id,
  }]);
  const id = String(c!.id);
  // At the driver: only an approved termination ends an Activated contract (hotcrm#3279).
  if (seeded !== status) await verify.kernel.getService<Rec>('objectql').getDriverForObject('crm_contract').update('crm_contract', id, { status });
  expect((await row('crm_contract', id)).status).toBe(status);
  return id;
};

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-request-contract-picker.test', {
    name: 'Contract Picker Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  home = await accountOf();
  other = await accountOf();
  for (const status of CONTRACT_STATUSES) contracts[status] = await contractOn(home, status);
  otherActivated = await contractOn(other, 'activated');
}, 180_000);

const picker = (): Rec => (verify.metadata.object('crm_invoice_request')?.fields as Rec).crm_contract;

/**
 * The picker's candidate query on a request that names `account`, read as the
 * rep over `crm_contract` and kept to the contracts this file seeded (the
 * shared set, plus `also` for one a case seeds itself): the
 * `dependsOn` equality on the account, and each `lookupFilters` entry. Only the
 * operator the field declares is spelled; anything else fails.
 */
const candidates = async (account: Rec, also: string[] = []): Promise<string[]> => {
  const where: Rec = {};
  for (const dep of picker().dependsOn as string[]) where[dep] = ({ crm_account: account.id } as Rec)[dep];
  for (const entry of (picker().lookupFilters ?? []) as Entry[]) {
    if (entry.operator === 'in') where[entry.field] = { $in: entry.value };
    else throw new Error(`unexpected operator ${entry.operator}`);
  }
  const ours = new Set([...Object.values(contracts), otherActivated, ...also]);
  const rows = await verify.rows('crm_contract', where, { as: rep.token });
  return rows.map((r) => String(r.id)).filter((id) => ours.has(id)).sort();
};

/** A draft request of the rep's on `deal`, with one line of 1,000 (rate 13 %). */
const request = async (deal: Rec): Promise<string> => {
  const res = await send('POST', 'data/crm_invoice_request', deal);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.record?.id ?? res.body.id);
  const line = await send('POST', 'data/crm_invoice_request_line', {
    crm_invoice_request: id, item_name: `Contract picker item ${++k}`, quantity: 1, unit_price: 1_000, tax_rate: 13,
  });
  expect(line.status, JSON.stringify(line.body)).toBe(201);
  return id;
};
const named = (record: Rec, field: string): unknown => {
  const v = record[field];
  return typeof v === 'object' && v ? v.id : v;
};

describe("an invoice request's Contract picker (#3249)", () => {
  it("declares the account's scope and the invoiceable-status rule", () => {
    expect(picker().dependsOn).toEqual(['crm_account']);
    expect(picker().lookupFilters).toEqual([
      { field: 'status', operator: 'in', value: ['activated', 'expired', 'terminated'] },
    ]);
    expect([...INVOICEABLE_CONTRACT_STATUSES]).toEqual(['activated', 'expired', 'terminated']);
  });

  it("lists the account's Activated, Expired and Terminated contracts only", async () => {
    expect(await candidates(home)).toEqual([contracts.activated, contracts.expired, contracts.terminated].sort());
    expect(await candidates(other)).toEqual([otherActivated]);
  });

  it('admits exactly the statuses a submit with no order accepts (#3146)', async () => {
    const quota = (invoiceRequestHooks as Rec[]).find((h) => h.name === 'invoice_request_quota');
    const notActive = String(quota!.refusals.VALIDATION_FAILED.reasons.contract_not_active.message);
    const listed = new Set(await candidates(home));
    const pickerSays: Record<string, boolean> = {};
    const submitSays: Record<string, boolean> = {};
    for (const status of CONTRACT_STATUSES) {
      pickerSays[status] = listed.has(contracts[status]!);
      const id = await request({ crm_contract: contracts[status] });
      const res = await send('PATCH', `data/crm_invoice_request/${id}`, { status: 'in_approval' });
      if (res.status === 200) submitSays[status] = true;
      else {
        expect(res.status, JSON.stringify(res.body)).toBe(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        // The wire carries no `reason` key; the refusal is told apart by its
        // sentence, read from the hook's `contract_not_active` entry.
        expect(res.body.error).toBe(notActive);
        submitSays[status] = false;
      }
    }
    expect(pickerSays).toEqual(submitSays);
    expect(Object.keys(submitSays).filter((s) => submitSays[s])).toEqual(['activated', 'expired', 'terminated']);
  });

  it('narrows the choice only: the Draft contract an order fills in is kept and saved', async () => {
    const draft = await contractOn(home, 'draft');
    const [order] = await verify.seed('crm_sales_order', [{
      name: `Contract Picker Order ${++k}`, crm_account: home.id, crm_contract: draft, status: 'confirmed', owner_id: rep.id, subtotal: 10_000,
    }]);
    const id = await request({ crm_sales_order: order!.id });
    expect((await row('crm_invoice_request', id)).crm_contract).toBe(draft);
    const edited = await send('PATCH', `data/crm_invoice_request/${id}`, { notes: 'Edited with a Draft contract from the order.' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await row('crm_invoice_request', id)).crm_contract).toBe(draft);
  });

  it('narrows the choice only: an existing request on a contract the picker no longer lists keeps it and still saves', async () => {
    // A request made before the picker narrowed (or through the API, which the
    // filter does not guard) names a Pending Signature contract; a contract
    // cannot move back from Activated, so this is how such a request exists.
    const contract = await contractOn(home, 'pending_signature');
    const id = await request({ crm_contract: contract });
    // `also` puts it in the kept set, so only the status rule can leave it out.
    expect(await candidates(home, [contract])).not.toContain(contract);

    const read = await send('GET', `data/crm_invoice_request/${id}`);
    expect(read.status, JSON.stringify(read.body)).toBe(200);
    expect(named((read.body.record ?? read.body) as Rec, 'crm_contract')).toBe(contract);
    // The contract itself still opens for the rep, which is what the field shows.
    expect((await send('GET', `data/crm_contract/${contract}`)).status).toBe(200);

    const edited = await send('PATCH', `data/crm_invoice_request/${id}`, { notes: 'Edited on a contract the picker no longer lists.' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await row('crm_invoice_request', id)).crm_contract).toBe(contract);
  });
});
