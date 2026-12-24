// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, committedFile, type Person } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * A multi-order contract's Contract Value may not be lowered below what was
 * already invoiced, or received, under it (hotcrm#3053, the Order to Cash
 * module's `contract_value_below_invoiced` / `contract_value_below_received`,
 * `src/o2c/extensions/contract-account.extension.ts`), on the shipped app
 * booted by `@objectstack/verify`:
 *
 *  - Change on an activated multi-order contract to a value below Invoiced or
 *    Received is refused, naming the amount, and the value stays; a value
 *    equal to the figure is not below it.
 *  - A draft multi-order contract's own edit is judged the same way.
 *  - A transition gate: a contract already below its figures saves any other
 *    edit, and Other is not judged (the design names the multi-order contract
 *    alone; an order contract follows its order, whose re-confirm rule covers it).
 */

type Rec = Record<string, any>;
const num = (v: unknown): number => Number(v ?? 0);
const amt = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Since hotcrm#3055 the invoice-side floor is Invoiced plus Requested (the
// invoice requests in flight), and the message names both.
const INVOICED = (invoiced: number, requested = 0): string =>
  `A multi-order contract's Contract Value cannot go below what was already invoiced under it (${amt(invoiced)}) plus what its invoice requests in flight hold (${amt(requested)}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together.`;
const RECEIVED = (received: number): string =>
  `A multi-order contract's Contract Value cannot go below what was already received under it (${amt(received)}). Deal with the overpayment first, or choose a value of at least that.`;
const INVOICED_ZH = (invoiced: number, requested = 0): string =>
  `多订单合同的合同金额不能低于该合同下已开票的金额（${amt(invoiced)}）与开票申请占用金额（${amt(requested)}）之和。请先作废或更正发票、撤回或取消开票申请，或把合同金额设为不低于两者之和。`;

let verify: VerifyStack;
let admin: string;
let manager: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  manager = await signUpPerson(verify, 'manager@contract-value-floor.test', {
    name: 'Floor Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);

const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
const settle = (check: () => Promise<void>): Promise<void> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const refusal = (p: Promise<unknown>): Promise<Rec | null> => p.then(() => null, (e: Rec) => e);

/** A contract of `form` at 12 000 over 2026, in `status`, the manager's. */
const contractOf = async (form: 'framework' | 'other', status: 'draft' | 'activated'): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{ name: `Floor Co ${++k}`, type: 'customer', owner_id: manager.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Flo', last_name: `Floor ${k}`, email: `flo${k}@contract-value-floor.test`, crm_account: account!.id, owner_id: manager.id,
  }]);
  const [c] = await verify.seed('crm_contract', [{
    name: `Floor ${form} ${k}`, crm_account: account!.id, crm_contact: contact!.id, contract_form: form, contract_value: 12_000,
    start_date: '2026-01-01', end_date: '2027-01-01', contract_term_months: 12, payment_terms: 'net_30',
    status, owner_id: manager.id, ...(status === 'activated' ? { signed_copy: await committedFile(verify, manager.id) } : {}),
  }]);
  return c!;
};

/** Issued invoices and payments recorded on the contract itself. */
const record = async (c: Rec, invoiced: number, received: number): Promise<void> => {
  await verify.hooks.run('crm_invoice', 'insert', {
    ...INVOICE_KIND, invoice_number: `INV-FLOOR-${++k}`, crm_contract: c.id, issue_date: '2026-10-01', amount: invoiced,
  }, { as: admin });
  // A payment's Amount is above 0: no payment for a received of 0.
  if (received > 0) {
    await verify.hooks.run('crm_payment', 'insert', { crm_contract: c.id, payment_date: '2026-10-02', amount: received }, { as: admin });
  }
  await settle(async () => {
    const row = await stored(c.id);
    expect([num(row.invoiced_amount), num(row.received_amount)]).toEqual([invoiced, received]);
  });
};

/** Change as the manager, through the write the Change action makes. */
const change = async (c: Rec, value: number, lang?: string): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/crm_contract/${c.id}`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json', authorization: `Bearer ${manager.token}`, ...(lang ? { 'accept-language': lang } : {}),
    },
    body: JSON.stringify({
      change_reason: `Re-scoped ${++k}`, change_amendment: await committedFile(verify, manager.id), change_new_value: value,
    }),
  });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Rec };
};
const edit = async (c: Rec, patch: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(manager.token, 'PATCH', `/data/crm_contract/${c.id}`, patch);
  return { status: res.status, body: (await res.json().catch(() => ({}))) as Rec };
};
/** The ADR-0112 envelope, then the rule's own message on the Contract Value. */
const refused = (res: { status: number; body: Rec }, ...messages: string[]): void => {
  expect(res.status, JSON.stringify(res.body)).toBe(400);
  expect(res.body.code).toBe('VALIDATION_FAILED');
  const fields = (res.body.fields ?? []) as Rec[];
  expect(fields.map((f) => [f.field, f.code, f.message]).sort()).toEqual(
    messages.map((m) => ['contract_value', 'rule_violation', m]).sort(),
  );
};

describe('Change on an activated multi-order contract (hotcrm#3053)', () => {
  let c: Rec;
  beforeAll(async () => {
    c = await contractOf('framework', 'activated');
    await record(c, 9_000, 7_000);
  }, 60_000);

  it('below Invoiced: refused, naming the invoiced amount, and the value stays', async () => {
    refused(await change(c, 8_000), INVOICED(9_000));
    expect(num((await stored(c.id)).contract_value)).toBe(12_000);
    // In Chinese, from the module's own pack.
    refused(await change(c, 8_000, 'zh-CN'), INVOICED_ZH(9_000));
  });

  it('below both: refused by both rules, each naming its amount', async () => {
    refused(await change(c, 6_000), INVOICED(9_000), RECEIVED(7_000));
    expect(num((await stored(c.id)).contract_value)).toBe(12_000);
  });

  it('a value equal to Invoiced is not below it, and the change saves', async () => {
    const res = await change(c, 9_000);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(num((await stored(c.id)).contract_value)).toBe(9_000);
  });
});

describe('a draft multi-order contract, an Other contract, and one already below', () => {
  it('a draft multi-order contract\'s own edit below Received is refused', async () => {
    const c = await contractOf('framework', 'draft');
    await record(c, 1_000, 5_000);
    refused(await edit(c, { contract_value: 4_000 }), RECEIVED(5_000));
    expect(num((await stored(c.id)).contract_value)).toBe(12_000);
    expect((await edit(c, { contract_value: 5_000 })).status).toBe(200);
  });

  it('Other is not judged: its value may go below Invoiced, and Uninvoiced then reads below 0', async () => {
    const c = await contractOf('other', 'draft');
    await record(c, 9_000, 0);
    const res = await edit(c, { contract_value: 8_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    await settle(async () => expect(num((await stored(c.id)).uninvoiced_amount)).toBe(-1_000));
  });

  it('a multi-order contract already below its figures saves an edit that leaves the value alone', async () => {
    const c = await contractOf('framework', 'draft');
    await record(c, 15_000, 0);
    const res = await edit(c, { description: 'Notes only' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(num((await stored(c.id)).contract_value)).toBe(12_000);
  });
});
