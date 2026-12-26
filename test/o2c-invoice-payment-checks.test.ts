// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { INVOICE_KIND, TODAY, voidOn, KIND_HEADER, KIND_CELLS } from './helpers/invoice-kind';

/**
 * Three input checks on finance's records (hotcrm#2830, the maintainer's
 * ruling 「2830 直接派发」 on the seat's default):
 *
 * - a second **issued** invoice with the same Invoice Number on the same
 *   account is refused (409 `DUPLICATE_VALUE`, naming the number and the
 *   account); a cancelled invoice's number may be issued again;
 * - a Due Date before the Issue Date is refused (400 `VALIDATION_FAILED`),
 *   with a sentence naming both dates;
 * - a payment of 0 is refused (400 `VALIDATION_FAILED`).
 *
 * Measured on `main` at `776e7b7` before this change, as finance
 * (`ar_accountant`) through `POST /api/v1/data/...`: each of the three
 * answered 201. The import is the same door's other entrance: each row the
 * form refuses fails its row there with the same code.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let finance: Person;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  finance = await signUpPerson(verify, 'fin@o2c-invoice-payment-checks.test', {
    name: 'Checks Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
}, 180_000);

const accountOf = async (): Promise<Rec> =>
  (await verify.seed('crm_account', [{ name: `Checks Account ${++k}`, type: 'customer', industry: 'technology' }]))[0]!;

/** The form's Save, as finance: one REST request, in the caller's language when `locale` is given. */
const post = async (object: string, doc: Rec, locale?: string): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/data/${object}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${finance.token}`,
      ...(locale ? { 'accept-language': locale } : {}),
    },
    body: JSON.stringify(doc),
  });
  return { status: res.status, body: (await res.json()) as Rec };
};
const patch = async (object: string, id: string, doc: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(finance.token, 'PATCH', `/data/${object}/${id}`, doc);
  return { status: res.status, body: (await res.json()) as Rec };
};
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);

/** Finance's CSV import with the shipped mapping: the response's status and its rows. */
const importCsv = async (object: string, mappingName: string, lines: string[]): Promise<{ status: number; rows: Rec[] }> => {
  const res = await verify.apiAs(finance.token, 'POST', `/data/${object}/import`, {
    mappingName, format: 'csv', csv: `${lines.join('\n')}\n`,
  });
  const body = (await res.json()) as Rec;
  return { status: res.status, rows: (body.results ?? []) as Rec[] };
};
const DATE_REFUSAL_EN = 'The Due Date (2026-11-01) is before the Issue Date (2026-11-27). Enter a due date on or after the issue date.';
const ZERO_REFUSAL_EN = 'A payment\'s Amount must be more than 0.';
const INVOICE_HEADER = `ERP Reference,Invoice Number,Account,Order,Contract,Issue Date,Due Date,Amount,Status,${KIND_HEADER}`;
const PAYMENT_HEADER = 'ERP Reference,Account,Order,Contract,Billing Milestone,Payment Date,Amount,Method';

describe('an Invoice Number is issued once per account (#2830)', () => {
  it('a second issued invoice with the same number on the same account: 409 naming the number and the account, and one invoice', async () => {
    const account = await accountOf();
    const number = `INV-DUP-${++k}`;
    const doc = { ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: '2026-11-27', amount: 100 };
    expect((await post('crm_invoice', doc)).status).toBe(201);
    const again = await post('crm_invoice', doc);
    expect(again.status, JSON.stringify(again.body)).toBe(409);
    expect(again.body.code).toBe('DUPLICATE_VALUE');
    expect(again.body.error).toBe(
      `Invoice ${number} is already issued to ${account.name}. Open that invoice, or cancel it before issuing its number again.`,
    );
    expect(await verify.rows('crm_invoice', { invoice_number: number })).toHaveLength(1);
  });

  it('answers a zh-CN caller in Chinese', async () => {
    const account = await accountOf();
    const number = `INV-DUP-${++k}`;
    const doc = { ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: '2026-11-27', amount: 100 };
    expect((await post('crm_invoice', doc)).status).toBe(201);
    const again = await post('crm_invoice', doc, 'zh-CN');
    expect(again.status).toBe(409);
    expect(again.body.error).toBe(`发票 ${number} 已开给 ${account.name}。请打开那张发票；要重新使用这个号码，先把它作废。`);
  });

  it('the same number on another account is accepted', async () => {
    const [one, two] = [await accountOf(), await accountOf()];
    const number = `INV-DUP-${++k}`;
    expect((await post('crm_invoice', { ...INVOICE_KIND, invoice_number: number, crm_account: one.id, issue_date: '2026-11-27', amount: 100 })).status).toBe(201);
    expect((await post('crm_invoice', { ...INVOICE_KIND, invoice_number: number, crm_account: two.id, issue_date: '2026-11-27', amount: 100 })).status).toBe(201);
  });

  it('a cancelled invoice\'s number may be issued again; setting the cancelled one back to Issued is then refused', async () => {
    const account = await accountOf();
    const number = `INV-DUP-${++k}`;
    const doc = { ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: TODAY, amount: 100 };
    const first = await post('crm_invoice', doc);
    expect(first.status).toBe(201);
    expect((await patch('crm_invoice', idOf(first.body), { status: 'cancelled', ...voidOn(TODAY) })).status).toBe(200);
    expect((await post('crm_invoice', doc)).status).toBe(201);
    // Only an administrator sets a voided invoice back (hotcrm#3141); even
    // they are refused while its number is issued again.
    const back = await verify.apiAs(await verify.signIn(), 'PATCH', `/data/crm_invoice/${idOf(first.body)}`, { status: 'issued' })
      .then(async (res) => ({ status: res.status, body: (await res.json()) as Rec }));
    expect(back.status, JSON.stringify(back.body)).toBe(409);
    expect(back.body.code).toBe('DUPLICATE_VALUE');
    expect((await verify.rows('crm_invoice', { id: idOf(first.body) }))[0]!.status).toBe('cancelled');
  });

  it('a new invoice may carry a cancelled invoice\'s number while cancelled itself', async () => {
    const account = await accountOf();
    const number = `INV-DUP-${++k}`;
    const doc = { ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: TODAY, amount: 100 };
    expect((await post('crm_invoice', doc)).status).toBe(201);
    expect((await post('crm_invoice', { ...doc, status: 'cancelled', ...voidOn(TODAY) })).status).toBe(201);
  });

  it('an edit of an invoice keeps its own number; renumbering onto an issued one is refused', async () => {
    const account = await accountOf();
    const [a, b] = [`INV-DUP-${++k}`, `INV-DUP-${++k}`];
    const first = await post('crm_invoice', { ...INVOICE_KIND, invoice_number: a, crm_account: account.id, issue_date: '2026-11-27', amount: 100 });
    const second = await post('crm_invoice', { ...INVOICE_KIND, invoice_number: b, crm_account: account.id, issue_date: '2026-11-27', amount: 100 });
    const edited = await patch('crm_invoice', idOf(first.body), { invoice_number: a, crm_account: account.id, amount: 150, status: 'issued' });
    expect(edited.status, JSON.stringify(edited.body)).toBe(200);
    const renumbered = await patch('crm_invoice', idOf(second.body), { invoice_number: a });
    expect(renumbered.status, JSON.stringify(renumbered.body)).toBe(409);
    expect((await verify.rows('crm_invoice', { id: idOf(second.body) }))[0]!.invoice_number).toBe(b);
  });

  it('the import refuses the row with the same code; re-importing the invoice\'s own ERP Reference updates it', async () => {
    const account = await accountOf();
    const number = `INV-DUP-${++k}`;
    const first = await importCsv('crm_invoice', 'crm_invoice_import', [
      INVOICE_HEADER, `ERP-DUP-${k}-A,${number},${account.name},,,2026-11-27,,100,Issued,${KIND_CELLS}`,
    ]);
    expect(first.status).toBe(200);
    expect(first.rows[0]?.ok, JSON.stringify(first.rows)).toBe(true);
    const again = await importCsv('crm_invoice', 'crm_invoice_import', [
      INVOICE_HEADER,
      `ERP-DUP-${k}-A,${number},${account.name},,,2026-11-27,,120,Issued,${KIND_CELLS}`,
      `ERP-DUP-${k}-B,${number},${account.name},,,2026-11-27,,100,Issued,${KIND_CELLS}`,
    ]);
    expect(again.status).toBe(200);
    expect(again.rows[0]?.ok, JSON.stringify(again.rows)).toBe(true);
    expect(again.rows[1]).toMatchObject({
      ok: false,
      code: 'DUPLICATE_VALUE',
      error: `Invoice ${number} is already issued to ${account.name}. Open that invoice, or cancel it before issuing its number again.`,
    });
    const stored = await verify.rows('crm_invoice', { invoice_number: number });
    expect(stored).toHaveLength(1);
    expect(Number(stored[0]!.amount)).toBe(120);
  });
});

describe('a Due Date is never before the Issue Date (#2830)', () => {
  it('is refused with a sentence naming both dates, and nothing is saved', async () => {
    const account = await accountOf();
    const number = `INV-DATE-${++k}`;
    const res = await post('crm_invoice', {
      ...INVOICE_KIND, invoice_number: number, crm_account: account.id, issue_date: '2026-11-27', due_date: '2026-11-01', amount: 100,
    });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.fields?.[0], JSON.stringify(res.body)).toMatchObject({ field: 'due_date', code: 'rule_violation' });
    expect(res.body.error).toBe(DATE_REFUSAL_EN);
    expect(await verify.rows('crm_invoice', { invoice_number: number })).toHaveLength(0);
  });

  // A date is a calendar day with no zone. A rendering that reads it as UTC
  // midnight and formats it in the server's zone names the day before west of
  // UTC (measured: `date:medium` read "Oct 31, 2026" and "Nov 26, 2026" for
  // 2026-11-01 and 2026-11-27 under America/Los_Angeles). The verify stack
  // serves in this process, so the zone set here is the server's. East of UTC
  // is the other direction a local-midnight reading would shift.
  it.each([
    ['America/Los_Angeles', 31],
    ['Asia/Shanghai', 1],
  ])('names the days as typed when the server runs in %s', async (tz, localDay) => {
    const zone = process.env.TZ;
    process.env.TZ = tz;
    try {
      expect(new Date('2026-11-01').getDate(), `fixture: the process runs in ${tz}`).toBe(localDay);
      const account = await accountOf();
      const res = await post('crm_invoice', {
        ...INVOICE_KIND, invoice_number: `INV-DATE-${++k}`, crm_account: account.id, issue_date: '2026-11-27', due_date: '2026-11-01', amount: 100,
      });
      expect(res.status).toBe(400);
      expect(res.body.error).toBe(DATE_REFUSAL_EN);
    } finally {
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it('answers a zh-CN caller in Chinese', async () => {
    const account = await accountOf();
    const res = await post('crm_invoice', {
      ...INVOICE_KIND, invoice_number: `INV-DATE-${++k}`, crm_account: account.id, issue_date: '2026-11-27', due_date: '2026-11-01', amount: 100,
    }, 'zh-CN');
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('到期日（2026-11-01）早于开票日期（2026-11-27）。请填写开票日期当天或之后的到期日。');
  });

  it('a due date on the issue date, or after it, is accepted', async () => {
    const account = await accountOf();
    for (const due of ['2026-11-27', '2026-12-27']) {
      const res = await post('crm_invoice', {
        ...INVOICE_KIND, invoice_number: `INV-DATE-${++k}`, crm_account: account.id, issue_date: '2026-11-27', due_date: due, amount: 100,
      });
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    }
  });

  it('an edit that moves the issue date past the due date is refused', async () => {
    const account = await accountOf();
    const created = await post('crm_invoice', {
      ...INVOICE_KIND, invoice_number: `INV-DATE-${++k}`, crm_account: account.id, issue_date: '2026-11-01', due_date: '2026-11-15', amount: 100,
    });
    const moved = await patch('crm_invoice', idOf(created.body), { issue_date: '2026-11-20' });
    expect(moved.status, JSON.stringify(moved.body)).toBe(400);
    expect(moved.body.code).toBe('VALIDATION_FAILED');
  });

  it('the import refuses the row with the same code', async () => {
    const account = await accountOf();
    const number = `INV-DATE-${++k}`;
    const res = await importCsv('crm_invoice', 'crm_invoice_import', [
      INVOICE_HEADER, `ERP-DATE-${k},${number},${account.name},,,2026-11-27,2026-11-01,100,Issued,${KIND_CELLS}`,
    ]);
    expect(res.status).toBe(200);
    // The row carries the form's finding: its code, its field and its sentence.
    expect(res.rows[0], JSON.stringify(res.rows)).toMatchObject({ ok: false, code: 'rule_violation', field: 'due_date', error: DATE_REFUSAL_EN });
    expect(await verify.rows('crm_invoice', { invoice_number: number })).toHaveLength(0);
  });
});

describe('a payment of 0 is refused (#2830)', () => {
  it('is refused, and nothing is saved', async () => {
    const account = await accountOf();
    const res = await post('crm_payment', { crm_account: account.id, payment_date: '2026-11-27', amount: 0 });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.fields?.[0], JSON.stringify(res.body)).toMatchObject({ code: 'rule_violation' });
    expect(res.body.error).toBe(ZERO_REFUSAL_EN);
    expect(await verify.rows('crm_payment', { crm_account: account.id })).toHaveLength(0);
  });

  it('a payment of 0.01 is accepted', async () => {
    const account = await accountOf();
    expect((await post('crm_payment', { crm_account: account.id, payment_date: '2026-11-27', amount: 0.01 })).status).toBe(201);
  });

  it('the import refuses the row with the same code', async () => {
    const account = await accountOf();
    const res = await importCsv('crm_payment', 'crm_payment_import', [
      PAYMENT_HEADER, `ERP-ZERO-${++k},${account.name},,,,2026-11-27,0,Bank Transfer`,
    ]);
    expect(res.status).toBe(200);
    expect(res.rows[0], JSON.stringify(res.rows)).toMatchObject({ ok: false, code: 'rule_violation', error: ZERO_REFUSAL_EN });
    expect(await verify.rows('crm_payment', { crm_account: account.id })).toHaveLength(0);
  });

  it('an invoice of 0 is still accepted (not ruled: left as before)', async () => {
    const account = await accountOf();
    expect((await post('crm_invoice', { ...INVOICE_KIND, invoice_number: `INV-ZERO-${++k}`, crm_account: account.id, issue_date: '2026-11-27', amount: 0 })).status).toBe(201);
  });
});
