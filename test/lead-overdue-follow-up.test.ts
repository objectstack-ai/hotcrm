// Copyright (c) 2027 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import stack, { type AnyRec } from './helpers/composed-stack';
import { daysFromNow, hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * "Overdue Follow-up" (#3280): the open leads whose Next Follow-up Date has
 * passed, the longest overdue first. The shipped filter and sort run through
 * the record API as two sales reps, so `{today}` is resolved where the list
 * resolves it and each reader's own access decides the rows.
 */

const views: AnyRec[] = (stack as AnyRec).views ?? [];
const view: AnyRec = views.find((v) => v.list?.data?.object === 'crm_lead')?.listViews?.overdue_follow_up;

/** An operator this file does not know throws: a dropped rule would widen the result. */
const OPERATORS: Record<string, string> = { equals: '$eq', in: '$in', less_than: '$lt' };
const whereOf = (filter: AnyRec[]): AnyRec => Object.fromEntries(filter.map((rule) => {
  const key = OPERATORS[rule.operator];
  if (!key) throw new Error(`view filter operator "${rule.operator}" is not implemented here`);
  return [rule.field, { [key]: rule.value }];
}));

describe('Overdue Follow-up as the card says', () => {
  it('shows name, company, phone, mobile, rating, follow-up date and owner, oldest date first', () => {
    expect(view, 'crm_lead.overdue_follow_up is registered').toBeDefined();
    expect(view.label).toBe('Overdue Follow-up');
    expect(view.columns).toEqual(['full_name', 'company', 'phone', 'mobile', 'rating', 'next_followup_date', 'owner_id']);
    expect(view.sort).toEqual([{ field: 'next_followup_date', order: 'asc' }]);
  });
});

describe('Overdue Follow-up through the record API', () => {
  let verify: VerifyStack;
  let rep: Person;
  let colleague: Person;

  /** A lead placed on its date as the system: new-lead routing stamps its own date at creation. */
  const lead = async (name: string, owner: Person, doc: AnyRec): Promise<void> => {
    const [made] = await verify.seed('crm_lead', [{ last_name: name, company: 'Overdue Co', mobile: '13900001111', status: 'new', owner_id: owner.id }]);
    await systemUpdate(verify, 'crm_lead', { id: made!.id, ...doc });
  };

  const listed = async (who: Person): Promise<string[]> => {
    const res = await verify.apiAs(who.token, 'POST', '/data/crm_lead/query', { where: whereOf(view.filter), orderBy: view.sort });
    expect(res.status, await res.clone().text()).toBe(200);
    const body: AnyRec = await res.json();
    return (body.records ?? body.data ?? body).filter((r: AnyRec) => r.company === 'Overdue Co').map((r: AnyRec) => r.last_name);
  };

  beforeAll(async () => {
    verify = await hotcrmStack();
    const person = (name: string) => signUpPerson(verify, `${name}@overdue-list.test`, { name, positions: ['crm_sales_rep'], permissionSets: ['sales_rep'] });
    rep = await person('rep');
    colleague = await person('colleague');
    const [account] = await verify.seed('crm_account', [{ name: 'Overdue Customer', owner_id: rep.id }]);
    const [contact] = await verify.seed('crm_contact', [{ last_name: 'Overdue Contact', crm_account: account!.id, owner_id: rep.id }]);
    const due = (days: number, doc: AnyRec = {}) => ({ next_followup_date: daysFromNow(days), ...doc });
    // Out of order, so the order below is the sort's doing.
    await lead('Yesterday', rep, due(-1));
    await lead('Thirty days', rep, due(-30));
    await lead('Contacted', rep, due(-2, { status: 'contacted' }));
    await lead('Qualified', rep, due(-3, { status: 'qualified', need_type: 'consulting', estimated_amount: 1_000 }));
    await lead('Today', rep, due(0));
    await lead('Tomorrow', rep, due(1));
    await lead('No date', rep, { next_followup_date: null });
    await lead('Unqualified', rep, due(-1, { status: 'unqualified', disqualification_reason: 'no_budget' }));
    await lead('Converted', rep, due(-1, { status: 'converted', is_converted: true, converted_account: account!.id, converted_contact: contact!.id }));
    await lead('Of a colleague', colleague, due(-1));
  }, 240_000);

  it('lists an open lead from the day after its date, the longest overdue first', async () => {
    expect(await listed(rep)).toEqual(['Thirty days', 'Qualified', 'Contacted', 'Yesterday']);
  });

  it('shows each reader the leads they can open', async () => {
    expect(await listed(colleague)).toEqual(['Of a colleague']);
  });
});
