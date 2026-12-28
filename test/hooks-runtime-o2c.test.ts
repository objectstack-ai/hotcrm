// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { INVOICE_KIND, TODAY, voidOn } from './helpers/invoice-kind';

type Rec = Record<string, any>;

/**
 * Runtime tests for the Order to Cash refusal hooks: the real handler
 * bodies, inside the real engine's write path, as finance (`ar_accountant`),
 * who enters invoices. What is asserted is the engine's refusal (`code` and
 * `status`) or the row it stored.
 *
 * Its own file because `hooks-runtime-service.test.ts` sits at the 100KB
 * source cap (`pnpm hygiene`). The REST and import doors of the same rules
 * are `o2c-invoice-payment-checks.test.ts`.
 *
 * Companion files: hooks-runtime.test.ts, hooks-runtime-sales.test.ts,
 * hooks-runtime-service.test.ts.
 */

let verify: VerifyStack;
let finance: Person;
let k = 0;
beforeAll(async () => {
  verify = await hotcrmStack();
  finance = await signUpPerson(verify, 'fin@hooks-runtime-o2c.test', {
    name: 'AR Accountant', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 120_000);

const as = (who: Person) => ({ as: who.token });
const stored = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
/** An account, written as the system. */
const accountOf = async (): Promise<Rec> =>
  (await verify.seed('crm_account', [{ name: `O2C Hooks Co ${++k}`, type: 'customer', industry: 'technology' }]))[0]!;

describe('invoice_number_unique', () => {
  const invoice = (account: Rec, number: string, over: Rec = {}) =>
    verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: '2026-11-27', amount: 100, ...over,
    }, as(finance));

  it('refuses a second issued invoice with the same number on the same account, naming both', async () => {
    const account = await accountOf();
    const number = `RT-INV-${++k}`;
    await invoice(account, number);
    const err = await invoice(account, number).catch((e) => e);
    expect([err?.code, err?.status ?? err?.statusCode]).toEqual(['DUPLICATE_VALUE', 409]);
    expect(String(err?.message)).toContain(`Invoice ${number} is already issued to ${account.name}. Open that invoice, or cancel it before issuing its number again.`);
    expect(await verify.rows('crm_invoice', { invoice_number: number })).toHaveLength(1);
  });

  it('holds a system write to it too', async () => {
    const account = await accountOf();
    const number = `RT-INV-${++k}`;
    await invoice(account, number);
    const refused = await verify.seed('crm_invoice', [{
      ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: '2026-11-27', amount: 100,
    }]).then(() => null, (e: Rec) => e);
    expect(refused, 'a second system insert went through').toBeTruthy();
    expect(await verify.rows('crm_invoice', { invoice_number: number })).toHaveLength(1);
  });

  it('lets a cancelled invoice\'s number be issued again, and another account use the number', async () => {
    const account = await accountOf();
    const number = `RT-INV-${++k}`;
    const first = await invoice(account, number, { issue_date: TODAY });
    await verify.hooks.run('crm_invoice', 'update', { id: first.id, status: 'cancelled', ...voidOn(TODAY) }, as(finance));
    await expect(invoice(account, number)).resolves.toBeTruthy();
    await expect(invoice(await accountOf(), number)).resolves.toBeTruthy();
  });

  it('judges an edit only when it moves the number, the account or the status', async () => {
    const account = await accountOf();
    const [a, b] = [`RT-INV-${++k}`, `RT-INV-${++k}`];
    const first = await invoice(account, a);
    const second = await invoice(account, b);
    // Re-sending its own key, as an edit form does, moves nothing.
    await verify.hooks.run('crm_invoice', 'update', { id: first.id, invoice_number: a, crm_account: account.id, status: 'issued', amount: 150 }, as(finance));
    expect(Number((await stored('crm_invoice', first.id)).amount)).toBe(150);
    const err = await verify.hooks.run('crm_invoice', 'update', { id: second.id, invoice_number: a }, as(finance)).catch((e) => e);
    expect([err?.code, err?.status ?? err?.statusCode]).toEqual(['DUPLICATE_VALUE', 409]);
    expect((await stored('crm_invoice', second.id)).invoice_number).toBe(b);
  });
});
