// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import { CONTRACT_DIRECTOR_APPROVAL_AMOUNT } from '../src/sales/objects/_thresholds';
import { INVOICE_KIND } from './helpers/invoice-kind';
import {
  hotcrmStack, signUpPerson, committedFile, flowRuns, notificationsTo, type Person,
} from './helpers/verify-stack';

/**
 * Contracts 5 (hotcrm#2809, part of #3084), on the booted app: the change
 * order and its approval.
 *
 * A change order is made on an Activated contract by its owner, a sales
 * manager or an administrator, and is born In Approval. `contract_change_approval`
 * decides it in the contract's two levels — a sales manager, and the Sales
 * Director too when the value after the change is over 500,000 or a framework
 * agreement goes to 0. Approved, the contract still holds its old values until
 * the supplementary agreement is uploaded on the change order; that save
 * applies it, and each applied change order is one version of the contract.
 * Rejected or recalled, the contract is unchanged and the change order stays.
 * A framework agreement's new value below invoiced + requested, or below
 * received, is refused when the change order is made and again when it is
 * applied. Accounts Receivable is told once a change applies.
 *
 * Every person's write is a REST call as that person.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let admin: string;
let director: Person;
let managerA: Person;
let managerB: Person;
let rep: Person;
let otherRep: Person;
let receivables: Person;
let k = 0;

const person = (name: string, positions: string[], permissionSets: string[]): Promise<Person> =>
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@contract-change.test`, { name, positions, permissionSets });

beforeAll(async () => {
  verify = await hotcrmStack();
  admin = await verify.signIn();
  director = await person('Sales Director', ['crm_sales_director'], ['sales_leadership', 'sales_manager']);
  managerA = await person('Manager A', ['crm_sales_manager'], ['sales_manager']);
  managerB = await person('Manager B', ['crm_sales_manager'], ['sales_manager']);
  rep = await person('Rep', ['crm_sales_rep'], ['sales_rep']);
  otherRep = await person('Other Rep', ['crm_sales_rep'], ['sales_rep']);
  receivables = await person('Receivables', ['crm_ar_accountant'], ['ar_accountant']);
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
const contractRow = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
const changeRow = async (id: string): Promise<Rec> => (await verify.rows('crm_contract_change', { id }))[0]!;
const num = (v: unknown): number => Number(v ?? 0);

/** An Activated contract of `value`, owned by the rep, on an approved account, written as the system. */
const activated = async (value: number, extra: Rec = {}, accountOwner: Person = rep): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Change Co ${++k}`, type: 'customer', owner_id: accountOwner.id, approval_status: 'approved',
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Cleo', last_name: `Signer ${k}`, email: `cleo${k}@contract-change.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Change Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, status: 'activated',
    contract_form: 'framework', contract_type: 'service', contract_value: value, billing_frequency: 'monthly',
    payment_terms: 'net_30', start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12,
    owner_id: rep.id, signed_copy: await committedFile(verify, rep.id), ...extra,
  }]);
  return contract!;
};

const make = (who: Person | string, contractId: string, doc: Rec) =>
  send(who, 'POST', 'data/crm_contract_change', { crm_contract: contractId, reason: `Re-scoped ${++k}`, ...doc });
const made = async (who: Person | string, contractId: string, doc: Rec): Promise<Rec> => {
  const res = await make(who, contractId, doc);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = String(res.body.id ?? res.body.data?.id ?? res.body.record?.id);
  return changeRow(id);
};
const upload = async (who: Person, changeId: string) =>
  send(who, 'PATCH', `data/crm_contract_change/${changeId}`, { amendment: await committedFile(verify, who.id) });

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_contract_change', record_id: id })).find((r) => r.status === 'pending');
const slate = (request: Rec): string[] => {
  const raw = request.pending_approvers;
  if (Array.isArray(raw)) return raw.map(String);
  return String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
};
const step = (id: string): Promise<{ node: string; slate: string[]; id: string }> =>
  settle(async () => {
    const open = await pending(id);
    expect(open, `an open approval step on ${id}`).toBeTruthy();
    return { node: String(open!.current_step ?? open!.flow_node_id ?? ''), slate: slate(open!), id: String(open!.id) };
  });
