// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, committedFile, type Person } from './helpers/verify-stack';

/**
 * Contracts 4 (hotcrm#3088, part of #3084), on the booted app: who is told,
 * once, as a contract goes through its approval.
 *
 * - **Submitted** — each approver on the open step: the platform's own
 *   `approval.requested`, in the approver's language. HotCRM adds none (the
 *   #2371 row 5 ruling).
 * - **Approved** — the submitter is asked for the signed copy, linked to the
 *   contract (`contract_signature_due`), once the last level approves.
 * - **Rejected** — the submitter: the platform's `approval.rejected`, with the
 *   comment. **Recalled** — nobody.
 * - **Activated** — the submitter and everyone in Accounts Receivable
 *   (`contract_activated`), once.
 *
 * Every person's write is a REST call as that person; the submitter and one
 * sales manager read Chinese.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let director: Person;
let managerA: Person;
let managerZh: Person;
let submitter: Person;
let ar1: Person;
let ar2: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@contract-approval-notices.test`, { name, positions, permissionSets });

beforeAll(async () => {
  verify = await hotcrmStack();
  await verify.signIn();
  director = await person('Notice Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
  managerA = await person('Notice Manager A', ['crm_sales_manager'], ['sales_manager']);
  managerZh = await person('Notice Manager Zh', ['crm_sales_manager'], ['sales_manager']);
  // May edit contracts, holds no manager position: level 1 is the sales managers.
  submitter = await person('Notice Submitter', ['crm_sales_rep'], ['sales_manager']);
  ar1 = await person('Notice AR One', ['crm_ar_accountant'], ['ar_accountant']);
  ar2 = await person('Notice AR Two', ['crm_ar_accountant'], ['ar_accountant']);
  await systemUpdate(verify, 'sys_user', { id: managerZh.id, locale: 'zh-CN' });
  await systemUpdate(verify, 'sys_user', { id: submitter.id, locale: 'zh-CN' });
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const quiet = (): Promise<void> => new Promise((r) => setTimeout(r, 1_000));
const send = async (who: Person, method: 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const statusOf = async (id: string): Promise<string> => String((await verify.rows('crm_contract', { id }))[0]!.status);

/** A Draft contract of `value`, written as the system. */
const draft = async (value: number): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Notice Co ${++k}`, type: 'prospect', owner_id: managerA.id, approval_status: 'approved',
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Nia', last_name: `Signer ${k}`, email: `nia${k}@contract-approval-notices.test`, crm_account: account!.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Notice Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, status: 'draft',
    contract_form: 'framework', contract_type: 'service', contract_value: value, billing_frequency: 'monthly',
    payment_terms: 'net_30', start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12,
    owner_id: managerA.id,
  }]);
  return contract!;
};

const submit = async (id: string): Promise<void> => {
  const res = await send(submitter, 'PATCH', `data/crm_contract/${id}`, { status: 'in_approval' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};
const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_contract', record_id: id })).find((r) => r.status === 'pending');
const openStep = (id: string): Promise<Rec> => settle(async () => {
  const p = await pending(id);
  expect(p, `an open approval step on ${id}`).toBeTruthy();
  return p!;
});
const decide = async (who: Person, id: string, action: 'approve' | 'reject' | 'recall', comment = `${action} in test.`): Promise<void> => {
  const open = await openStep(id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};

/** One user's inbox messages about this contract: HotCRM's link it, the platform's link its approval requests. */
const inboxOf = async (who: Person, contractId: string): Promise<Rec[]> => {
  const requests = (await verify.rows('sys_approval_request', { record_id: contractId })).map((r) => String(r.id));
  return (await verify.rows('sys_inbox_message', { user_id: who.id })).filter((m) => {
    const url = String(m.action_url ?? '');
    return url === `/crm_contract/${contractId}` || requests.some((r) => url.endsWith(`request=${r}`));
  });
};
const topics = (rows: Rec[]): string[] => rows.map((r) => String(r.topic)).sort();
const titleOf = (rows: Rec[], topic: string): string => String(rows.find((r) => r.topic === topic)?.title ?? '');

describe('who is told — contract_approval and contract_activated_notice (#3088)', () => {
  it('submitted: each approver is told once, in their language, and the submitter is not', async () => {
    const c = await draft(40_000);
    await submit(c.id);
    await openStep(c.id);
    await settle(async () => {
      expect(topics(await inboxOf(managerA, c.id))).toEqual(['approval.requested']);
      expect(topics(await inboxOf(managerZh, c.id))).toEqual(['approval.requested']);
    });
    expect(titleOf(await inboxOf(managerA, c.id), 'approval.requested')).toBe('Approval requested');
    expect(titleOf(await inboxOf(managerZh, c.id), 'approval.requested')).toMatch(/[\u4e00-\u9fff]/);
    await quiet();
    expect(await inboxOf(submitter, c.id)).toEqual([]);
    expect(await inboxOf(director, c.id), 'level 2 is not due').toEqual([]);
  });

  it('approved: the submitter is asked for the signed copy, in Chinese, linked to the contract', async () => {
    const c = await draft(40_000);
    await submit(c.id);
    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
    const told = await settle(async () => {
      const rows = (await inboxOf(submitter, c.id)).filter((r) => r.topic === 'contract_signature_due');
      expect(rows).toHaveLength(1);
      return rows;
    });
    expect(told[0]!.action_url).toBe(`/crm_contract/${c.id}`);
    expect(String(told[0]!.title)).toContain('待签署');
    expect(String(told[0]!.title)).toContain(String((await verify.rows('crm_contract', { id: c.id }))[0]!.contract_number));
    // Beside it, the platform's own outcome notice, delivered on its own
    // schedule (it can land after HotCRM's: measured once in a full shard run
    // on the 19.1 snapshot), so it is waited for too; then nothing more comes,
    // and nobody else hears of the signature.
    await settle(async () => expect(topics(await inboxOf(submitter, c.id))).toEqual(['approval.approved', 'contract_signature_due']));
    await quiet();
    expect(topics(await inboxOf(submitter, c.id))).toEqual(['approval.approved', 'contract_signature_due']);
    expect((await inboxOf(managerA, c.id)).filter((r) => r.topic === 'contract_signature_due')).toEqual([]);
  });

  it('two levels: the signature is asked for only once the director approves', async () => {
    const c = await draft(600_000);
    await submit(c.id);
    await decide(managerA, c.id, 'approve');
    await openStep(c.id);
    await settle(async () => expect(topics(await inboxOf(director, c.id))).toEqual(['approval.requested']));
    expect((await inboxOf(submitter, c.id)).filter((r) => r.topic === 'contract_signature_due')).toEqual([]);
    await decide(director, c.id, 'approve');
    await settle(async () => expect((await inboxOf(submitter, c.id)).filter((r) => r.topic === 'contract_signature_due')).toHaveLength(1));
  });

  it('rejected: the submitter is told once, with the comment, and asked for no signature', async () => {
    const c = await draft(40_000);
    await submit(c.id);
    await decide(managerA, c.id, 'reject', 'Payment terms too long.');
    await settle(async () => expect(await statusOf(c.id)).toBe('draft'));
    await settle(async () => expect(topics(await inboxOf(submitter, c.id))).toEqual(['approval.rejected']));
    const requests = (await verify.rows('sys_approval_request', { record_id: c.id })).map((r) => String(r.id));
    const rejected = (await verify.rows('sys_notification_delivery', { recipient_id: submitter.id, channel: 'inbox', topic: 'approval.rejected' }))
      .filter((d) => requests.some((r) => String(d.payload?.actionUrl ?? '').endsWith(`request=${r}`)))
      .map((d) => JSON.stringify(d.payload ?? {}));
    expect(rejected.some((p) => p.includes('Payment terms too long.')), 'the approver\'s comment is in the notice').toBe(true);
    await quiet();
    expect(topics(await inboxOf(submitter, c.id))).toEqual(['approval.rejected']);
  });

  it('recalled by the submitter: the approver it waited on is told, the submitter is not', async () => {
    const c = await draft(40_000);
    await submit(c.id);
    await settle(async () => expect(topics(await inboxOf(managerA, c.id))).toEqual(['approval.requested']));
    await decide(submitter, c.id, 'recall');
    await settle(async () => expect(await statusOf(c.id)).toBe('draft'));
    await quiet();
    expect(await inboxOf(submitter, c.id)).toEqual([]);
    // Since spec 19.1 the platform tells each approver a recall withdrew the
    // request from (`approval.recalled`, plugin-approvals), hotcrm#3035.
    expect(topics(await inboxOf(managerA, c.id)).sort()).toEqual(['approval.recalled', 'approval.requested']);
  });

  it('activated: the submitter and everyone in Accounts Receivable are told once, linked to the contract', async () => {
    const c = await draft(40_000);
    await submit(c.id);
    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
    const res = await send(submitter, 'PATCH', `data/crm_contract/${c.id}`, { signed_copy: await committedFile(verify, submitter.id) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(c.id)).toBe('activated');

    const activated = async (who: Person): Promise<Rec[]> => (await inboxOf(who, c.id)).filter((r) => r.topic === 'contract_activated');
    await settle(async () => {
      for (const who of [submitter, ar1, ar2]) expect(await activated(who), who.id).toHaveLength(1);
    });
    expect((await activated(ar1))[0]!.action_url).toBe(`/crm_contract/${c.id}`);
    expect(String((await activated(submitter))[0]!.title)).toContain('已激活');
    expect(String((await activated(ar1))[0]!.title)).toContain('Contract activated');
    expect(await activated(managerA), 'the approver is not told').toEqual([]);

    // A later edit of the activated contract tells nobody again.
    expect((await send(managerA, 'PATCH', `data/crm_contract/${c.id}`, { description: 'Edited after activation.' })).status).toBe(200);
    await quiet();
    for (const who of [submitter, ar1, ar2]) expect(await activated(who)).toHaveLength(1);
  });
});
