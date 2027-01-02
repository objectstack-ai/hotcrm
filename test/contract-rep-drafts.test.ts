// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { ChangeContractAction, ChangeOrderContractAction } from '../src/sales/actions/contract.actions';
import { SalesOrderDraftContractFlow } from '../src/sales/flows/sales-order-draft-contract.flow';
import { zhCN } from '../src/sales/translations/zh-CN';
import { hotcrmStack, signUpPerson, committedFile, type Person } from './helpers/verify-stack';

/**
 * Contracts 3 (hotcrm#3087, part of #3084), on the booted app.
 *
 * A sales rep creates a framework agreement or another contract under an
 * account they own, edits it while it is a Draft, submits it, uploads its
 * signed copy once it is approved, and terminates it. A contract In Approval
 * or in effect is not theirs to edit. A Draft never submitted for approval
 * is deleted by its rep or a sales manager; once submitted, it is
 * terminated, not deleted; Activated and Expired are deleted by nobody
 * (hotcrm#2875).
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let rep: Person;
let otherRep: Person;
let manager: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@contract-rep-drafts.test`, { name, positions, permissionSets });

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  rep = await person('Rep Rita', ['crm_sales_rep'], ['sales_rep']);
  otherRep = await person('Rep Omar', ['crm_sales_rep'], ['sales_rep']);
  manager = await person('Manager Mia', ['crm_sales_manager'], ['sales_manager']);
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person | string, method: 'POST' | 'PATCH' | 'DELETE' | 'GET', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const token = typeof who === 'string' ? who : who.token;
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (id: string): Promise<Rec | undefined> => (await verify.rows('crm_contract', { id }))[0];
const statusOf = async (id: string): Promise<string> => String((await row(id))?.status);
const refused = async (res: { status: number; body: Rec }, status: number, code: string): Promise<void> => {
  expect(res.status, JSON.stringify(res.body)).toBe(status);
  expect(JSON.stringify(res.body)).toContain(code);
};

/** An account `owner` owns, with a contact, written as the system. */
const account = async (owner: Person, approval = 'approved'): Promise<{ id: string; contact: string }> => {
  const [acct] = await verify.seed('crm_account', [{
    name: `Rep Drafts Co ${++k}`, type: 'prospect', owner_id: owner.id, approval_status: approval,
    billing_address: { country: 'JP' },
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Sol', last_name: `Signer ${k}`, email: `sol${k}@contract-rep-drafts.test`, crm_account: acct!.id,
  }]);
  return { id: String(acct!.id), contact: String(contact!.id) };
};

/** The body a rep types for a new framework agreement. */
const framework = (acct: { id: string; contact: string }, extra: Rec = {}): Rec => ({
  name: `Framework ${++k}`, crm_account: acct.id, crm_contact: acct.contact, contract_form: 'framework',
  contract_type: 'service', contract_value: 40_000, billing_frequency: 'monthly', payment_terms: 'net_30',
  start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12, ...extra,
});

