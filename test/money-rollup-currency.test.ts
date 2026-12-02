// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import stack from './helpers/composed-stack';

type AnyRec = Record<string, any>;

/**
 * Which figures read as money and which as a percentage (hotcrm#2569).
 *
 * A total of amounts is money in the tenant currency, the same currency as the
 * amounts it adds up: it declares `currencyConfig: { currencyMode: 'dynamic' }`,
 * which names no code (`docs/developers/number-formats.md`). Before it did, a
 * timesheet's Total Cost read `2,400.00` beside its entry's `¥2,400.00`.
 *
 * Budget Used % and Gross Margin % are shares, so they are `percent` formulas
 * whose expression gives the fraction: 0.145 reads `14.5%`.
 *
 * Not here, both measured on 19.0.0-next.3 and left to the platform
 * (number-formats.md): a total of totals (Approved Budget, Labor Cost,
 * Billable Labor, an expense request's Reported Amount) cannot declare the
 * currency, and a dataset measure over a total gets none.
 */

const fieldsOf = (object: string): AnyRec => {
  const merged: AnyRec = {};
  for (const o of (stack as AnyRec).objects ?? []) if (o.name === object) Object.assign(merged, o.fields);
  for (const e of (stack as AnyRec).objectExtensions ?? []) if (e.extend === object) Object.assign(merged, e.fields);
  return merged;
};

const field = (path: string): AnyRec => {
  const [object, name] = path.split('.');
  const def = fieldsOf(object!)[name!];
  expect(def, `${path} is declared`).toBeTruthy();
  return def;
};

/** Every total of amounts the app shows, by the record it sits on. */
const MONEY_TOTALS = [
  'crm_account.child_account_revenue',
  'crm_account.invoiced_amount',
  'crm_account.received_amount',
  'crm_account.unpaid_on_orders',
  'crm_account.unpaid_on_contracts',
  'crm_account.uninvoiced_on_orders',
  'crm_account.uninvoiced_on_contracts',
  'crm_contract.order_amount',
  'crm_contract.linked_order_amount',
  'crm_contract.planned_amount',
  'crm_contract.invoiced_amount',
  'crm_contract.received_amount',
  'crm_sales_order.planned_amount',
  'crm_sales_order.invoiced_amount',
  'crm_sales_order.received_amount',
  'crm_billing_milestone.received_amount',
  'crm_invoice.paid_amount',
  'crm_expense_report.total_amount',
  'crm_expense_report.reimbursable_amount',
  'crm_project.actual_expense_cost',
  'crm_project.billable_expense_amount',
  'crm_project_budget.total_cost',
  'crm_project_budget.labor_cost',
  'crm_timesheet.total_cost',
  'crm_timesheet.total_bill_amount',
];

/** Totals of hours, and a count of orders: numbers, never money. */
const NOT_MONEY_TOTALS = [
  'crm_project_budget.labor_hours',
  'crm_project_task.actual_hours',
  'crm_timesheet.total_hours',
  'crm_timesheet.billable_hours',
  'crm_contract.order_count',
];

describe('a total of amounts reads as money in the tenant currency (hotcrm#2569)', () => {
  it.each(MONEY_TOTALS)('%s', (path) => {
    const def = field(path);
    expect(def.type).toBe('summary');
    expect(def.currencyConfig, 'the tenant currency, never a code').toEqual({ currencyMode: 'dynamic' });
  });

  it.each(NOT_MONEY_TOTALS)('%s stays a number', (path) => {
    const def = field(path);
    expect(def.type).toBe('summary');
    expect(def.currencyConfig).toBeUndefined();
  });
});

describe('a project\'s two shares read as percentages (hotcrm#2569)', () => {
  it('Budget Used % is Actual Cost over the Approved Budget, as a fraction', () => {
    const def = field('crm_project.budget_consumed_percent');
    expect(def.returnType).toBe('percent');
    expect(String(def.expression?.source)).not.toMatch(/\*\s*100/);
  });

  it('Gross Margin % is a rate, shown without a progress bar', () => {
    const def = field('crm_project.gross_margin_percent');
    expect(def.returnType).toBe('percent');
    expect(def.percentDisplay).toBe('plain');
    expect(String(def.expression?.source)).not.toMatch(/\*\s*100/);
  });
});
