// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { VerifyStack } from '@objectstack/verify';
import { INVOICE_KIND } from './invoice-kind';
import { salesDocuments, type Rec } from './sales-documents';
import type { Person } from './verify-stack';

/**
 * Plan steps, invoice requests, invoices and payments for the suites of
 * hotcrm#3069 part C (`test/3069-billing-*.test.ts`), beside the sales
 * documents they are made from.
 */
export const BILLING = ['crm_invoice', 'crm_payment', 'crm_invoice_request', 'crm_billing_milestone'] as const;
export type BillingObject = (typeof BILLING)[number];
export type BillingSet = Record<BillingObject, string>;

let number = 0;
/** What a form sends to create each, without its source. */
export const billed = (object: BillingObject): Rec => ({
  crm_invoice: { ...INVOICE_KIND, invoice_number: `B3069-${++number}`, issue_date: '2026-12-01', amount: 10 },
  crm_payment: { payment_date: '2026-12-02', amount: 10, method: 'bank_transfer' },
  crm_invoice_request: {},
  crm_billing_milestone: { name: 'Step', planned_amount: 10, planned_date: '2027-01-31' },
})[object];

/** A harmless change of each. */
export const CHANGE: Record<BillingObject, Rec> = {
  crm_invoice: { due_date: '2027-03-01' }, crm_payment: { payment_date: '2026-12-04' },
  crm_invoice_request: { notes: 'Edited' }, crm_billing_milestone: { description: 'Edited' },
};

export function billingDocuments(stack: () => VerifyStack) {
  const sales = salesDocuments(stack);
  /** One of each, written by the system, on `source`. */
  const billing = async (source: Rec): Promise<BillingSet> => {
    const made = {} as BillingSet;
    for (const object of BILLING) made[object] = await sales.one(object, { ...billed(object), ...source });
    return made;
  };
  /** An order of `owner` under the customer, and one of each on it. */
  const billedOrder = async (customer: string, owner?: Person, extra: Rec = {}): Promise<{ order: string; set: BillingSet }> => {
    const order = await sales.document('crm_sales_order', customer, owner, { subtotal: 1_000, ...extra });
    await sales.force('crm_sales_order', order, { status: 'confirmed' });
    return { order, set: await billing({ crm_account: customer, crm_sales_order: order }) };
  };
  /** (R)ead, (E)dit, (D)elete on each of the four, in the order of `BILLING`. */
  const billingReach = async (who: Person, set: BillingSet, verbs = 'RED'): Promise<string[]> => {
    const got = [];
    for (const object of BILLING) got.push(await sales.letters(who, object, set[object], verbs, CHANGE[object]));
    return got;
  };
  /** The id a create answered with. */
  const idOf = (answer: { body: Rec }): string => String(answer.body.id ?? answer.body.record?.id);
  return { ...sales, billing, billedOrder, billingReach, idOf };
}
