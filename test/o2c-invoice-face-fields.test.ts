// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';
import { zhCN } from '../src/o2c/translations/zh-CN';
import { InvoiceRequest } from '../src/o2c/objects/invoice_request.object';
import { InvoiceRequestLine } from '../src/o2c/objects/invoice_request_line.object';
import { listColumns } from './helpers/list-columns';

/**
 * Invoice requests and invoices name their fields as the invoice face does
 * (hotcrm#3145, part of #3050), on the booted app:
 *
 * - **Amount before tax.** 价税合计 113 at 13 % reads 金额（不含税）100, 税额
 *   13; the request's three totals each equal the sum of its lines, and the
 *   request carries no rate. The before-tax figures are formulas, computed on
 *   read and stored nowhere, so a request, a line or an invoice saved before
 *   the release shows them too.
 * - **The names and groups** of the card's three tables, in the zh-CN pack.
 * - **Recipient Mobile** is carried from the billing info to the request.
 * - **Owner** is on no page of the invoicing objects.
 * - **Import**: a file with the old `Amount` column still imports, and one
 *   with the new `Total (Tax Incl.)` column imports the same.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let rep: Person;
let finance: Person;
let admin: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@o2c-invoice-face.test', { name: 'Face Rep', permissionSets: ['sales_rep'] });
  finance = await signUpPerson(verify, 'fin@o2c-invoice-face.test', {
    name: 'Face Finance', positions: ['crm_ar_accountant'], permissionSets: ['ar_accountant'],
  });
  admin = await verify.signIn();
}, 180_000);

const send = async (token: string, method: 'GET' | 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(token, method, `/data/${path}`, doc);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const idOf = (body: Rec): string => String(body.record?.id ?? body.id);
/** A record as the API serves it: formulas are computed on this read. */
const served = async (object: string, id: string): Promise<Rec> => {
  const res = await send(rep.token, 'GET', `${object}/${id}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body.record ?? res.body) as Rec;
};
const servedAs = async (token: string, object: string, id: string): Promise<Rec> => {
  const res = await send(token, 'GET', `${object}/${id}`);
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return (res.body.record ?? res.body) as Rec;
};

const fixture = async (billing: Rec = {}) => {
  const [account] = await verify.seed('crm_account', [{
    name: `Face Account ${++k}`, type: 'customer', industry: 'technology', owner_id: rep.id,
  }]);
  const [order] = await verify.seed('crm_sales_order', [{
    name: `Face Order ${k}`, crm_account: account!.id, status: 'confirmed', owner_id: rep.id, subtotal: 1_000_000,
  }]);
  const [info] = await verify.seed('crm_billing_info', [{
    crm_account: account!.id, invoice_title: `Buyer ${k} Ltd.`, tax_id: `91310000MA${k}F`,
    default_invoice_type: 'vat_ordinary', default_invoice_medium: 'e_invoice', is_default: true, ...billing,
  }]);
  return { account: account!, order: order!, billing: info! };
};
const newRequest = async (orderId: string): Promise<string> => {
  const res = await send(rep.token, 'POST', 'crm_invoice_request', { crm_sales_order: orderId });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return idOf(res.body);
};
const addLine = async (request: string, doc: Rec): Promise<string> => {
  const res = await send(rep.token, 'POST', 'crm_invoice_request_line', {
    crm_invoice_request: request, item_name: `Item ${++k}`, quantity: 1, unit_price: 113, tax_rate: 13, ...doc,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return idOf(res.body);
};

describe('the amount before tax (hotcrm#3145)', () => {
  it('113 at 13 %: amount before tax 100, tax 13, total incl. tax 113, on the line and on the request', async () => {
    const f = await fixture();
    const id = await newRequest(f.order.id);
    const line = await served('crm_invoice_request_line', await addLine(id, { unit: '套' }));
    expect([line.amount_excl_tax, line.tax, line.amount, line.unit]).toEqual([100, 13, 113, '套']);
    const header = await served('crm_invoice_request', id);
    expect([header.total_amount_excl_tax, header.total_tax, header.total_amount]).toEqual([100, 13, 113]);
  });

  it('several rates: each of the three header totals is the sum of the lines; the header carries no rate', async () => {
    const f = await fixture();
    const id = await newRequest(f.order.id);
    const ids = [
      await addLine(id, { quantity: 10, unit_price: 113, tax_rate: 13 }),
      await addLine(id, { quantity: 3, unit_price: 33.33, tax_rate: 6 }),
      await addLine(id, { quantity: 1, unit_price: 100, tax_rate: 13 }),
    ];
    const lines = await Promise.all(ids.map((l) => served('crm_invoice_request_line', l)));
    const sum = (key: string): number => Math.round(lines.reduce((s, l) => s + Number(l[key]), 0) * 100) / 100;
    const header = await served('crm_invoice_request', id);
    expect(header.total_amount).toBeCloseTo(sum('amount'), 2);
    expect(header.total_tax).toBeCloseTo(sum('tax'), 2);
    expect(header.total_amount_excl_tax).toBeCloseTo(sum('amount_excl_tax'), 2);
    // 1329.99 − 147.16
    expect(header.total_amount_excl_tax).toBeCloseTo(1182.83, 2);
    expect(Object.keys(InvoiceRequest.fields).filter((f) => /rate/.test(f))).toEqual([]);
  });

  it('stored nowhere: a request and its line written before the release show it on their next read', async () => {
    const f = await fixture();
    const id = await newRequest(f.order.id);
    let lineId = '';
    // No write carries it: the save stores the line and the request's sums,
    // and the before-tax figures are computed on every read.
    const writes = await verify.observeWrites(async () => { lineId = await addLine(id, {}); });
    const written = writes.flatMap((w) => (Array.isArray(w.data) ? w.data : w.data ? [w.data] : []).map((d) => [w.object, d] as const));
    expect(written.some(([o]) => o === 'crm_invoice_request_line')).toBe(true);
    expect(written.filter(([, d]) => 'amount_excl_tax' in d || 'total_amount_excl_tax' in d)).toEqual([]);
    expect((await served('crm_invoice_request_line', lineId)).amount_excl_tax).toBe(100);
    expect((await served('crm_invoice_request', id)).total_amount_excl_tax).toBe(100);
  });

  it('an invoice with lines shows its amount before tax, per line and in total; one with no lines leaves it empty', async () => {
    const f = await fixture();
    const created = await send(finance.token, 'POST', 'crm_invoice', {
      invoice_number: `FACE-${++k}`, crm_account: f.account.id, issue_date: '2026-12-01', amount: 169.5,
      invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', status: 'issued',
    });
    expect(created.status, JSON.stringify(created.body)).toBe(201);
    const invoiceId = idOf(created.body);
    const l1 = await send(finance.token, 'POST', 'crm_invoice_line', { crm_invoice: invoiceId, tax_rate: 13, amount: 113 });
    const l2 = await send(finance.token, 'POST', 'crm_invoice_line', { crm_invoice: invoiceId, tax_rate: 6, amount: 56.5 });
    for (const r of [l1, l2]) expect(r.status, JSON.stringify(r.body)).toBe(201);
    expect((await servedAs(finance.token, 'crm_invoice_line', idOf(l1.body))).amount_excl_tax).toBe(100);
    expect((await servedAs(finance.token, 'crm_invoice_line', idOf(l2.body))).amount_excl_tax).toBe(53.3);
    const invoice = await servedAs(finance.token, 'crm_invoice', invoiceId);
    expect([invoice.amount, invoice.tax_amount, invoice.amount_excl_tax]).toEqual([169.5, 16.2, 153.3]);

    const bare = await send(finance.token, 'POST', 'crm_invoice', {
      invoice_number: `FACE-${++k}`, crm_account: f.account.id, issue_date: '2026-12-01', amount: 500,
      invoice_type: 'vat_ordinary', invoice_medium: 'e_invoice', status: 'issued',
    });
    expect(bare.status, JSON.stringify(bare.body)).toBe(201);
    expect((await servedAs(finance.token, 'crm_invoice', idOf(bare.body))).amount_excl_tax ?? null).toBeNull();
  });
});

describe('recipient mobile (hotcrm#3145)', () => {
  it('is copied from the billing info onto the request', async () => {
    const f = await fixture({ recipient_name: 'Ms Li', recipient_mobile: '13800000000' });
    const id = await newRequest(f.order.id);
    const [stored] = await verify.rows('crm_invoice_request', { id });
    expect([stored!.recipient_name, stored!.recipient_mobile]).toEqual(['Ms Li', '13800000000']);
  });
});

describe('Owner on no page (hotcrm#3145)', () => {
  it.each([
    'crm_invoice_request', 'crm_invoice_request_line', 'crm_invoice', 'crm_invoice_line', 'crm_invoice_reversal', 'crm_billing_info',
  ])('%s keeps its owner and shows it nowhere', async (object) => {
    const res = await verify.apiAs(admin, 'GET', `/meta/object/${object}`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as Rec;
    const owner = ((body.item ?? body.data ?? body).fields ?? {}).owner_id as Rec;
    expect(owner, `${object}.owner_id`).toBeTruthy();
    expect(owner.hidden).toBe(true);
  });

  it('a new request is still owned by whoever created it', async () => {
    const f = await fixture();
    const id = await newRequest(f.order.id);
    const [stored] = await verify.rows('crm_invoice_request', { id });
    expect(stored!.owner_id).toBe(rep.id);
  });
});

describe('import: the old Amount column and the new Total (Tax Incl.) column (hotcrm#3145)', () => {
  const importCsv = async (lines: string[]): Promise<Rec[]> => {
    const res = await verify.apiAs(finance.token, 'POST', '/data/crm_invoice/import', {
      mappingName: 'crm_invoice_import', format: 'csv', csv: `${lines.join('\n')}\n`,
    });
    expect(res.status).toBe(200);
    return ((await res.json()) as Rec).results ?? [];
  };

  it('a file of either header imports the total; a later file without the column leaves it', async () => {
    const f = await fixture();
    const n = ++k;
    const tail = 'Issue Date,Invoice Type,Invoice Medium,Status';
    const old = await importCsv([
      `ERP Reference,Invoice Number,Account,Amount,${tail}`,
      `ERP-FACE-${n}-A,INV-FACE-${n}-A,${f.account.name},113,2026-12-01,VAT Ordinary Invoice,Fully Digital E-invoice,Issued`,
    ]);
    const fresh = await importCsv([
      `ERP Reference,Invoice Number,Account,Total (Tax Incl.),${tail}`,
      `ERP-FACE-${n}-B,INV-FACE-${n}-B,${f.account.name},226,2026-12-01,VAT Ordinary Invoice,Fully Digital E-invoice,Issued`,
    ]);
    expect([...old, ...fresh].map((r) => r.ok), JSON.stringify([old, fresh])).toEqual([true, true]);
    const [a] = await verify.rows('crm_invoice', { erp_ref: `ERP-FACE-${n}-A` });
    const [b] = await verify.rows('crm_invoice', { erp_ref: `ERP-FACE-${n}-B` });
    expect([a!.amount, b!.amount]).toEqual([113, 226]);

    // An update that names neither column keeps the total.
    const update = await importCsv([
      'ERP Reference,Invoice Number,Account,Due Date',
      `ERP-FACE-${n}-A,INV-FACE-${n}-A,${f.account.name},2026-12-31`,
    ]);
    expect(update.map((r) => r.ok), JSON.stringify(update)).toEqual([true]);
    const [after] = await verify.rows('crm_invoice', { erp_ref: `ERP-FACE-${n}-A` });
    expect(after!.amount).toBe(113);
  });
});

describe('the names and groups of the invoice face, in zh-CN (hotcrm#3145)', () => {
  const label = (object: string, field: string): string => (zhCN.objects as Rec)[object].fields[field].label;
  it('renames', () => {
    const rows: Array<[string, string, string]> = [
      ['crm_invoice_request', 'total_amount', '价税合计'],
      ['crm_invoice', 'amount', '价税合计'],
      ['crm_invoice_request', 'total_tax', '税额合计'],
      ['crm_invoice', 'tax_amount', '税额合计'],
      ['crm_invoice_request', 'notes', '申请备注'],
      ['crm_invoice_request', 'registered_amount', '已登记发票金额'],
      ['crm_invoice_request', 'approver', '当前审批人'],
      ['crm_invoice_request', 'invoice_title', '购买方名称'],
      ['crm_billing_info', 'invoice_title', '购买方名称'],
      ['crm_invoice_request', 'tax_id', '购买方纳税人识别号'],
      ['crm_billing_info', 'tax_id', '购买方纳税人识别号'],
      ['crm_invoice_request', 'billing_address', '购买方地址'],
      ['crm_invoice_request', 'billing_phone', '购买方电话'],
      ['crm_invoice_request', 'bank_name', '购买方开户银行'],
      ['crm_invoice_request', 'bank_account', '购买方银行账号'],
      ['crm_billing_info', 'billing_address', '购买方地址'],
      ['crm_billing_info', 'billing_phone', '购买方电话'],
      ['crm_billing_info', 'bank_name', '购买方开户银行'],
      ['crm_billing_info', 'bank_account', '购买方银行账号'],
      ['crm_invoice_request', 'receiving_email', '收票邮箱'],
      ['crm_billing_info', 'receiving_email', '收票邮箱'],
      ['crm_billing_info', 'recipient_name', '收票人'],
      ['crm_invoice_request_line', 'item_name', '项目名称'],
      ['crm_invoice_request_line', 'specification', '规格型号'],
      ['crm_invoice_request_line', 'unit_price', '单价（含税）'],
      ['crm_invoice_request_line', 'tax_rate', '税率/征收率'],
      ['crm_invoice_line', 'tax_rate', '税率/征收率'],
      ['crm_invoice_request_line', 'amount', '价税合计'],
      ['crm_invoice_line', 'amount', '价税合计'],
      ['crm_invoice', 'invoice_kind', '发票名称'],
      ['crm_invoice_reversal', 'amount', '价税合计'],
    ];
    expect(rows.filter(([o, f, want]) => label(o, f) !== want).map(([o, f]) => `${o}.${f} = ${label(o, f)}`)).toEqual([]);
  });

  it('new fields', () => {
    const rows: Array<[string, string, string]> = [
      ['crm_invoice_request', 'total_amount_excl_tax', '金额合计（不含税）'],
      ['crm_invoice', 'amount_excl_tax', '金额合计（不含税）'],
      ['crm_invoice_request_line', 'amount_excl_tax', '金额（不含税）'],
      ['crm_invoice_line', 'amount_excl_tax', '金额（不含税）'],
      ['crm_invoice_request_line', 'unit', '单位'],
      ['crm_invoice_request', 'invoice_remarks', '发票备注'],
      ['crm_invoice_request', 'recipient_mobile', '收票手机'],
      ['crm_billing_info', 'recipient_mobile', '收票手机'],
    ];
    expect(rows.filter(([o, f, want]) => label(o, f) !== want).map(([o, f]) => `${o}.${f} = ${label(o, f)}`)).toEqual([]);
  });

  it('the request\'s groups, in order, and the fields in each', () => {
    const sections = (zhCN.objects as Rec).crm_invoice_request._sections as Rec;
    const groups = InvoiceRequest.fieldGroups!.map((g) => sections[g.key!]?.label);
    expect(groups).toEqual(['通用', '购买方信息', '发票信息', '明细行', '收票信息', '审批']);
    const visible = (group: string): string[] => Object.entries(InvoiceRequest.fields)
      .filter(([, f]) => (f as Rec).group === group && !(f as Rec).hidden)
      .map(([name]) => label('crm_invoice_request', name));
    expect(visible('request')).toEqual(['申请编号', '客户', '订单', '合同', '卖方公司', '申请备注']);
    expect(visible('buyer')).toEqual([
      '开票信息', '购买方名称', '购买方纳税人识别号', '购买方地址', '购买方电话', '购买方开户银行', '购买方银行账号',
      '开票资料提醒', '与上次开票不同的项', '缺少的资料',
    ]);
    expect(visible('invoice')).toEqual(['发票类型', '发票介质', '价税合计', '金额合计（不含税）', '税额合计', '已登记发票金额', '未登记金额', '发票备注']);
    expect(visible('recipient')).toEqual(['收票人', '收票手机', '收票邮箱', '邮寄地址']);
    expect(visible('review')).toEqual([
      '状态', '申请人', '当前审批人', '可申请额', '额度检查', '订单检查', '提交时间', '取消原因', '开票完成时间',
    ]);
    // The lines group is the line table, in the face's column order.
    const line = (zhCN.objects as Rec).crm_invoice_request_line.fields as Rec;
    const columns = (listColumns('crm_invoice_request', 'crm_invoice_request_line') as string[]).map((f) => line[f].label);
    expect(columns).toEqual(['行号', '项目名称', '规格型号', '单位', '数量', '单价（含税）', '金额（不含税）', '税率/征收率', '税额', '价税合计']);
  });
});
