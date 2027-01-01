// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { dialogOffers } from './helpers/record-dialog';

/**
 * The invoice's Status is on no New or Edit form (hotcrm#3223), on the booted
 * app.
 *
 * - **New** does not offer Status, so an invoice cannot be entered as
 *   Cancelled from the console; a new invoice is Issued.
 * - **Edit** does not let a person change it either: Void (reason, date,
 *   copies recovered) and Request Red Reversal move it.
 * - **The rules behind the status stay**: a voided invoice is still moved by
 *   nobody but an administrator, on every door.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let ar: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  ar = await signUpPerson(verify, 'ar@o2c-invoice-status-form.test', {
    name: 'Status AR', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const TODAY = new Date().toISOString().slice(0, 10);
const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    body: JSON.stringify(doc),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (id: string): Promise<Rec> => (await verify.rows('crm_invoice', { id }))[0]!;
const codeOf = (body: Rec): string => String(body.code ?? body.error?.code ?? '');
const invoiceDef = (): Rec => verify.metadata.items<Rec>('object').find((o) => o.name === 'crm_invoice')!;

/** A paper invoice entered as the console's New form sends it: no `status` key. */
const enteredOnNew = async (): Promise<string> => {
  const [account] = await verify.seed('crm_account', [{ name: `Status Account ${++k}`, type: 'customer', industry: 'technology' }]);
  const res = await send(ar, 'POST', 'data/crm_invoice', {
    invoice_number: `STATUS-${k}`, crm_account: account!.id, issue_date: TODAY, amount: 1_000,
    invoice_type: 'vat_special', invoice_medium: 'paper',
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return String(res.body.record?.id ?? res.body.id);
};

describe('the invoice\'s Status is on no New or Edit form (#3223)', () => {
  it('Status is offered on neither form, stays required and defaults to Issued', () => {
    const status = invoiceDef().fields.status;
    expect(dialogOffers('status', status, 'create')).toBe(false);
    expect(dialogOffers('status', status, 'edit')).toBe(false);
    expect(status.required).toBe(true);
    expect(status.defaultValue).toBe('issued');
  });

  it('an invoice saved from New, with no status, is Issued', async () => {
    expect((await row(await enteredOnNew())).status).toBe('issued');
  });

  it('Void still moves it to Cancelled, and then only an administrator moves it back', async () => {
    const id = await enteredOnNew();
    const voided = await send(ar, 'POST', 'actions/crm_invoice/void_invoice', {
      recordId: id, params: { void_reason: 'Wrong buyer title.', void_date: TODAY, copies_recovered: true },
    });
    expect(voided.status, JSON.stringify(voided.body)).toBe(200);
    expect((await row(id)).status).toBe('cancelled');

    const back = await send(ar, 'PATCH', `data/crm_invoice/${id}`, { status: 'issued' });
    expect(back.status, JSON.stringify(back.body)).toBe(403);
    expect(codeOf(back.body)).toBe('FORBIDDEN');
    expect((await row(id)).status).toBe('cancelled');
  });
});
