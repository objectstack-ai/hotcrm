// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { Lead } from '../src/sales/objects/lead.object';
import { Opportunity } from '../src/sales/objects/opportunity.object';
import { Case } from '../src/service/objects/case.object';
import { zhCN as zhSales } from '../src/sales/translations/zh-CN';
import { esES as esSales } from '../src/sales/translations/es-ES';
import { jaJP as jaSales } from '../src/sales/translations/ja-JP';
import { zhCN as zhService } from '../src/service/translations/zh-CN';
import { esES as esService } from '../src/service/translations/es-ES';
import { jaJP as jaService } from '../src/service/translations/ja-JP';

/**
 * A stage or status move off the usual path is SAVED on a deal, a lead and a
 * case: the rule is a warning. Its message used to read "Invalid opportunity
 * stage transition" (「无效的商机阶段流转」), shown beside the console's own
 * "Saved — with warnings", so a saved move was called invalid (#3042). The
 * message says the move was saved and never calls it invalid, in all four
 * languages. The English text is the rule's own: the en pack carries none.
 *
 * Raise a rule to `error` and its message must change with it: the severity
 * is part of the pin.
 */

type AnyRec = Record<string, any>;

const RULES = [
  ['crm_opportunity', 'opportunity_stage_progression', Opportunity, [zhSales, esSales, jaSales]],
  ['crm_lead', 'lead_status_progression', Lead, [zhSales, esSales, jaSales]],
  ['crm_case', 'case_status_progression', Case, [zhService, esService, jaService]],
] as const;

const WORDS = {
  en: { saved: /\bsaved\b/, refused: /invalid|illegal|not allowed|refused/i },
  'zh-CN': { saved: /已保存/, refused: /无效|非法|不允许|拒绝/ },
  'es-ES': { saved: /se guardó/, refused: /válid|ilegal|no permitid|rechazad/i },
  'ja-JP': { saved: /保存されました/, refused: /無効|不正|許可されて|拒否/ },
} as const;

describe('a saved off-path move is not called invalid (#3042)', () => {
  describe.each(RULES)('%s · %s', (object, name, source, packs) => {
    const rule = ((source as AnyRec).validations as AnyRec[]).find((v) => v.name === name)!;
    const packMessage = (pack: unknown): string =>
      String((pack as AnyRec).objects[object]._validations[name].message);

    it('is a warning, so the move is saved', () => {
      expect({ type: rule.type, severity: rule.severity }).toEqual({ type: 'state_machine', severity: 'warning' });
    });

    it.each([
      ['en', String(rule.message)],
      ['zh-CN', packMessage(packs[0])],
      ['es-ES', packMessage(packs[1])],
      ['ja-JP', packMessage(packs[2])],
    ] as const)('%s: says the move was saved, and does not call it invalid', (locale, message) => {
      expect(message).toMatch(WORDS[locale].saved);
      expect(message).not.toMatch(WORDS[locale].refused);
    });
  });
});
