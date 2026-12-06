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

type Rec = Record<string, any>;

/**
 * The contract form `framework` is shown as "Multi-Order Contract"
 * (hotcrm#2916; English per the ruling on the card): a contract that carries
 * several orders is not only a framework agreement, and the old name sent
 * users elsewhere. Display text only — the stored value stays `framework`,
 * so no contract, import or API caller changes.
 *
 * The option's description ("one contract can carry several orders; the
 * contract value is the cap") rides in the field's help, which the form
 * shows under the picker in every locale (see the comment on the option).
 */

const NAME = {
  en: 'Multi-Order Contract',
  'zh-CN': '多订单合同',
  'ja-JP': '複数受注契約',
  'es-ES': 'Contrato Multipedido',
} as const;

const packs = { en, 'zh-CN': zhCN, 'ja-JP': jaJP, 'es-ES': esES } as const;
const form = (pack: Rec) => pack.crm_contract.fields.contract_form;

describe('the contract form `framework` is named Multi-Order Contract', () => {
  it('keeps the stored value `framework`, still the default for a new contract', () => {
    const options = (Contract.fields as Rec).contract_form.options as Rec[];
    expect(options.map((o) => o.value)).toEqual(['order', 'framework', 'other']);
    expect(options.find((o) => o.value === 'framework')).toMatchObject({
      label: 'Multi-Order Contract', default: true,
    });
  });

  it.each(Object.keys(NAME) as (keyof typeof NAME)[])('%s pack labels the option and explains it in the help', (loc) => {
    const f = form(packs[loc]);
    expect(f.options.framework).toBe(NAME[loc]);
    expect(f.help).toContain(NAME[loc]);
  });

  it('the zh-CN help carries the description the card asks for', () => {
    expect(form(zhCN).help).toContain('一份合同下可挂多张订单，合同金额为上限');
  });

  it('the refusal that names the choosable forms uses the new name', () => {
    const msg = (h: Rec) => h.contract_form_and_change.refusals.FORBIDDEN.message as string;
    expect(msg(zhHooks)).toContain('多订单合同');
    expect(msg(esHooks)).toContain('Contrato Multipedido');
    expect(msg(jaHooks)).toContain('複数受注契約');
  });

  it.each([
    'src/docs/crm_sales_contracts.zh.md',
    'src/docs/crm_sales_orders.zh.md',
    'src/o2c/docs/crm_o2c_collection_plan.zh.md',
  ])('the in-app manual %s no longer says 框架合同', (file) => {
    const text = readFileSync(join(REPO_ROOT, file), 'utf8');
    expect(text).not.toContain('框架合同');
  });

  it('the zh-CN pack no longer says 框架合同 anywhere', () => {
    expect(JSON.stringify({ zhCN, zhHooks })).not.toContain('框架合同');
  });
});
