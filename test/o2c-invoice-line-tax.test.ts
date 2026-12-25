// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { InvoiceLine } from '../src/o2c/objects/invoice_line.object';
import { hotcrmStack } from './helpers/verify-stack';
import { INVOICE_KIND } from './helpers/invoice-kind';

/**
 * An invoice line's Tax after its amount or rate changes (hotcrm#3137), on
 * the booted app, through `PATCH /data/crm_invoice_line/:id`.
 *
 * `invoice_line_tax` fills an empty Tax as Amount ÷ (1 + rate) × rate,
 * rounded to the cent. It used to keep any Tax already there, so a line whose
 * amount was edited kept the old, now wrong, computed tax until finance
 * cleared it. Now:
 *
 *   - a Tax that was the computed one (what the old amount and the old rate
 *     give) follows the new amount or rate, and so does the invoice's Tax;
 *   - a Tax finance typed is kept, and the save comes back with the
 *     `tax_differs_from_computed` warning asking for a check;
 *   - a Tax typed in the same save wins.
 *
 * A form saves the whole record, the stored Tax included, so a Tax sent back
 * unchanged is not a typed one.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let invoiceId = '';
let k = 0;

const RULE = 'tax_differs_from_computed';

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  const [account] = await verify.seed('crm_account', [{ name: 'Line Tax Co', type: 'customer', industry: 'technology' }]);
  const res = await send('POST', 'data/crm_invoice', {
    ...INVOICE_KIND, invoice_number: `TAX-${++k}`, crm_account: account!.id, issue_date: '2026-12-20', amount: 0,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  invoiceId = String(res.body.id ?? res.body.record?.id ?? res.body.data?.id);
}, 180_000);

const num = (v: unknown): number => Number(v ?? 0);
const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
async function send(method: 'POST' | 'PATCH', path: string, doc: Rec): Promise<{ status: number; body: Rec }> {
  const res = await verify.apiAs(admin, method, `/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
}
const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_invoice_line', { id }))[0]!;
const taxOf = async (id: string): Promise<number> => num((await stored(id)).tax);
const warningsOf = (body: Rec): string[] => ((body.warnings ?? []) as Rec[]).map((w) => String(w.rule));

/** A new line on the suite's invoice; `tax` omitted is left to the hook. */
const line = async (amount: number, taxRate: number, tax?: number): Promise<string> => {
  const res = await send('POST', 'data/crm_invoice_line', {
    crm_invoice: invoiceId, amount, tax_rate: taxRate, ...(tax === undefined ? {} : { tax }),
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return String(res.body.id ?? res.body.record?.id ?? res.body.data?.id);
};
const patch = (id: string, doc: Rec) => send('PATCH', `data/crm_invoice_line/${id}`, doc);

describe('the hand-edited-tax prompt is a warning, never a refusal (#3137)', () => {
  it('is declared on crm_invoice_line with warning severity', () => {
    const rule = (InvoiceLine.validations as Rec[] | undefined)?.find((v) => v.name === RULE);
    expect(rule, `${RULE} is not declared`).toBeTruthy();
    expect({ type: rule!.type, severity: rule!.severity }).toEqual({ type: 'script', severity: 'warning' });
  });
});

describe('a computed Tax follows the amount and the rate (#3137)', () => {
  it('recomputes after the amount changes, and the invoice Tax follows', async () => {
    const id = await line(1_130, 13);
    expect(await taxOf(id)).toBe(130);
    const res = await patch(id, { amount: 2_260 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(warningsOf(res.body)).not.toContain(RULE);
    expect(await taxOf(id)).toBe(260);
    await settle(async () => {
      const lines = await verify.rows('crm_invoice_line', { crm_invoice: invoiceId });
      const sum = Math.round(lines.reduce((s, l) => s + num(l.tax), 0) * 100) / 100;
      expect(num((await verify.rows('crm_invoice', { id: invoiceId }))[0]!.tax_amount)).toBe(sum);
    });
  });

  it('recomputes after the rate changes', async () => {
    const id = await line(1_060, 13);
    expect(await taxOf(id)).toBe(121.95);
    const res = await patch(id, { tax_rate: 6 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await taxOf(id)).toBe(60);
  });

  it('recomputes when a form sends the stored Tax back unchanged with the new amount', async () => {
    const id = await line(1_130, 13);
    const before = await stored(id);
    const res = await patch(id, { crm_invoice: invoiceId, tax_rate: num(before.tax_rate), tax: num(before.tax), amount: 565 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await taxOf(id)).toBe(65);
  });
});

describe('a Tax finance typed is kept (#3137)', () => {
  it('stays after the amount changes, and the save warns', async () => {
    const id = await line(1_130, 13, 130.01);
    const res = await patch(id, { amount: 2_260 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await taxOf(id)).toBe(130.01);
    expect(res.body.warnings).toEqual(expect.arrayContaining([expect.objectContaining({ rule: RULE, severity: 'warning' })]));
  });

  it('a Tax typed in the same save wins, whatever the old one was', async () => {
    const id = await line(1_130, 13);
    const res = await patch(id, { amount: 2_260, tax: 259.99 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await taxOf(id)).toBe(259.99);
  });

  it('an edit that moves neither the amount nor the rate leaves a typed Tax alone, with no warning', async () => {
    const id = await line(1_130, 13, 131);
    const res = await patch(id, { tax: 131 });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(warningsOf(res.body)).not.toContain(RULE);
    expect(await taxOf(id)).toBe(131);
  });
});
