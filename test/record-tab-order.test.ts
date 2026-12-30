// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack } from './helpers/verify-stack';

/**
 * The record-page tab order of the five main objects (hotcrm#2742).
 *
 * Each object declares its tabs in `relatedLists`; the o2c, revenue and psa
 * modules place the lists they bring with their extensions' `place`, and the
 * registry merge splices those into the object's list. Pinned here is the list
 * the booted app serves to the record page, after that merge: the business
 * fact is "which tab comes after which". A list a module brings and does not
 * place (the account's cases and expense reports; the contact's cases and
 * campaign members; the opportunity's line items, a body
 * table) is not in the served list: the page draws it after the lists the
 * object names, by the platform's rule.
 *
 * The order is the automatic one these objects showed before they declared it
 * (read in the console on 19.0.0-next.3, hotcrm#2742's PR), written down.
 * Two moved with spec 19.1 (hotcrm#3035): the contact's quotes and the
 * account's projects are placed to keep their columns, so they now come
 * before the lists nobody places.
 */

const TAB_ORDER: Record<string, string[]> = {
  crm_account: [
    'crm_contact',
    'crm_contract',
    'crm_sales_order',
    'crm_quote', // revenue: after the orders
    'crm_billing_milestone', // o2c: before the child accounts
    'crm_invoice',
    'crm_payment',
    'crm_billing_info', // o2c: after the payments (hotcrm#3052)
    'crm_invoice_request', // o2c: after the billing info (hotcrm#3054)
    'crm_account',
    'crm_event',
    'crm_lead',
    'crm_opportunity',
    'crm_task',
    'sys_attachment',
    'crm_project', // psa: placed for its columns (hotcrm#3035)
    'sys_approval_request',
    'sys_activity',
  ],
  crm_contact: [
    'crm_contract',
    'crm_event',
    'crm_event_attendee',
    'crm_lead.converted_contact',
    'crm_lead.duplicate_of_contact',
    'crm_opportunity',
    'crm_sales_order',
    'crm_task',
    'sys_attachment',
    'crm_quote', // revenue: placed for its columns (hotcrm#3035)
    'sys_approval_request',
    'sys_activity',
  ],
  crm_opportunity: [
    'crm_contract',
    'crm_event',
    'crm_lead',
    'crm_sales_order',
    'crm_task',
    'crm_quote', // revenue: after the tasks
    'crm_project', // psa: before the attachments
    'sys_attachment',
    'sys_approval_request',
    'sys_activity',
  ],
  crm_quote: [
    'crm_sales_order',
    'sys_attachment',
    'sys_approval_request',
    'sys_activity',
  ],
  crm_sales_order: [
    'crm_sales_order_line',
    'crm_contract',
    'crm_billing_milestone', // o2c: after the contracts
    'crm_invoice',
    'crm_payment',
    'crm_invoice_request', // o2c: after the payments (hotcrm#3054)
    'crm_project', // psa: before the attachments
    'sys_attachment',
    'sys_approval_request',
    'sys_activity',
  ],
};

/** An entry's name: a bare name, or the object form's `list`. */
const entryName = (entry: unknown): unknown =>
  typeof entry === 'object' && entry !== null ? (entry as { list?: unknown }).list : entry;

let verify: VerifyStack;

beforeAll(async () => {
  verify = await hotcrmStack();
}, 180_000);

describe('record-page tab order of the five main objects (hotcrm#2742)', () => {
  it.each(Object.keys(TAB_ORDER))('%s serves its tabs in the declared order', (object) => {
    const served = verify.metadata.object(object)?.relatedLists;
    expect(Array.isArray(served), `${object} serves no relatedLists`).toBe(true);
    expect((served as unknown[]).map(entryName)).toEqual(TAB_ORDER[object]);
  });
});
