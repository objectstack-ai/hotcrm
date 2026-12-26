// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { MONTH_START, NEXT_MONTH_START, TODAY } from './helpers/invoice-kind';

/**
 * Invoicing 2 (hotcrm#3052, part of #3050), on the booted app:
 *
 * - an account keeps several **Billing Info** records, one Default kept by a
 *   hook, a Disabled one is never the Default, and only finance ticks
 *   **Verified**;
 * - an invoice carries its **type** and **medium**, required on a new
 *   invoice and optional on an older one, and shows the official combined
 *   name (**Invoice Kind**);
 * - an **e-invoice** cannot be voided (「数电发票不能作废，请申请红冲」);
 * - a **paper** invoice (or one with no medium, which counts as paper) is
 *   voided only in its issue month, with a reason, a void date and every copy
 *   recovered.
 *
 * Every write goes through `POST/PATCH /api/v1/data/...` or the import, as the
 * person the rule is about.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let finance: Person;
let controller: Person;
let rep: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  finance = await signUpPerson(verify, 'fin@o2c-billing-info.test', {
    name: 'Billing Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  controller = await signUpPerson(verify, 'ctl@o2c-billing-info.test', {
    name: 'Billing Controller', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
  });
  rep = await signUpPerson(verify, 'rep@o2c-billing-info.test', {
    name: 'Billing Rep', permissionSets: ['sales_rep'],
  });
}, 180_000);

const accountOf = async (owner?: Person): Promise<Rec> =>
  (await verify.seed('crm_account', [{
    name: `Billing Account ${++k}`, type: 'customer', industry: 'technology', ...(owner ? { owner_id: owner.id } : {}),
  }]))[0]!;

const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${who.token}`,
      ...(locale ? { 'accept-language': locale } : {}),
    },
    body: JSON.stringify(doc),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;

const E_INVOICE_REFUSAL_ZH = '数电发票不能作废，请申请红冲';
const E_INVOICE_REFUSAL_EN = 'A fully digital e-invoice cannot be voided. Request a red-letter reversal instead.';

/** A new invoice as finance registers it: type and medium named. */
const invoice = async (account: Rec, extra: Rec = {}): Promise<string> => {
  const res = await send(finance, 'POST', 'crm_invoice', {
    invoice_number: `INV-3052-${++k}`, crm_account: account.id, issue_date: MONTH_START, amount: 100,
    invoice_type: 'vat_special', invoice_medium: 'paper', ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return idOf(res.body);
};

describe('invoice type and medium (#3052)', () => {
  it('a new invoice without them is refused, naming both fields', async () => {
    const account = await accountOf();
    const res = await send(finance, 'POST', 'crm_invoice', {
      invoice_number: `INV-3052-${++k}`, crm_account: account.id, issue_date: MONTH_START, amount: 100,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    const fields = (res.body.fields ?? []).map((f: Rec) => [f.field, f.code]);
    expect(fields).toEqual(expect.arrayContaining([['invoice_type', 'required'], ['invoice_medium', 'required']]));
  });

  it.each([
    ['vat_special', 'e_invoice', 'e_vat_special'],
    ['vat_ordinary', 'e_invoice', 'e_vat_ordinary'],
    ['vat_special', 'paper', 'paper_vat_special'],
    ['vat_ordinary', 'paper', 'paper_vat_ordinary'],
  ])('invoice_kind: %s on %s shows as the combined kind %s', async (type, medium, kind) => {
    const id = await invoice(await accountOf(), { invoice_type: type, invoice_medium: medium });
    expect((await row('crm_invoice', id)).invoice_kind).toBe(kind);
  });

  it('an older invoice with neither stays editable, and with no medium its kind reads as paper', async () => {
    const id = await invoice(await accountOf());
    // An invoice stored before the fields existed: neither is held.
    const cleared = await send(finance, 'PATCH', `crm_invoice/${id}`, { invoice_type: null, invoice_medium: null });
    expect(cleared.status, JSON.stringify(cleared.body)).toBe(200);
    const edited = await send(finance, 'PATCH', `crm_invoice/${id}`, { amount: 150 });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    expect((await send(finance, 'PATCH', `crm_invoice/${id}`, { invoice_type: 'vat_ordinary' })).status).toBe(200);
    expect((await row('crm_invoice', id)).invoice_kind).toBe('paper_vat_ordinary');
  });
});

describe('an e-invoice cannot be voided (#3052)', () => {
  it('cancelling an e-invoice is refused with the card\'s message, in zh-CN and in English, and it stays Issued', async () => {
    const id = await invoice(await accountOf(), { invoice_medium: 'e_invoice' });
    const doc = { status: 'cancelled', void_reason: 'Wrong amount', void_date: TODAY, copies_recovered: true };
    const zh = await send(finance, 'PATCH', `crm_invoice/${id}`, doc, 'zh-CN');
    expect(zh.status, JSON.stringify(zh.body)).toBe(400);
    expect(zh.body.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(zh.body)).toContain(E_INVOICE_REFUSAL_ZH);
    const en = await send(finance, 'PATCH', `crm_invoice/${id}`, doc);
    expect(en.status).toBe(400);
    expect(JSON.stringify(en.body)).toContain(E_INVOICE_REFUSAL_EN);
    expect((await row('crm_invoice', id)).status).toBe('issued');
  });

  it('registering an e-invoice already cancelled is refused too', async () => {
    const account = await accountOf();
    const res = await send(finance, 'POST', 'crm_invoice', {
      invoice_number: `INV-3052-${++k}`, crm_account: account.id, issue_date: MONTH_START, amount: 100,
      invoice_type: 'vat_special', invoice_medium: 'e_invoice', status: 'cancelled',
    });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(JSON.stringify(res.body)).toContain(E_INVOICE_REFUSAL_EN);
  });

  it('turning a voided paper invoice into an e-invoice is refused', async () => {
    const id = await invoice(await accountOf(), {
      status: 'cancelled', void_reason: 'Duplicate', void_date: TODAY, copies_recovered: true,
    });
    const res = await send(finance, 'PATCH', `crm_invoice/${id}`, { invoice_medium: 'e_invoice' });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(JSON.stringify(res.body)).toContain(E_INVOICE_REFUSAL_EN);
  });
});

describe('a paper invoice is voided only in its issue month, with reason, date and copies (#3052)', () => {
  const VOID = { status: 'cancelled', void_reason: 'Wrong buyer title', void_date: TODAY, copies_recovered: true };

  it('voided in the issue month with all three: accepted', async () => {
    const id = await invoice(await accountOf());
    const res = await send(finance, 'PATCH', `crm_invoice/${id}`, VOID);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect((await row('crm_invoice', id)).status).toBe('cancelled');
  });

  it('a void date in a later month is refused, and the invoice stays Issued', async () => {
    const id = await invoice(await accountOf());
    const res = await send(finance, 'PATCH', `crm_invoice/${id}`, { ...VOID, void_date: NEXT_MONTH_START });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.fields?.[0], JSON.stringify(res.body)).toMatchObject({ field: 'void_date', code: 'rule_violation' });
    const zh = await send(finance, 'PATCH', `crm_invoice/${id}`, { ...VOID, void_date: NEXT_MONTH_START }, 'zh-CN');
    expect(JSON.stringify(zh.body)).toContain(`纸质发票只能在开票当月（${MONTH_START}）作废。跨月后请申请红冲。`);
    expect((await row('crm_invoice', id)).status).toBe('issued');
  });

  it.each([
    ['void_reason', { void_reason: null }],
    ['void_date', { void_date: null }],
  ])('without %s it is refused', async (field, missing) => {
    const id = await invoice(await accountOf());
    const res = await send(finance, 'PATCH', `crm_invoice/${id}`, { ...VOID, ...missing });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect((res.body.fields ?? []).map((f: Rec) => [f.field, f.code])).toContainEqual([field, 'required']);
  });

  it('without every copy recovered it is refused', async () => {
    const id = await invoice(await accountOf());
    const res = await send(finance, 'PATCH', `crm_invoice/${id}`, { ...VOID, copies_recovered: false });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.fields?.[0], JSON.stringify(res.body)).toMatchObject({ field: 'copies_recovered', code: 'rule_violation' });
  });

  it('an older invoice with no medium is voided under the paper rules', async () => {
    const id = await invoice(await accountOf());
    expect((await send(finance, 'PATCH', `crm_invoice/${id}`, { invoice_medium: null })).status).toBe(200);
    expect((await send(finance, 'PATCH', `crm_invoice/${id}`, { ...VOID, void_date: NEXT_MONTH_START })).status).toBe(400);
    expect((await send(finance, 'PATCH', `crm_invoice/${id}`, VOID)).status).toBe(200);
  });
});

describe('the invoice import carries type, medium and the void fields (#3052)', () => {
  const HEADER = 'ERP Reference,Invoice Number,Account,Order,Contract,Issue Date,Due Date,Amount,Invoice Type,Invoice Medium,Status,Void Reason,Void Date,All Copies Recovered';
  const importCsv = async (lines: string[]): Promise<Rec[]> => {
    const res = await verify.apiAs(finance.token, 'POST', '/data/crm_invoice/import', {
      mappingName: 'crm_invoice_import', format: 'csv', csv: `${lines.join('\n')}\n`,
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as Rec).results ?? [];
  };

  it('a row names type and medium by label or by the Chinese name; one without them fails; an e-invoice row cannot be Cancelled', async () => {
    const account = await accountOf();
    const n = ++k;
    const rows = await importCsv([
      HEADER,
      `ERP-3052-${n}-A,INV-3052-${n}-A,${account.name},,,${MONTH_START},,100,VAT Special Invoice,Fully Digital E-invoice,Issued,,,`,
      `ERP-3052-${n}-B,INV-3052-${n}-B,${account.name},,,${MONTH_START},,100,增值税普通发票,纸质发票,Cancelled,Duplicate,${TODAY},true`,
      `ERP-3052-${n}-C,INV-3052-${n}-C,${account.name},,,${MONTH_START},,100,,,Issued,,,`,
      `ERP-3052-${n}-D,INV-3052-${n}-D,${account.name},,,${MONTH_START},,100,增值税专用发票,数电发票,Cancelled,Duplicate,${TODAY},true`,
    ]);
    expect(rows.map((r) => r.ok), JSON.stringify(rows)).toEqual([true, true, false, false]);
    const [a] = await verify.rows('crm_invoice', { erp_ref: `ERP-3052-${n}-A` });
    expect(a).toMatchObject({ invoice_type: 'vat_special', invoice_medium: 'e_invoice', invoice_kind: 'e_vat_special' });
    const [b] = await verify.rows('crm_invoice', { erp_ref: `ERP-3052-${n}-B` });
    expect(b).toMatchObject({ invoice_kind: 'paper_vat_ordinary', status: 'cancelled', void_reason: 'Duplicate' });
    expect(Boolean(b!.copies_recovered)).toBe(true);
    expect(JSON.stringify(rows[3])).toContain(E_INVOICE_REFUSAL_EN);
  });
});

describe('an account\'s billing info (#3052)', () => {
  const billing = async (who: Person, account: Rec, extra: Rec = {}): Promise<string> => {
    const res = await send(who, 'POST', 'crm_billing_info', {
      crm_account: account.id, invoice_title: `Title ${++k}`, tax_id: `91310000MA1K${k}`,
      default_invoice_type: 'vat_special', default_invoice_medium: 'e_invoice', ...extra,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    return idOf(res.body);
  };

  it('billing_info_default_per_account: a rep keeps several on their account; marking one Default clears the other', async () => {
    const account = await accountOf(rep);
    const first = await billing(rep, account, { is_default: true });
    const second = await billing(rep, account);
    expect((await row('crm_billing_info', first)).is_default).toBe(true);
    expect((await send(rep, 'PATCH', `crm_billing_info/${second}`, { is_default: true })).status).toBe(200);
    expect(Boolean((await row('crm_billing_info', first)).is_default)).toBe(false);
    expect((await row('crm_billing_info', second)).is_default).toBe(true);
    // Another account's Default is left alone.
    const other = await billing(rep, await accountOf(rep), { is_default: true });
    expect((await row('crm_billing_info', other)).is_default).toBe(true);
    expect((await row('crm_billing_info', second)).is_default).toBe(true);
  });

  it('billing_info_disabled_not_default: disabling the Default clears it; a record saved Disabled is never the Default', async () => {
    const account = await accountOf(rep);
    const id = await billing(rep, account, { is_default: true });
    expect((await send(rep, 'PATCH', `crm_billing_info/${id}`, { disabled: true })).status).toBe(200);
    expect(await row('crm_billing_info', id)).toMatchObject({ disabled: true });
    expect(Boolean((await row('crm_billing_info', id)).is_default)).toBe(false);
    const born = await billing(rep, account, { is_default: true, disabled: true });
    expect(Boolean((await row('crm_billing_info', born)).is_default)).toBe(false);
  });

  it('only finance ticks Verified: a rep\'s tick does not land, finance\'s and the controller\'s do', async () => {
    const account = await accountOf(rep);
    const id = await billing(rep, account);
    const byRep = await send(rep, 'PATCH', `crm_billing_info/${id}`, { verified: true });
    expect(byRep.status, JSON.stringify(byRep.body)).not.toBe(200);
    expect(Boolean((await row('crm_billing_info', id)).verified)).toBe(false);
    const byFinance = await send(finance, 'PATCH', `crm_billing_info/${id}`, { verified: true });
    expect(byFinance.status, JSON.stringify(byFinance.body)).toBe(200);
    expect((await row('crm_billing_info', id)).verified).toBe(true);
    const byController = await send(controller, 'PATCH', `crm_billing_info/${id}`, { verified: false });
    expect(byController.status, JSON.stringify(byController.body)).toBe(200);
    expect(Boolean((await row('crm_billing_info', id)).verified)).toBe(false);
  });

  it('a rep cannot reach another rep\'s account\'s billing info', async () => {
    const account = await accountOf();
    const id = await billing(finance, account);
    const res = await verify.apiAs(rep.token, 'GET', `/data/crm_billing_info/${id}`);
    expect(res.status).not.toBe(200);
  });
});