const decide = async (who: Person | string, id: string, action: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await step(id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${action}`, { comment: `${action} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};
const statusOf = async (id: string): Promise<string> => String((await changeRow(id)).status);

describe('approve first, then sign — the acceptance (#2809)', () => {
  it('400,000 → 600,000 needs the Sales Manager and the Sales Director; until the agreement is uploaded the contract stays 400,000', async () => {
    const c = await activated(400_000);
    const ch = await made(rep, c.id, { new_value: 600_000 });
    expect(ch).toMatchObject({ status: 'in_approval', submitted_by: rep.id, contract_form: 'framework' });
    expect([num(ch.old_value), num(ch.approval_amount)]).toEqual([400_000, 600_000]);

    const s1 = await step(ch.id);
    expect(s1.node).toBe('manager_review');
    expect(s1.slate).toEqual(expect.arrayContaining([managerA.id, managerB.id]));
    expect(s1.slate).not.toContain(rep.id);
    await decide(managerA, ch.id, 'approve');

    const s2 = await step(ch.id);
    expect(s2.node).toBe('director_review');
    expect(s2.slate).toContain(director.id);
    expect(num((await contractRow(c.id)).contract_value)).toBe(400_000);
    await decide(director, ch.id, 'approve');

    await settle(async () => expect(await statusOf(ch.id)).toBe('approved'));
    expect(await changeRow(ch.id)).toMatchObject({ manager_approver: managerA.id, director_approver: director.id });
    // Approved, not yet signed: the contract keeps its old value and version.
    const before = await contractRow(c.id);
    expect(num(before.contract_value)).toBe(400_000);
    expect(num(before.version)).toBe(1);
    // The submitter is told to upload the agreement.
    await settle(async () => expect((await notificationsTo(verify, rep.id, 'contract_change_approved')).length).toBe(1));

    const res = await upload(rep, ch.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const applied = await changeRow(ch.id);
    expect(applied.status).toBe('applied');
    expect(num(applied.version)).toBe(2);
    expect(applied.applied_at).toBeTruthy();
    await settle(async () => {
      const after = await contractRow(c.id);
      expect([num(after.contract_value), num(after.version), after.status]).toEqual([600_000, 2, 'activated']);
    });
    // Accounts Receivable is told, once.
    await settle(async () => expect((await notificationsTo(verify, receivables.id, 'contract_change_applied')).length).toBe(1));
    expect((await flowRuns(verify, 'contract_change_applied_notice', ch.id)).at(-1)?.status).toBe('completed');
    expect((await flowRuns(verify, 'contract_change_approval', ch.id)).at(-1)?.status).toBe('completed');
  });

  it('exactly 500,000 after the change stays at level 1, and the terms apply on upload', async () => {
    const c = await activated(400_000);
    const ch = await made(rep, c.id, { new_value: CONTRACT_DIRECTOR_APPROVAL_AMOUNT, new_end_date: '2028-07-01', new_payment_terms: 'net_60' });
    await decide(managerB, ch.id, 'approve');
    await settle(async () => expect(await statusOf(ch.id)).toBe('approved'));
    expect((await changeRow(ch.id)).director_approver ?? null).toBeNull();
    expect((await upload(rep, ch.id)).status).toBe(200);
    const after = await contractRow(c.id);
    expect([num(after.contract_value), String(after.end_date).slice(0, 10), after.payment_terms, num(after.contract_term_months)])
      .toEqual([CONTRACT_DIRECTOR_APPROVAL_AMOUNT, '2028-07-01', 'net_60', 18]);
  });

  it('a framework agreement set to 0 goes to the director', async () => {
    const c = await activated(10_000);
    const ch = await made(rep, c.id, { new_value: 0 });
    await decide(managerA, ch.id, 'approve');
    expect((await step(ch.id)).node).toBe('director_review');
  });
});

describe('rejected, recalled, voided: the contract is unchanged and the change order stays (contract_change_progress)', () => {
  it('after a rejection the amount, end date and payment terms are all unchanged, and the submitter hears why', async () => {
    const c = await activated(400_000);
    const ch = await made(rep, c.id, { new_value: 450_000, new_end_date: '2028-06-01', new_payment_terms: 'net_60' });
    await decide(managerA, ch.id, 'reject');
    await settle(async () => expect(await statusOf(ch.id)).toBe('rejected'));
    const after = await contractRow(c.id);
    expect([num(after.contract_value), String(after.end_date).slice(0, 10), after.payment_terms, num(after.version)])
      .toEqual([400_000, '2028-01-01', 'net_30', 1]);
    await settle(async () => expect((await notificationsTo(verify, rep.id, 'contract_change_rejected')).length).toBeGreaterThan(0));
    // Final: the agreement cannot be uploaded on it, and a new one may be made.
    expect((await upload(rep, ch.id)).status).toBe(409);
    expect((await make(rep, c.id, { new_value: 420_000 })).status).toBe(201);
  });

  it('the submitter recalls it: Recalled, the contract unchanged', async () => {
    const c = await activated(300_000);
    const ch = await made(rep, c.id, { new_value: 350_000 });
    await decide(rep, ch.id, 'recall');
    await settle(async () => expect(await statusOf(ch.id)).toBe('recalled'));
    expect(num((await contractRow(c.id)).contract_value)).toBe(300_000);
  });

  it('an approved change order never signed is voided by a sales manager, not by another rep', async () => {
    const c = await activated(300_000);
    const ch = await made(rep, c.id, { new_value: 310_000 });
    await decide(managerA, ch.id, 'approve');
    await settle(async () => expect(await statusOf(ch.id)).toBe('approved'));
    expect((await send(otherRep, 'PATCH', `data/crm_contract_change/${ch.id}`, { status: 'voided' })).status).not.toBe(200);
    const res = await send(managerB, 'PATCH', `data/crm_contract_change/${ch.id}`, { status: 'voided' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(ch.id)).toBe('voided');
    expect(num((await contractRow(c.id)).contract_value)).toBe(300_000);
  });
});

/**
 * Void on the page (hotcrm#3187): the same write, from a button drawn for the
 * people `contract_change_progress` lets void, on an Approved change order.
 */
describe('Void — void_contract_change (#3187)', () => {
  const action = (): Rec => {
    const found = (((stack as Rec).actions ?? []) as Rec[]).find((a) => a.objectName === 'crm_contract_change' && a.name === 'void_contract_change');
    expect(found, 'a Void action on the change order').toBeTruthy();
    return found!;
  };
  const voidIt = (who: Person, changeId: string) =>
    send(who, 'POST', 'actions/crm_contract_change/void_contract_change', { recordId: changeId });
  const offered = (record: Rec, positions: string[], edits = true): boolean => {
    const result = ExpressionEngine.evaluate<boolean>(action().visible as never, {
      record, user: { id: 'me', positions },
      permissions: { crm_contract_change: { allowRead: true, allowEdit: edits } } as never,
    } as never);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    return (result as Rec).value === true;
  };

  it('is offered to the submitter and to a sales manager, and to nobody else', () => {
    const mine = { status: 'approved', submitted_by: 'me' };
    const theirs = { status: 'approved', submitted_by: 'someone-else' };
    expect(offered(mine, ['crm_sales_rep'])).toBe(true);
    expect(offered(theirs, ['crm_sales_manager'])).toBe(true);
    for (const position of ['crm_sales_rep', 'crm_sales_director', 'crm_ar_accountant', 'crm_finance_controller', 'platform_admin', 'org_owner', 'org_admin']) {
      expect(offered(theirs, [position]), position).toBe(false);
    }
    expect(offered(theirs, ['crm_sales_manager'], false)).toBe(false);
  });

  it('is offered on an Approved change order only', () => {
    for (const status of ['in_approval', 'applied', 'rejected', 'recalled', 'voided']) {
      expect(offered({ status, submitted_by: 'me' }, ['crm_sales_manager']), status).toBe(false);
    }
    expect(offered({}, ['crm_sales_manager'])).toBe(false);
  });

  it.each([['its submitter', () => rep], ['a sales manager', () => managerB]])('voided by %s, the contract is as it was and a new change order can be made', async (_who, who) => {
    const c = await activated(300_000);
    const ch = await made(rep, c.id, { new_value: 310_000, new_end_date: '2028-06-01' });
    await decide(managerA, ch.id, 'approve');
    await settle(async () => expect(await statusOf(ch.id)).toBe('approved'));
    expect((await make(rep, c.id, { new_value: 320_000 })).status).toBe(400);

    const refused = await voidIt(otherRep, ch.id);
    expect(refused.status, JSON.stringify(refused.body)).not.toBe(200);
    expect(await statusOf(ch.id)).toBe('approved');

    const res = await voidIt(who(), ch.id);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    expect(await statusOf(ch.id)).toBe('voided');
    const after = await contractRow(c.id);
    expect([num(after.contract_value), String(after.end_date).slice(0, 10), after.payment_terms, num(after.version), after.status])
      .toEqual([300_000, '2028-01-01', 'net_30', 1, 'activated']);
    expect((await make(rep, c.id, { new_value: 320_000 })).status).toBe(201);
  });
});

describe('who makes one, and on what (contract_change_open)', () => {
  it('one open change order per contract', async () => {
    const c = await activated(200_000);
    await made(rep, c.id, { new_value: 210_000 });
    const res = await make(managerA, c.id, { new_value: 220_000 });
    expect(res.status, JSON.stringify(res.body)).toBe(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
  });

  it('a rep who does not own the contract cannot make one; a sales manager can', async () => {
    // The other rep owns the account, which opens no contract (hotcrm#3069
    // part C), and is given the contract to edit, but does not own it.
    const c = await activated(200_000, {}, otherRep);
    const shared = await send(managerA, 'POST', `data/crm_contract/${c.id}/shares`, { recipientType: 'user', recipientId: otherRep.id, accessLevel: 'edit' });
    expect(shared.status, JSON.stringify(shared.body)).toBe(201);
    const refused = await make(otherRep, c.id, { new_value: 210_000 });
    expect([refused.status, refused.body.code], JSON.stringify(refused.body)).toEqual([403, 'FORBIDDEN']);
    expect((await make(managerA, c.id, { new_value: 210_000 })).status).toBe(201);
  });

  it('only on an Activated contract, and something must change', async () => {
    const draft = await activated(100_000, { status: 'draft', signed_copy: null });
    const notActive = await make(managerA, draft.id, { new_value: 120_000 });
    expect([notActive.status, notActive.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    const c = await activated(100_000);
    const nothing = await make(managerA, c.id, { new_value: 100_000, new_payment_terms: 'net_30' });
    expect([nothing.status, nothing.body.code]).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('an order contract takes its order amount, never a typed value', async () => {
    const c = await activated(100_000, { contract_form: 'order' });
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_contract').update('crm_contract', c.id, { linked_order_amount: 700_000 });
    const typed = await make(managerA, c.id, { new_value: 650_000 });
    expect([typed.status, typed.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    const ch = await made(managerA, c.id, { from_order: true });
    expect([num(ch.new_value), num(ch.approval_amount)]).toEqual([700_000, 700_000]);
    // A manager's own submission goes to their direct manager, or another manager.
    expect((await step(ch.id)).node).toBe('direct_manager_review');
  });

  it('the terms of a change order never change once it is made', async () => {
    const c = await activated(100_000);
    const ch = await made(rep, c.id, { new_value: 110_000 });
    await decide(managerA, ch.id, 'approve');
    await settle(async () => expect(await statusOf(ch.id)).toBe('approved'));
    const res = await send(rep, 'PATCH', `data/crm_contract_change/${ch.id}`, { new_value: 900_000 });
    expect([res.status, res.body.code]).toEqual([409, 'RECORD_LOCKED']);
  });
});

describe("a framework agreement's floor: refused at submit and again when it takes effect (contract_change_effect)", () => {
  const amt = (n: number): string => n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const INVOICED = (invoiced: number, requested = 0): string =>
    `A framework agreement's Contract Value cannot go below what was already invoiced under it (${amt(invoiced)}) plus what its invoice requests in flight hold (${amt(requested)}). Cancel or correct the invoices or the requests first, or choose a value of at least the two together.`;
  const RECEIVED = (received: number): string =>
    `A framework agreement's Contract Value cannot go below what was already received under it (${amt(received)}). Deal with the overpayment first, or choose a value of at least that.`;
  const invoice = async (c: Rec, amount: number): Promise<void> => {
    const before = num((await contractRow(c.id)).invoiced_amount);
    await verify.hooks.run('crm_invoice', 'insert', {
      ...INVOICE_KIND, invoice_number: `INV-CHG-${++k}`, crm_contract: c.id, issue_date: '2026-10-01', amount,
    }, { as: admin });
    await settle(async () => expect(num((await contractRow(c.id)).invoiced_amount)).toBe(before + amount));
  };
  const message = (res: { body: Rec }): string => String(res.body.message ?? res.body.error?.message ?? res.body.userMessage ?? '');

  it('below invoiced: the change order is refused when it is made, naming the amounts', async () => {
    const c = await activated(12_000);
    await invoice(c, 9_000);
    const res = await make(rep, c.id, { new_value: 8_000 });
    expect([res.status, res.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(message(res)).toContain(INVOICED(9_000).slice(0, 60));
    expect(message(res)).toContain(amt(9_000));
    // Equal is not below.
    expect((await make(rep, c.id, { new_value: 9_000 })).status).toBe(201);
  });

  it('below received: refused', async () => {
    const c = await activated(12_000);
    await verify.hooks.run('crm_payment', 'insert', { crm_contract: c.id, payment_date: '2026-10-02', amount: 7_000 }, { as: admin });
    await settle(async () => expect(num((await contractRow(c.id)).received_amount)).toBe(7_000));
    const res = await make(rep, c.id, { new_value: 6_000 });
    expect([res.status, res.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(message(res)).toContain(RECEIVED(7_000).slice(0, 60));
  });

  it('an invoice registered during the approval: the upload is refused, the contract keeps its value', async () => {
    const c = await activated(12_000);
    const ch = await made(rep, c.id, { new_value: 10_000 });
    await decide(managerA, ch.id, 'approve');
    await settle(async () => expect(await statusOf(ch.id)).toBe('approved'));
    await invoice(c, 11_000);
    const res = await upload(rep, ch.id);
    expect([res.status, res.body.code]).toEqual([400, 'VALIDATION_FAILED']);
    expect(message(res)).toContain(amt(11_000));
    expect(await statusOf(ch.id)).toBe('approved');
    expect(num((await contractRow(c.id)).contract_value)).toBe(12_000);
  });
});
