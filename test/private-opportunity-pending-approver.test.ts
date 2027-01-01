// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

/**
 * A private deal opens to the person its approval waits on, for as long as
 * the request is open (ObjectStack 19.1.0, platform commit 700d6a8: a
 * pending approver reads the record they decide, whatever row rules their
 * other sets carry).
 *
 * The private-deal row filter (`_private-opportunity.ts`) holds a deal back
 * from every org-wide reader but its owner. On 19.1.0 a sales manager the
 * deal's Large Deal Approval waits on reads it while the request is pending,
 * and loses it again once the request ends. A sales manager the request does
 * not wait on never reads it. `sharing-and-security.mdx` (*Private
 * opportunities*) states the same exception.
 */

type Rec = Record<string, any>;

const CASE_BUDGET = 60_000;

let verify: VerifyStack;
let rep: Person;
let manager: Person;
let director: Person;
let accountId: string;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  rep = await signUpPerson(verify, 'rep@private-opportunity-pending-approver.test', {
    name: 'Private Approval Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  manager = await signUpPerson(verify, 'manager@private-opportunity-pending-approver.test', {
    name: 'Private Approval Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  director = await signUpPerson(verify, 'director@private-opportunity-pending-approver.test', {
    name: 'Private Approval Director', positions: ['crm_sales_director'], permissionSets: ['sales_leadership', 'sales_manager'],
  });
  const [account] = await verify.seed('crm_account', [{ name: 'Private Approval Co', owner_id: rep.id, approval_status: 'approved' }]);
  accountId = String(account!.id);
}, 180_000);

const pending = async (id: string): Promise<Rec[]> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_opportunity', record_id: id })).filter((r) => r.status === 'pending');

const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};

/** The deal as `who` reads it through the data API: by name in a list, and by id. */
const reads = async (who: Person, id: string, name: string): Promise<{ list: number; byId: number }> => {
  const filter = encodeURIComponent(JSON.stringify({ name }));
  const list = await verify.apiAs(who.token, 'GET', `/data/crm_opportunity?filter=${filter}`);
  expect(list.status, 'list').toBe(200);
  const body = (await list.json()) as Rec;
  const rows = (body.records ?? body.data?.records ?? body.data ?? []) as Rec[];
  const one = await verify.apiAs(who.token, 'GET', `/data/crm_opportunity/${id}`);
  return { list: rows.filter((r) => r.name === name).length, byId: one.status };
};

const privateDeal = async (amount: number): Promise<{ id: string; name: string }> => {
  const name = `Private Approval Deal ${++k}`;
  const [d] = await verify.seed('crm_opportunity', [{
    name, stage: 'prospecting', amount, close_date: '2030-06-30', crm_account: accountId, owner_id: rep.id, is_private: true,
  }]);
  return { id: String(d!.id), name };
};

const submit = async (id: string): Promise<Rec> => {
  await verify.actions.run('crm_opportunity', 'submit_opportunity_approval', { as: rep.token, recordId: id, params: {} });
  return vi.waitFor(async () => {
    const open = await pending(id);
    expect(open, 'one pending request').toHaveLength(1);
    return open[0]!;
  }, { timeout: 15_000, interval: 100 });
};

const end = async (id: string, who: Person, verb: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const [open] = await pending(id);
  const res = await verify.apiAs(who.token, 'POST', `/approvals/requests/${open!.id}/${verb}`, { comment: `${verb} by test.` });
  expect(res.status, await res.clone().text()).toBe(200);
  await vi.waitFor(async () => expect((await pending(id)).map((r) => r.id)).not.toContain(open!.id), { timeout: 15_000, interval: 100 });
};

describe('a private deal and the approver it waits on', () => {
  it('the sales manager reads it only while the request waits on them; a recall takes it back', async () => {
    const { id, name } = await privateDeal(300_000);
    const NONE = { list: 0, byId: 404 };
    expect(await reads(manager, id, name), 'before submission').toEqual(NONE);

    const request = await submit(id);
    expect(slate(request)).toContain(manager.id);
    expect(slate(request), 'a 300,000 deal does not wait on the director').not.toContain(director.id);
    expect(await reads(manager, id, name), 'pending, on the slate').toEqual({ list: 1, byId: 200 });
    expect(await reads(director, id, name), 'pending, not on the slate').toEqual(NONE);

    await end(id, rep, 'recall');
    expect(await reads(manager, id, name), 'the request ended').toEqual(NONE);
    expect(await reads(rep, id, name), 'its owner still reads it').toEqual({ list: 1, byId: 200 });
  }, CASE_BUDGET);

  it('once the manager approves, the read passes to the director the next step waits on, and ends with the approval', async () => {
    const { id, name } = await privateDeal(600_000);
    const NONE = { list: 0, byId: 404 };
    await submit(id);
    expect(await reads(manager, id, name)).toEqual({ list: 1, byId: 200 });

    await end(id, manager, 'approve');
    const directorStep = await vi.waitFor(async () => {
      const open = await pending(id);
      expect(open).toHaveLength(1);
      return open[0]!;
    }, { timeout: 15_000, interval: 100 });
    expect(slate(directorStep)).toContain(director.id);
    expect(await reads(manager, id, name), 'their step is decided').toEqual(NONE);
    expect(await reads(director, id, name), 'the director decides now').toEqual({ list: 1, byId: 200 });

    await end(id, director, 'approve');
    expect(await pending(id), 'no step is left').toHaveLength(0);
    expect(await reads(director, id, name), 'approved: the request ended').toEqual(NONE);
  }, CASE_BUDGET);
});
