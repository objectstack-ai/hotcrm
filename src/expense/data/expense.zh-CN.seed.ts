// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The Simplified Chinese twin of the sample expense standards (hotcrm#3037).
 * How a twin is built: `src/sales/data/_locale.ts`.
 */
import { expenseStandards } from './expense.seed';
import { zhCNTwin } from '../../sales/data/_locale';

const EXPENSE_STANDARDS_ZH: Record<string, Record<string, unknown>> = {
  'Sample: hotel, tier-1 cities': {
    name: '示例：一线城市住宿',
    applies_to: '全体员工，一线城市',
    details: '本条是示例，不是公司制度，请改成贵公司自己的规定。限额为含税房费，酒店账单里的早餐按餐饮计算。正式的规定应写明哪些城市属于一线城市。',
  },
  'Sample: hotel, other cities': {
    name: '示例：其他城市住宿',
    applies_to: '全体员工，一线城市以外的城市',
    details: '本条是示例，不是公司制度，请改成贵公司自己的规定。限额为含税房费。',
  },
  'Sample: meals while traveling': {
    name: '示例：出差餐费',
    applies_to: '全体员工，出差期间按天计算',
    details: '本条是示例，不是公司制度，请改成贵公司自己的规定。限额为一个人一天早、中、晚三餐的总额。宴请客户另有标准。',
  },
  'Sample: second-class rail': {
    name: '示例：火车二等座',
    applies_to: '全体员工，乘坐火车出行',
    details: '本条是示例，不是公司制度，请改成贵公司自己的规定。乘坐火车一律选二等座；需要一等座的，购票前先征得经理同意。',
  },
  'Sample: client entertainment, per person': {
    name: '示例：客户招待（人均）',
    applies_to: '宴请客户',
    details: '本条是示例，不是公司制度，请改成贵公司自己的规定。限额按人均计算，客户和陪同的同事都算在内：四个人用餐，一张票据最多为限额的四倍。费用里要写明招待的客户和参加的人。',
  },
  'Sample: local transport': {
    name: '示例：市内交通',
    applies_to: '全体员工，出差期间的出租车和公共交通',
    details: '本条是已停用标准的示例，不是公司制度。它没有启用，检查费用时不会用到；保留这一行，方便财务日后重新启用。',
  },
};

export const expenseStandardsZhCN = zhCNTwin(expenseStandards, {
  words: EXPENSE_STANDARDS_ZH,
  text: ['name', 'applies_to', 'details'],
});
