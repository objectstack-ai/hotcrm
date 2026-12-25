// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Contract } from '../src/sales/objects/contract.object';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT } from '../src/sales/objects/_thresholds';
import { BILLING_HANDOFF_ENDPOINT } from '../src/sales/flows/_billing-endpoint';
import {
  hotcrmStack, signUpPerson, systemUpdate, committedFile, flowRuns, today, type Person,
} from './helpers/verify-stack';

/**
 * Contracts 2 (hotcrm#3086, part of #3084), on the booted app.
 *
 * Submit for Approval moves a Draft contract to In Approval; `contract_approval`
 * decides it — a sales manager (a sales manager's own manager when a sales
 * manager submits), and a sales director too over 500,000 or for a framework
 * agreement of 0 — and an approved contract waits in Pending Signature with its
 * terms locked, until uploading the signed copy activates it. A rejection or a
 * recall returns it to Draft. Nobody sets the status by hand (`contract_approval_status`): the API refuses
 * every other move a person asks for, and an administrator's Set Status needs
 * a reason.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let adminId: string;
let director: Person;
let managerA: Person;
let managerB: Person;
let editor: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@contract-approval.test`, { name, positions, permissionSets });

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  adminId = String((await verify.contextFor(admin)).userId);
  director = await person('Sales Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
  managerA = await person('Manager A', ['crm_sales_manager'], ['sales_manager']);
  managerB = await person('Manager B', ['crm_sales_manager'], ['sales_manager']);
  // May edit contracts, holds no manager position: level 1 is the sales managers.
  editor = await person('Contract Editor', ['crm_sales_rep'], ['sales_manager']);
}, 180_000);

const settle = <T>(check: () => Promise<T>): Promise<T> => vi.waitFor(check, { timeout: 15_000, interval: 100 });
const send = async (who: Person | string, method: 'POST' | 'PATCH', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const token = typeof who === 'string' ? who : who.token;
  const res = await verify.raw(`/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const row = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
const statusOf = async (id: string): Promise<string> => String((await row(id)).status);
const reportsTo = (who: Person, manager: Person | null): Promise<Rec> =>
  systemUpdate(verify, 'sys_user', { id: who.id, manager_id: manager ? manager.id : null });

/** A Draft contract of `value`, on an approved account, written as the system. */
const draft = async (value: number, extra: Rec = {}): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Approval Co ${++k}`, type: 'prospect', owner_id: managerA.id, approval_status: 'approved',
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Cleo', last_name: `Signer ${k}`, email: `cleo${k}@contract-approval.test`, crm_account: account!.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Approval Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, status: 'draft',
    contract_form: 'framework', contract_type: 'service', contract_value: value, billing_frequency: 'monthly',
    payment_terms: 'net_30', start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12,
    owner_id: managerA.id, ...extra,
  }]);
  return { ...contract!, account: account! };
};

const submit = async (who: Person | string, id: string): Promise<void> => {
  const res = await send(who, 'PATCH', `data/crm_contract/${id}`, { status: 'in_approval' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_contract', record_id: id })).find((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
/** The open step on the contract, once it has opened. */
const step = (id: string): Promise<{ node: string; slate: string[]; id: string; request: Rec }> =>
  settle(async () => {
    const open = await pending(id);
    expect(open, `an open approval step on ${id}`).toBeTruthy();
    return { node: String(open!.current_step ?? open!.flow_node_id ?? ''), slate: slate(open!), id: String(open!.id), request: open! };
  });
const decide = async (who: Person | string, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await step(id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};
const lastRun = async (id: string): Promise<Rec | undefined> => {
  const runs = await flowRuns(verify, 'contract_approval', id);
  return runs.sort((a, b) => String(a.created_at ?? a.started_at ?? '').localeCompare(String(b.created_at ?? b.started_at ?? ''))).at(-1);
};

describe('who approves — contract_approval (#3086)', () => {
  it('a 400,000 contract: a sales manager approves it into Pending Signature, the submitter cannot', async () => {
    const c = await draft(400_000);
    await submit(editor, c.id);
    const s = await step(c.id);
    expect(s.node).toBe('manager_review');
    expect(s.slate).toEqual(expect.arrayContaining([managerA.id, managerB.id]));
    expect(s.slate).not.toContain(editor.id);
    expect(s.slate).not.toContain(director.id);
    expect(await row(c.id)).toMatchObject({ status: 'in_approval', submitted_by: editor.id, approval_amount: 400_000 });

    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
    expect(await pending(c.id)).toBeUndefined();
    expect((await lastRun(c.id))?.status).toBe('completed');
  });

  it('a 600,000 contract also needs the Sales Director', async () => {
    const c = await draft(600_000);
    await submit(editor, c.id);
    await decide(managerB, c.id, 'approve');
    const s = await step(c.id);
    expect(s.node).toBe('director_review');
    expect(s.slate).toContain(director.id);
    expect(s.slate).not.toContain(managerB.id);
    expect(await statusOf(c.id)).toBe('in_approval');
    await decide(director, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
  });

  it('exactly the line stays at level 1; a framework agreement of 0 goes to the director', async () => {
    const at = await draft(CONTRACT_DIRECTOR_APPROVAL_AMOUNT);
    await submit(editor, at.id);
    await decide(managerA, at.id, 'approve');
    await settle(async () => expect(await statusOf(at.id)).toBe('pending_signature'));

    const open = await draft(0);
    await submit(editor, open.id);
    await decide(managerA, open.id, 'approve');
    expect((await step(open.id)).node).toBe('director_review');
  });

  it('an order contract is decided on its order amount', async () => {
    const c = await draft(100, { contract_form: 'order' });
    // The roll-up the platform keeps: the order's amount.
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_contract').update('crm_contract', c.id, { linked_order_amount: 700_000 });
    await submit(editor, c.id);
    expect((await row(c.id)).approval_amount).toBe(700_000);
    await decide(managerA, c.id, 'approve');
    expect((await step(c.id)).node).toBe('director_review');
  });

  it('a sales manager\'s submission goes to their direct manager; when that is the director, over the line is approved once', async () => {
    await reportsTo(managerA, director);
    try {
      const c = await draft(900_000);
      await submit(managerA, c.id);
      const s = await step(c.id);
      expect(s.node).toBe('direct_manager_review');
      expect(s.slate).toEqual([director.id]);
      await decide(director, c.id, 'approve');
      await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
      expect(await pending(c.id)).toBeUndefined();
    } finally {
      await reportsTo(managerA, null);
    }
  });

  it('a sales manager with no manager: another sales manager approves first', async () => {
    const c = await draft(10_000);
    await submit(managerB, c.id);
    const s = await step(c.id);
    expect(s.node).toBe('direct_manager_review');
    expect(s.slate).toContain(managerA.id);
    expect(s.slate).not.toContain(managerB.id);
    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
  });

  it('the Approval Center reads the amount the approval routes on (#3044)', async () => {
    const numeric = (Contract.highlightFields ?? []).find((f) => {
      const field = (Contract.fields as Rec)[f];
      return field && !field.hidden && ['number', 'currency', 'percent', 'summary'].includes(field.type);
    });
    expect(numeric).toBe('approval_amount');
    const c = await draft(450_000);
    await submit(editor, c.id);
    const snapshot = JSON.parse(String((await step(c.id)).request.payload_json));
    expect(snapshot.approval_amount).toBe(450_000);
    // The request page draws the snapshot "as submitted": the amount, the
    // term, the payment terms and the account the approver decides on.
    expect(snapshot).toMatchObject({
      contract_value: 450_000, payment_terms: 'net_30', contract_term_months: 12,
      crm_account: c.account.id,
    });
    expect(String(snapshot.start_date)).toMatch(/^2027-01-01/);
    expect(String(snapshot.end_date)).toMatch(/^2028-01-01/);
  });
});

describe('back to Draft — rejection and recall (#3086, #3040)', () => {
  it('a rejection at either level returns it to Draft, unlocked, and it can be submitted again', async () => {
    const c = await draft(20_000);
    await submit(editor, c.id);
    // Locked while it waits.
    expect((await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { description: 'Edited.' })).status).toBe(409);
    await decide(managerA, c.id, 'reject');
    await settle(async () => expect(await statusOf(c.id)).toBe('draft'));
    expect((await lastRun(c.id))?.status, 'the run ends completed, not failed (#3040)').toBe('completed');
    expect((await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { contract_value: 21_000 })).status).toBe(200);

    await submit(editor, c.id);
    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));

    const big = await draft(800_000);
    await submit(editor, big.id);
    await decide(managerA, big.id, 'approve');
    await decide(director, big.id, 'reject');
    await settle(async () => expect(await statusOf(big.id)).toBe('draft'));
  });

  it('the submitter recalls it: back to Draft', async () => {
    const c = await draft(30_000);
    await submit(editor, c.id);
    await decide(editor, c.id, 'recall');
    await settle(async () => expect(await statusOf(c.id)).toBe('draft'));
  });
});

describe('nobody sets the status by hand — contract_approval_status (#3086)', () => {
  const refusedAs = async (who: Person | string, id: string, doc: Rec, status: number, code: string): Promise<void> => {
    const res = await send(who, 'PATCH', `data/crm_contract/${id}`, doc);
    expect(res.status, JSON.stringify(res.body)).toBe(status);
    expect(JSON.stringify(res.body)).toContain(code);
  };

  it('a person cannot activate a contract, or approve it, without approval', async () => {
    const c = await draft(10_000);
    await refusedAs(editor, c.id, { status: 'activated', signed_copy: await committedFile(verify, editor.id) }, 403, 'FORBIDDEN');
    await refusedAs(editor, c.id, { status: 'pending_signature' }, 403, 'FORBIDDEN');
    // An administrator too, without the reason Set Status asks for.
    await refusedAs(admin, c.id, { status: 'pending_signature' }, 400, 'VALIDATION_FAILED');
    expect(await statusOf(c.id)).toBe('draft');
  });

  it('a new contract starts as a Draft for anyone but an administrator', async () => {
    const c = await draft(1_000);
    const res = await send(editor, 'POST', 'data/crm_contract', {
      name: 'Born Activated', crm_account: c.crm_account, crm_contact: c.crm_contact, status: 'activated',
      contract_value: 1_000, billing_frequency: 'monthly', start_date: '2027-01-01', end_date: '2028-01-01',
      contract_term_months: 12, signed_copy: await committedFile(verify, editor.id),
    });
    expect(res.status, JSON.stringify(res.body)).toBe(403);
  });

  it('only an administrator writes the reason; with it, Set Status makes a move off the buttons', async () => {
    const c = await draft(5_000);
    await refusedAs(editor, c.id, { status_change_reason: 'Mine.' }, 403, 'FORBIDDEN');
    // A contract left In Approval with no request behind it (the upgrade's case).
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_contract').update('crm_contract', c.id, { status: 'in_approval' });
    const res = await send(admin, 'PATCH', `data/crm_contract/${c.id}`, { status: 'draft', status_change_reason: 'Returned to Draft at the upgrade.' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await row(c.id)).toMatchObject({ status: 'draft', status_change_reason: 'Returned to Draft at the upgrade.' });
  });

  it('Pending Signature locks the terms; Back to Draft reopens them', async () => {
    const c = await draft(15_000);
    await submit(editor, c.id);
    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));
    await refusedAs(editor, c.id, { contract_value: 16_000 }, 409, 'RECORD_LOCKED');
    await refusedAs(admin, c.id, { payment_terms: 'net_60' }, 409, 'RECORD_LOCKED');
    // Not a term: saves.
    expect((await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { signed_by: 'Cleo Signer' })).status).toBe(200);
    expect((await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { status: 'draft' })).status).toBe(200);
    expect((await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { contract_value: 16_000 })).status).toBe(200);
  });
});

describe('the signed copy activates it (#3086)', () => {
  it('uploading the signed copy on Pending Signature activates it; the billing hand-off and the account promotion fire', async () => {
    const c = await draft(25_000);
    await submit(editor, c.id);
    await decide(managerA, c.id, 'approve');
    await settle(async () => expect(await statusOf(c.id)).toBe('pending_signature'));

    const res = await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { signed_copy: await committedFile(verify, editor.id) });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const stored = await row(c.id);
    expect(stored.status).toBe('activated');
    expect(stored.signed_date).toBe(today());

    await settle(async () => {
      const deliveries = (await verify.rows('sys_http_delivery', { url: BILLING_HANDOFF_ENDPOINT }))
        .filter((d) => JSON.parse(String(d.payload_json)).contract?.id === c.id);
      expect(deliveries).toHaveLength(1);
    });
    await settle(async () => expect((await verify.rows('crm_account', { id: c.crm_account }))[0]!.type).toBe('customer'));
    // The expiry sweep reads Activated contracts (`contract_expiration`), and
    // this one is one of them.
    expect((await verify.rows('crm_contract', { id: c.id, status: 'activated' }))).toHaveLength(1);
  });

  it('a signed copy on a Draft contract activates nothing', async () => {
    const c = await draft(2_000);
    expect((await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { signed_copy: await committedFile(verify, editor.id) })).status).toBe(200);
    expect(await statusOf(c.id)).toBe('draft');
  });
});

describe('the submission needs a Billing Frequency (#3086)', () => {
  it('refuses the submit without one', async () => {
    const c = await draft(3_000, { billing_frequency: null });
    const res = await send(editor, 'PATCH', `data/crm_contract/${c.id}`, { status: 'in_approval' });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(await statusOf(c.id)).toBe('draft');
    expect(adminId).toBeTruthy();
  });
});
