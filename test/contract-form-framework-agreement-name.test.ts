// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';
import { Contract } from '../src/sales/objects/contract.object';
import { commerce as en } from '../src/sales/translations/en/objects.commerce';
import { commerce as zhCN } from '../src/sales/translations/zh-CN/objects.commerce';
import { commerce as esES } from '../src/sales/translations/es-ES/objects.commerce';
import { commerce as jaJP } from '../src/sales/translations/ja-JP/objects.commerce';
import { hooks as zhHooks } from '../src/sales/translations/zh-CN/hooks';
import { hooks as esHooks } from '../src/sales/translations/es-ES/hooks';
import { hooks as jaHooks } from '../src/sales/translations/ja-JP/hooks';
import { appSurface as enApp } from '../src/sales/translations/en/app';
import { appSurface as zhApp } from '../src/sales/translations/zh-CN/app';
import { appSurface as esApp } from '../src/sales/translations/es-ES/app';
import { appSurface as jaApp } from '../src/sales/translations/ja-JP/app';
import { en as o2cEn } from '../src/o2c/translations/en';
import { zhCN as o2cZh } from '../src/o2c/translations/zh-CN';
import { esES as o2cEs } from '../src/o2c/translations/es-ES';
import { jaJP as o2cJa } from '../src/o2c/translations/ja-JP';

type Rec = Record<string, any>;

/**
 * The contract form `framework` is shown as "Framework Agreement" /
 * 「框架协议」 (hotcrm#3085, superseding hotcrm#2916's "Multi-Order Contract").
 * Display text only — the stored value stays `framework`, so no contract,
 * order, import or API caller changes.
 *
 * The option's description (several orders under one agreement; long-term
 * cooperation, delivery in batches, ordering in phases; the value is the
 * ceiling) rides in the field's help, which the form shows under the picker
 * in every locale (see the comment on the option).
 */

const NAME = {
  en: 'Framework Agreement',
  'zh-CN': '框架协议',
  'ja-JP': '枠契約',
  'es-ES': 'Acuerdo Marco',
} as const;

/** Every name the option carried before, in every locale. */
const OLD = [
  'Multi-Order Contract', 'multi-order contract', 'Framework Contract',
  '多订单合同', '框架合同', '複数受注契約', 'Contrato Multipedido', 'contrato multipedido',
];

const packs = { en, 'zh-CN': zhCN, 'ja-JP': jaJP, 'es-ES': esES } as const;
const form = (pack: Rec) => pack.crm_contract.fields.contract_form;

describe('the contract form `framework` is named Framework Agreement', () => {
  it('keeps the stored value `framework`, still the default for a new contract', () => {
    const options = (Contract.fields as Rec).contract_form.options as Rec[];
    expect(options.map((o) => o.value)).toEqual(['order', 'framework', 'other']);
    expect(options.find((o) => o.value === 'framework')).toMatchObject({
      label: 'Framework Agreement', default: true,
    });
  });

  it.each(Object.keys(NAME) as (keyof typeof NAME)[])('%s pack labels the option and explains it in the help', (loc) => {
    const f = form(packs[loc]);
    expect(f.options.framework).toBe(NAME[loc]);
    expect(f.help).toContain(NAME[loc]);
  });

  it('the zh-CN help says what the agreement suits and that its value is the ceiling', () => {
    expect(form(zhCN).help).toContain('一份协议下可挂多张订单，适合长期合作、分批交付、分期下单；合同金额为上限');
  });

  it('the refusal that names the choosable forms uses the new name', () => {
    const msg = (h: Rec) => h.contract_form_and_change.refusals.FORBIDDEN.message as string;
    expect(msg(zhHooks)).toContain('框架协议');
    expect(msg(esHooks)).toContain('Acuerdo Marco');
    expect(msg(jaHooks)).toContain('枠契約');
  });

  it('no locale pack of the sales or Order to Cash package still carries an old name', () => {
    const text = JSON.stringify({
      en, zhCN, esES, jaJP, zhHooks, esHooks, jaHooks, enApp, zhApp, esApp, jaApp, o2cEn, o2cZh, o2cEs, o2cJa,
    });
    for (const old of OLD) expect(text).not.toContain(old);
  });

  it.each([
    'src/docs/crm_sales_contracts.md',
    'src/docs/crm_sales_contracts.zh.md',
    'src/docs/crm_sales_orders.md',
    'src/docs/crm_sales_orders.zh.md',
    'src/o2c/docs/crm_o2c_collection_plan.md',
    'src/o2c/docs/crm_o2c_collection_plan.zh.md',
    'content/docs/(product)/sales/contracts.mdx',
    'content/docs/(product)/sales/contracts.zh-Hans.mdx',
    'content/docs/(product)/sales/contracts.zh-Hant.mdx',
  ])('the manual %s no longer uses an old name', (file) => {
    const text = readFileSync(join(REPO_ROOT, file), 'utf8');
    for (const old of [...OLD, '多訂單合約']) expect(text).not.toContain(old);
  });
});