const create = async (who: Person, body: Rec): Promise<string> => {
  const res = await send(who, 'POST', 'data/crm_contract', body);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = res.body.id ?? res.body.data?.id ?? res.body.record?.id;
  expect(id, JSON.stringify(res.body)).toBeTruthy();
  return String(id);
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_contract', record_id: id })).find((r) => r.status === 'pending');
const decide = async (who: Person, id: string, action: 'approve' | 'reject'): Promise<void> => {
  const open = await settle(async () => {
    const r = await pending(id);
    expect(r, `an open approval step on ${id}`).toBeTruthy();
    return r!;
  });
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
const submit = async (who: Person, id: string): Promise<void> => {
  const res = await send(who, 'PATCH', `data/crm_contract/${id}`, { status: 'in_approval' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

describe('a sales rep drafts a contract under their own account (#3087)', () => {
  it('creates a framework agreement, edits it, submits it, and a manager approves it', async () => {
    const acct = await account(rep);
    const id = await create(rep, framework(acct));
    expect(await row(id)).toMatchObject({ status: 'draft', contract_form: 'framework' });

    expect((await send(rep, 'PATCH', `data/crm_contract/${id}`, { contract_value: 45_000 })).status).toBe(200);
    await submit(rep, id);
    expect(await row(id)).toMatchObject({ status: 'in_approval', submitted_by: rep.id, approval_amount: 45_000 });
    // In Approval: the approval's lock.
    expect((await send(rep, 'PATCH', `data/crm_contract/${id}`, { description: 'Edited.' })).status).toBe(409);

    await decide(manager, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('pending_signature'));
  });

  it('creates another contract (Other) too, but never an order contract by hand', async () => {
    const acct = await account(rep);
    await create(rep, framework(acct, { contract_form: 'other', contract_value: 0 }));
    await refused(await send(rep, 'POST', 'data/crm_contract', framework(acct, { contract_form: 'order' })), 403, 'FORBIDDEN');
  });

  it('cannot create a contract under, or see the contracts of, an account they do not own', async () => {
    const theirs = await account(otherRep);
    const id = await create(otherRep, framework(theirs));
    const post = await send(rep, 'POST', 'data/crm_contract', framework(theirs));
    expect(post.status, JSON.stringify(post.body)).not.toBe(201);
    expect((await verify.rows('crm_contract', { crm_account: theirs.id }))).toHaveLength(1);

    const list = await send(rep, 'GET', `data/crm_contract?filter=${encodeURIComponent(JSON.stringify({ crm_account: theirs.id }))}`);
    const ids = JSON.stringify(list.body);
    expect(ids).not.toContain(id);
    const one = await send(rep, 'GET', `data/crm_contract/${id}`);
    expect(one.status).toBe(404);
  });

  it('an account Pending or Rejected in account approval gets no contract (#2981 unchanged)', async () => {
    for (const approval of ['pending', 'rejected']) {
      const acct = await account(rep, approval);
      await refused(await send(rep, 'POST', 'data/crm_contract', framework(acct)), 400, 'VALIDATION_FAILED');
      expect(await verify.rows('crm_contract', { crm_account: acct.id })).toEqual([]);
    }
  });
});

describe('what a rep may do once it is submitted (#3087)', () => {
  it('Pending Signature: the terms stay locked, the signed copy activates it; Activated: the rep terminates it and edits nothing else', async () => {
    const acct = await account(rep);
    const id = await create(rep, framework(acct));
    await submit(rep, id);
    await decide(manager, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('pending_signature'));

    await refused(await send(rep, 'PATCH', `data/crm_contract/${id}`, { contract_value: 1 }), 409, 'RECORD_LOCKED');
    const upload = await send(rep, 'PATCH', `data/crm_contract/${id}`, { signed_copy: await committedFile(verify, rep.id) });
    expect(upload.status, JSON.stringify(upload.body)).toBe(200);
    expect(await statusOf(id)).toBe('activated');

    // In effect: not edited directly, and Change is not offered to a rep.
    await refused(await send(rep, 'PATCH', `data/crm_contract/${id}`, { description: 'Rewritten.' }), 403, 'FORBIDDEN');
    await refused(await send(rep, 'PATCH', `data/crm_contract/${id}`, {
      change_reason: 'Wider scope.', change_amendment: await committedFile(verify, rep.id), change_new_value: 90_000,
    }), 403, 'FORBIDDEN');
    expect(Number((await row(id))?.contract_value)).toBe(40_000);
    // A sales manager still edits it (Change stays theirs until the change order, #2809).
    expect((await send(manager, 'PATCH', `data/crm_contract/${id}`, { description: 'Kept by the manager.' })).status).toBe(200);

    // Ending it takes an approval (hotcrm#3279, `contract-termination.test.ts`): the rep's own write is refused.
    await refused(await send(rep, 'PATCH', `data/crm_contract/${id}`, { status: 'terminated', termination_reason: 'Over.' }), 403, 'FORBIDDEN');
    expect(await statusOf(id)).toBe('activated');
    expect((await send(admin, 'PATCH', `data/crm_contract/${id}`, { status: 'terminated', status_change_reason: 'Over.' })).status).toBe(200);
    expect(await statusOf(id)).toBe('terminated');
    await refused(await send(rep, 'PATCH', `data/crm_contract/${id}`, { description: 'After the end.' }), 403, 'FORBIDDEN');
  });
});

describe('deleting a contract (#3087, #2875)', () => {
  it('a Draft never submitted: its rep deletes it, and so does a sales manager', async () => {
    const acct = await account(rep);
    const mine = await create(rep, framework(acct));
    expect((await send(rep, 'DELETE', `data/crm_contract/${mine}`)).status).toBe(200);
    expect(await row(mine)).toBeUndefined();

    const theirs = await create(rep, framework(acct));
    expect((await send(manager, 'DELETE', `data/crm_contract/${theirs}`)).status).toBe(200);
    expect(await row(theirs)).toBeUndefined();
  });

  it('a Draft submitted and then rejected is not deleted, and the refusal says why; it is terminated instead', async () => {
    const acct = await account(rep);
    const id = await create(rep, framework(acct));
    await submit(rep, id);
    await decide(manager, id, 'reject');
    await settle(async () => expect(await statusOf(id)).toBe('draft'));
    expect((await row(id))?.submitted_by).toBe(rep.id);

    for (const who of [rep, manager]) {
      const res = await send(who, 'DELETE', `data/crm_contract/${id}`);
      await refused(res, 409, 'RECORD_LOCKED');
      expect(JSON.stringify(res.body)).toContain('was submitted for approval, so it cannot be deleted');
    }
    expect(await row(id)).toBeTruthy();
    expect((await send(rep, 'PATCH', `data/crm_contract/${id}`, { status: 'terminated', termination_reason: 'Not pursued.' })).status).toBe(200);
    // Terminated after a submission: still on record for everyone but an administrator.
    await refused(await send(rep, 'DELETE', `data/crm_contract/${id}`), 409, 'RECORD_LOCKED');
    // An administrator deletes what #2875 let them delete, to fix data.
    expect((await send(admin, 'DELETE', `data/crm_contract/${id}`)).status).toBe(200);
  });

  it('In Approval and Pending Signature are not deleted by a rep or a manager', async () => {
    const acct = await account(rep);
    const id = await create(rep, framework(acct));
    await submit(rep, id);
    await refused(await send(manager, 'DELETE', `data/crm_contract/${id}`), 409, 'RECORD_LOCKED');
    await decide(manager, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('pending_signature'));
    await refused(await send(rep, 'DELETE', `data/crm_contract/${id}`), 409, 'RECORD_LOCKED');
    await refused(await send(manager, 'DELETE', `data/crm_contract/${id}`), 409, 'RECORD_LOCKED');
  });

  it('Activated is deleted by nobody, administrators included (#2875 unchanged)', async () => {
    const acct = await account(rep);
    const id = await create(rep, framework(acct));
    await submit(rep, id);
    await decide(manager, id, 'approve');
    await settle(async () => expect(await statusOf(id)).toBe('pending_signature'));
    expect((await send(rep, 'PATCH', `data/crm_contract/${id}`, { signed_copy: await committedFile(verify, rep.id) })).status).toBe(200);
    for (const who of [rep, manager, admin]) {
      await refused(await send(who, 'DELETE', `data/crm_contract/${id}`), 409, 'RECORD_LOCKED');
    }
    expect(await statusOf(id)).toBe('activated');
  });
});

describe('the screens say what the rep does next (#3087, #2947)', () => {
  it('Change is offered to the positions that keep an activated contract, not to a rep', () => {
    for (const action of [ChangeContractAction, ChangeOrderContractAction]) {
      const visible = String((action.visible as unknown as { source?: string })?.source ?? action.visible);
      expect(visible).toContain('"crm_sales_manager" in current_user.positions');
      expect(visible).not.toContain('crm_sales_rep');
    }
  });

  it('Draft Contract tells the person to complete the contract and submit it for approval', () => {
    const screens = SalesOrderDraftContractFlow.nodes.filter((n) => n.id === 'result' || n.id === 'result_framework');
    expect(screens).toHaveLength(2);
    for (const screen of screens) {
      const text = String((screen.config as Rec).description);
      expect(text).toContain('submit it for approval');
      expect(text).not.toContain('sales manager or an administrator');
    }
    const zh = JSON.stringify(zhCN);
    const flow = zh.slice(zh.indexOf('"sales_order_draft_contract"'));
    expect(flow).toContain('请补全并提交审批');
  });
});
