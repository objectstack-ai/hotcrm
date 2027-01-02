// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, afterEach, beforeAll, vi } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import type { VerifyStack } from '@objectstack/verify';
import stack from './helpers/composed-stack';
import {
  hotcrmStack, lowerHooks, signUpPerson, committedFile, daysFromNow, notificationsTo, predicateUpdate, runScheduledFlow, systemUpdate, today, type Person,
} from './helpers/verify-stack';

/**
 * Ending a contract (hotcrm#3279), on the booted app.
 *
 * A Draft or Pending Signature contract is Terminated on the spot, with a
 * reason. An Activated one ends only through a change order of the kind
 * Termination, decided in the change order's own two levels on the contract's
 * value: approved, the contract is Terminated at once; rejected or recalled,
 * it stays Activated. Every other write of Terminated on an Activated contract
 * is refused, but an administrator's Set Status with its reason. A contract
 * that expired meanwhile stays Expired, and the change order is Voided.
 *
 * Every person's write is a REST call as that person, and every hook runs in
 * the form production runs (`lowerHooks`, the sandbox).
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
  signUpPerson(verify, `${name.toLowerCase().replace(/\W+/g, '.')}.${++k}@contract-end.test`, { name, positions, permissionSets });

beforeAll(async () => {
  lowerHooks();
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
const send = async (who: Person | string, method: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, doc?: Rec): Promise<{ status: number; body: Rec }> => {
  const res = await verify.raw(path.startsWith('/') ? path : `/api/v1/${path}`, {
    method,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${typeof who === 'string' ? who : who.token}` },
    ...(doc ? { body: JSON.stringify(doc) } : {}),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : {}) as Rec };
};
const contractRow = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;
const changeRow = async (id: string): Promise<Rec> => (await verify.rows('crm_contract_change', { id }))[0]!;
const num = (v: unknown): number => Number(v ?? 0);

/** A contract owned by the rep, on an approved account, written as the system. */
const contractOf = async (extra: Rec = {}, accountOwner: Person = rep): Promise<Rec> => {
  const [account] = await verify.seed('crm_account', [{
    name: `Ending Co ${++k}`, type: 'customer', owner_id: accountOwner.id, approval_status: 'approved',
  }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Cleo', last_name: `Ender ${k}`, email: `cleo${k}@contract-end.test`, crm_account: account!.id, owner_id: rep.id,
  }]);
  const [contract] = await verify.seed('crm_contract', [{
    name: `Ending Contract ${k}`, crm_account: account!.id, crm_contact: contact!.id, status: 'activated',
    contract_form: 'framework', contract_type: 'service', contract_value: 100_000, billing_frequency: 'monthly',
    payment_terms: 'net_30', start_date: '2027-01-01', end_date: '2028-01-01', contract_term_months: 12,
    owner_id: rep.id, signed_copy: await committedFile(verify, rep.id), ...extra,
  }]);
  return contract!;
};

const action = (who: Person | string, object: string, name: string, recordId: string, params: Rec = {}) =>
  send(who, 'POST', `actions/${object}/${name}`, { recordId, params });
/** What Terminate on an Activated contract posts: its fixed body, the contract and the reason. */
const actionMeta = (name: string): Rec => {
  const found = (((stack as Rec).actions ?? []) as Rec[]).find((a) => a.objectName === 'crm_contract' && a.name === name);
  expect(found, `the action ${name}`).toBeTruthy();
  return found!;
};
const ask = (who: Person | string, contractId: string, doc: Rec = { reason: 'The customer closed the site.' }) => {
  const a = actionMeta('terminate_active_contract');
  return send(who, 'POST', String(a.target).replace('/api/v1/', ''), { ...a.bodyExtra, [String(a.recordIdParam)]: contractId, ...doc });
};
const asked = async (who: Person | string, contractId: string, doc?: Rec): Promise<Rec> => {
  const res = await ask(who, contractId, doc);
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return changeRow(String(res.body.id ?? res.body.data?.id ?? res.body.record?.id));
};

const pending = async (id: string): Promise<Rec | undefined> =>
  (await verify.rows('sys_approval_request', { object_name: 'crm_contract_change', record_id: id })).find((r) => r.status === 'pending');
const step = (id: string): Promise<{ node: string; slate: string[]; id: string }> =>
  settle(async () => {
    const open = await pending(id);
    expect(open, `an open approval step on ${id}`).toBeTruthy();
    const raw = open!.pending_approvers;
    const slate = Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    return { node: String(open!.current_step ?? open!.flow_node_id ?? ''), slate, id: String(open!.id) };
  });
const decide = async (who: Person | string, id: string, verb: 'approve' | 'reject' | 'recall'): Promise<void> => {
  const open = await step(id);
  const res = await send(who, 'POST', `approvals/requests/${open.id}/${verb}`, { comment: `${verb} in test.` });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  await settle(async () => expect((await pending(id))?.id).not.toBe(open.id));
};
const becomes = (id: string, status: string): Promise<void> =>
  settle(async () => expect((await changeRow(id)).status).toBe(status));
const code = (res: { status: number; body: Rec }): [number, unknown] => [res.status, res.body.code ?? res.body.error?.code];
const said = (res: { body: Rec }): string => JSON.stringify(res.body);
const BUTTON = 'choose Terminate and give the reason';

describe('a contract not active yet: Terminate asks for the reason (contract_approval_status)', () => {
  it.each(['draft', 'pending_signature'])('%s: refused without a reason, Terminated with one', async (status) => {
    const c = await contractOf({ status, signed_copy: null });
    const bare = await send(rep, 'PATCH', `data/crm_contract/${c.id}`, { status: 'terminated' });
    expect(code(bare), said(bare)).toEqual([400, 'VALIDATION_FAILED']);
    const blank = await send(rep, 'PATCH', `data/crm_contract/${c.id}`, { status: 'terminated', termination_reason: '   ' });
    expect(code(blank)).toEqual([400, 'VALIDATION_FAILED']);
    expect((await contractRow(c.id)).status).toBe(status);

    const res = await action(rep, 'crm_contract', 'terminate_contract', c.id, { termination_reason: 'The deal fell through.' });
    expect(res.status, said(res)).toBe(200);
    const after = await contractRow(c.id);
    expect([after.status, after.termination_reason, String(after.terminated_on).slice(0, 10)]).toEqual(['terminated', 'The deal fell through.', today()]);
  });

  it('the reason is written by Terminate only, and is not edited afterwards', async () => {
    const draft = await contractOf({ status: 'draft', signed_copy: null });
    expect(code(await send(rep, 'PATCH', `data/crm_contract/${draft.id}`, { termination_reason: 'Early note' }))).toEqual([403, 'FORBIDDEN']);
    expect((await action(rep, 'crm_contract', 'terminate_contract', draft.id, { termination_reason: 'The deal fell through.' })).status).toBe(200);
    expect(code(await send(managerA, 'PATCH', `data/crm_contract/${draft.id}`, { termination_reason: 'The deal fell through, by us.' }))).toEqual([403, 'FORBIDDEN']);
  });

  it('the recorded reason stays as Terminate wrote it, whatever else a save or an import row says', async () => {
    const c = await contractOf({ status: 'draft', signed_copy: null });
    const reason = 'The customer closed the site in Lyon.';
    expect((await action(rep, 'crm_contract', 'terminate_contract', c.id, { termination_reason: reason })).status).toBe(200);
    for (const who of [managerA, director]) {
      for (const termination_reason of ['The customer closed the site in Nice.', 'Another story.', '', null]) {
        const res = await send(who, 'PATCH', `data/crm_contract/${c.id}`, { status: 'terminated', termination_reason });
        expect(code(res), said(res)).toEqual([403, 'FORBIDDEN']);
        for (const writeMode of ['update', 'upsert']) {
          const row = await send(who, 'POST', 'data/crm_contract/import', {
            format: 'json', writeMode, matchFields: ['contract_number'],
            rows: [{ contract_number: c.contract_number, status: 'terminated', termination_reason: termination_reason || 'Imported.' }],
          });
          expect(said(row)).toContain('not edited afterwards');
        }
        expect((await contractRow(c.id)).termination_reason).toBe(reason);
      }
      // The form sends back what it read: no change.
      const same = await send(who, 'PATCH', `data/crm_contract/${c.id}`, { status: 'terminated', termination_reason: reason, description: 'Filed.' });
      expect(same.status, said(same)).toBe(200);
    }
  });

  it('a contract terminated before the upgrade needs no reason to be edited', async () => {
    const old = await contractOf({ status: 'terminated' });
    const res = await send(managerA, 'PATCH', `data/crm_contract/${old.id}`, { status: 'terminated', description: 'Filed in the archive.' });
    expect(res.status, said(res)).toBe(200);
    expect(await contractRow(old.id)).toMatchObject({ description: 'Filed in the archive.', termination_reason: null, terminated_on: null });
  });
});

describe('an Activated contract ends once its termination is approved', () => {
  it('stays Activated while it is decided; approved, it is Terminated at once with the reason and the day', async () => {
    const c = await contractOf();
    const ch = await asked(rep, c.id, { reason: 'The customer closed the site.' });
    expect(ch).toMatchObject({ kind: 'termination', status: 'in_approval', submitted_by: rep.id, new_value: null, new_end_date: null, new_payment_terms: null });
    expect(num(ch.approval_amount)).toBe(100_000);
    const s = await step(ch.id);
    expect(s.node).toBe('manager_review');
    expect(s.slate).not.toContain(rep.id);
    expect((await contractRow(c.id)).status).toBe('activated');

    await decide(managerA, ch.id, 'approve');
    await becomes(ch.id, 'applied');
    const after = await contractRow(c.id);
    expect([after.status, after.termination_reason, String(after.terminated_on).slice(0, 10)])
      .toEqual(['terminated', 'The customer closed the site.', today()]);
    const applied = await changeRow(ch.id);
    expect(applied).toMatchObject({ manager_approver: managerA.id, void_reason: null });
    expect(applied.applied_at).toBeTruthy();
    // Nobody is asked to upload an agreement, or to check new terms.
    expect(await notificationsTo(verify, rep.id, 'contract_change_approved')).toHaveLength(0);
    expect(await notificationsTo(verify, receivables.id, 'contract_change_applied')).toHaveLength(0);

    // A signed agreement may be attached afterwards, once; the contract does not move.
    const file = await committedFile(verify, rep.id);
    const up = await send(rep, 'PATCH', `data/crm_contract_change/${ch.id}`, { amendment: file });
    expect(up.status, said(up)).toBe(200);
    expect(String((await changeRow(ch.id)).amendment?.id ?? (await changeRow(ch.id)).amendment)).toBe(file);
    expect(code(await send(rep, 'PATCH', `data/crm_contract_change/${ch.id}`, { amendment: await committedFile(verify, rep.id) }))).toEqual([409, 'RECORD_LOCKED']);
    expect(await changeRow(ch.id)).toMatchObject({ status: 'applied', applied_at: applied.applied_at });
  });

  it('the change order keeps the reason it was submitted with, to the last word', async () => {
    const reason = 'The customer closed the site in Lyon.';
    for (const terms of [null, { new_value: 120_000, new_end_date: '2028-06-01' }]) {
      const c = await contractOf();
      let ch: Rec;
      if (terms) {
        expect((await send(rep, 'POST', 'data/crm_contract_change', { crm_contract: c.id, reason, ...terms })).status).toBe(201);
        ch = (await verify.rows('crm_contract_change', { crm_contract: c.id }))[0]!;
      } else ch = await asked(rep, c.id, { reason });
      await decide(managerA, ch.id, 'approve');
      await becomes(ch.id, terms ? 'approved' : 'applied');
      for (const who of [rep, managerA]) {
        for (const other of ['The customer closed the site in Nice.', `${reason} And more.`]) {
          const res = await send(who, 'PATCH', `data/crm_contract_change/${ch.id}`, { reason: other });
          expect(code(res), said(res)).toEqual([409, 'RECORD_LOCKED']);
        }
      }
      // Sent back as read, a date with its time included, it is no change.
      const same = await send(managerA, 'PATCH', `data/crm_contract_change/${ch.id}`, { reason, ...(terms ? { new_end_date: '2028-06-01T00:00:00.000Z' } : {}) });
      expect(same.status, said(same)).toBe(200);
      expect((await changeRow(ch.id)).reason).toBe(reason);
    }
  });

  it.each(['reject', 'recall'] as const)('%s: the contract is Activated as before, and another may be made', async (verb) => {
    const c = await contractOf();
    const ch = await asked(rep, c.id);
    await decide(verb === 'recall' ? rep : managerA, ch.id, verb);
    await becomes(ch.id, verb === 'recall' ? 'recalled' : 'rejected');
    expect(await contractRow(c.id)).toMatchObject({ status: 'activated', termination_reason: null, terminated_on: null });
    expect((await ask(rep, c.id)).status).toBe(201);
  });

  it('over the limit it needs both levels, and nobody approves their own', async () => {
    const c = await contractOf({ contract_value: 600_000, owner_id: managerA.id });
    const ch = await asked(managerA, c.id);
    const s1 = await step(ch.id);
    // The contract's owner submitted it: another manager decides.
    expect(s1.node).toBe('direct_manager_review');
    expect(s1.slate).not.toContain(managerA.id);
    const own = await send(managerA, 'POST', `approvals/requests/${s1.id}/approve`, { comment: 'Mine.' });
    expect(own.status, said(own)).not.toBe(200);
    await decide(managerB, ch.id, 'approve');
    expect((await step(ch.id)).node).toBe('director_review');
    expect((await contractRow(c.id)).status).toBe('activated');
    await decide(director, ch.id, 'approve');
    await becomes(ch.id, 'applied');
    expect((await contractRow(c.id)).status).toBe('terminated');
    expect(await changeRow(ch.id)).toMatchObject({ manager_approver: managerB.id, director_approver: director.id });
  });

  it('one open change order at a time, whichever kind comes first', async () => {
    const terms = { crm_contract: '', reason: 'Re-scoped', new_value: 120_000 };
    const a = await contractOf();
    await asked(rep, a.id);
    const second = await send(rep, 'POST', 'data/crm_contract_change', { ...terms, crm_contract: a.id });
    expect(code(second), said(second)).toEqual([400, 'VALIDATION_FAILED']);
    const b = await contractOf();
    expect((await send(rep, 'POST', 'data/crm_contract_change', { ...terms, crm_contract: b.id })).status).toBe(201);
    expect(code(await ask(rep, b.id))).toEqual([400, 'VALIDATION_FAILED']);
  });

  it('a reason, no new term, and only the people who may make a change order', async () => {
    const c = await contractOf({}, otherRep);
    expect((await ask(managerA, c.id, {})).status).toBe(400);
    for (const term of [{ new_value: 1 }, { new_end_date: '2028-06-01' }, { new_payment_terms: 'net_60' }, { from_order: true }]) {
      const res = await ask(managerA, c.id, { reason: 'Ends.', ...term });
      expect(code(res), said(res)).toEqual([400, 'VALIDATION_FAILED']);
    }
    // The other rep owns the account, so reads the contract, and does not own it.
    expect(code(await ask(otherRep, c.id))).toEqual([403, 'FORBIDDEN']);
    expect(code(await ask(managerA, (await contractOf({ status: 'expired' })).id))).toEqual([400, 'VALIDATION_FAILED']);
    // The kind is as made.
    const ch = await asked(managerA, c.id);
    await decide(managerB, ch.id, 'approve');
    await becomes(ch.id, 'applied');
    expect(code(await send(managerA, 'PATCH', `data/crm_contract_change/${ch.id}`, { kind: 'terms' }))).toEqual([409, 'RECORD_LOCKED']);
  });

  it('shows the approvers what is still open', async () => {
    const c = await contractOf();
    const [acct] = await verify.rows('crm_account', { id: c.crm_account });
    await verify.seed('crm_sales_order', ['confirmed', 'completed', 'draft'].map((status) => ({
      name: `Call-off ${++k}`, crm_account: acct!.id, crm_contact: c.crm_contact, crm_contract: c.id, status, owner_id: rep.id, order_date: today(),
    })));
    const ch = await asked(rep, c.id);
    expect(num(ch.open_order_count)).toBe(1);
    const seen = await send(managerA, 'GET', `data/crm_contract_change/${ch.id}`);
    const rec = (seen.body.record ?? seen.body.data ?? seen.body) as Rec;
    const contract = await contractRow(c.id);
    expect(contract.unpaid_amount ?? null).not.toBeNull();
    expect([num(rec.open_unpaid), num(rec.open_uninvoiced)]).toEqual([num(contract.unpaid_amount), num(contract.uninvoiced_amount)]);
  });
});

describe('no side door to Terminated on an Activated contract', () => {
  it('the API and an edit by predicate: refused for a rep, a sales manager and a director, naming the button', async () => {
    const c = await contractOf();
    for (const who of [rep, managerA, director]) {
      for (const doc of [{ status: 'terminated' }, { status: 'terminated', termination_reason: 'Done.' }]) {
        const res = await send(who, 'PATCH', `data/crm_contract/${c.id}`, doc);
        expect(code(res), said(res)).toEqual([403, 'FORBIDDEN']);
        expect(said(res)).toContain(BUTTON);
        // Not everyone is offered that button: who to ask.
        expect(said(res)).toContain("ask the contract's owner or a sales manager");
      }
      expect((await action(who, 'crm_contract', 'terminate_contract', c.id, { termination_reason: 'Done.' })).status).not.toBe(200);
      const err = await predicateUpdate(verify, 'crm_contract', { status: 'terminated', termination_reason: 'Done.' }, { id: c.id }, who.token)
        .then(() => null, (e: Error) => e);
      expect(err?.message).toContain(BUTTON);
      // The bulk doors: no write gets through any of them.
      for (const [path, doc] of [
        ['data/crm_contract/updateMany', { records: [{ id: c.id, data: { status: 'terminated', termination_reason: 'Done.' } }] }],
        ['batch', { operations: [{ object: 'crm_contract', action: 'update', id: c.id, data: { status: 'terminated', termination_reason: 'Done.' } }] }],
      ] as const) expect((await send(who, 'POST', path, doc)).status, path).toBe(405);
      expect((await contractRow(c.id)).status).toBe('activated');
    }
  });

  it('an automation writing as the system is refused too, also while the termination is being decided', async () => {
    const c = await contractOf();
    await asked(rep, c.id);
    await expect(systemUpdate(verify, 'crm_contract', { id: c.id, status: 'terminated', termination_reason: 'Swept.' }))
      .rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 });
    expect((await contractRow(c.id)).status).toBe('activated');
  });

  it('a person cannot approve or apply the change order by hand', async () => {
    const c = await contractOf();
    const ch = await asked(rep, c.id);
    for (const who of [rep, managerA]) {
      for (const status of ['approved', 'applied']) {
        expect((await send(who, 'PATCH', `data/crm_contract_change/${ch.id}`, { status })).status).not.toBe(200);
      }
    }
    // Made straight into a later status: it is born In Approval all the same.
    const d = await contractOf();
    const born = await ask(rep, d.id, { reason: 'Ends.', status: 'approved' });
    if (born.status === 201) expect((await verify.rows('crm_contract_change', { crm_contract: d.id }))[0]!.status).toBe('in_approval');
    expect((await contractRow(d.id)).status).toBe('activated');
  });

  it("the administrator's Set Status needs its reason, which becomes the termination reason", async () => {
    const c = await contractOf();
    expect(code(await send(admin, 'PATCH', `data/crm_contract/${c.id}`, { status: 'terminated' }))).toEqual([400, 'VALIDATION_FAILED']);
    const res = await action(admin, 'crm_contract', 'set_contract_status', c.id, { status: 'terminated', status_change_reason: 'Ended on paper in 2025.' });
    expect(res.status, said(res)).toBe(200);
    expect(await contractRow(c.id)).toMatchObject({ status: 'terminated', termination_reason: 'Ended on paper in 2025.' });
  });
});

describe('the locked texts are compared whole (contract_approval_status)', () => {
  it('Special Terms of a contract Pending Signature: any change is refused, the same text is not', async () => {
    const special_terms = 'Delivery within 30 days of the order.';
    const c = await contractOf({ status: 'pending_signature', signed_copy: null, special_terms });
    for (const other of ['Delivery within 90 days of the order.', 'None.']) {
      const res = await send(rep, 'PATCH', `data/crm_contract/${c.id}`, { special_terms: other });
      expect(code(res), said(res)).toEqual([409, 'RECORD_LOCKED']);
    }
    expect((await send(rep, 'PATCH', `data/crm_contract/${c.id}`, { special_terms, start_date: '2027-01-01T00:00:00.000Z' })).status).toBe(200);
    expect((await contractRow(c.id)).special_terms).toBe(special_terms);
  });

  it("a rep's edit of an Activated contract's Description is refused, the same text is not", async () => {
    const description = 'Delivery within 30 days of the order.';
    const c = await contractOf({ description });
    const res = await send(rep, 'PATCH', `data/crm_contract/${c.id}`, { description: 'Delivery within 90 days of the order.' });
    expect(code(res), said(res)).toEqual([403, 'FORBIDDEN']);
    expect((await send(rep, 'PATCH', `data/crm_contract/${c.id}`, { description })).status).toBe(200);
  });
});

describe("Terminated On is the organization's day", () => {
  const setZone = async (timezone: string): Promise<void> => {
    const put = await send(admin, 'PUT', '/api/settings/localization', { timezone });
    expect(put.status, said(put)).toBe(200);
  };
  afterEach(() => setZone('UTC'));

  // One of these two is never on the UTC day, and they never share a day.
  it.each(['Pacific/Kiritimati', 'Etc/GMT+12'])('%s: terminated on the spot, by the approval, and by Set Status', async (timeZone) => {
    await setZone(timeZone);
    const day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const draft = await contractOf({ status: 'draft', signed_copy: null });
    expect((await action(rep, 'crm_contract', 'terminate_contract', draft.id, { termination_reason: 'Fell through.' })).status).toBe(200);
    const active = await contractOf();
    const ch = await asked(rep, active.id);
    await decide(managerA, ch.id, 'approve');
    await becomes(ch.id, 'applied');
    const set = await contractOf();
    expect((await action(admin, 'crm_contract', 'set_contract_status', set.id, { status: 'terminated', status_change_reason: 'On paper.' })).status).toBe(200);
    const days = await Promise.all([draft, active, set].map(async (c) => String((await contractRow(c.id)).terminated_on).slice(0, 10)));
    expect(days).toEqual([day, day, day]);
  });
});

describe('the contract ends another way while its termination is decided', () => {
  const ended: Array<[string, (id: string) => Promise<unknown>]> = [
    ['expired', async (id) => {
      const ql = verify.kernel.getService<Rec>('objectql');
      await ql.getDriverForObject('crm_contract').update('crm_contract', id, { start_date: '2025-01-01', end_date: '2025-12-31' });
      await runScheduledFlow(verify, 'contract_expiration');
    }],
    ['terminated', (id) => action(admin, 'crm_contract', 'set_contract_status', id, { status: 'terminated', status_change_reason: 'Ended on paper.' })],
  ];
  it.each(ended)('%s: the approval changes nothing, closes the change order and says why', async (status, end) => {
    const c = await contractOf();
    const ch = await asked(rep, c.id, { reason: 'Customer asked.' });
    await end(c.id);
    const before = await contractRow(c.id);
    expect(before.status).toBe(status);
    await decide(managerA, ch.id, 'approve');
    await becomes(ch.id, 'voided');
    expect(await changeRow(ch.id)).toMatchObject({ void_reason: 'contract_not_activated', applied_at: null, version: null, manager_approver: managerA.id });
    const after = await contractRow(c.id);
    expect([after.status, after.termination_reason]).toEqual([status, before.termination_reason]);
    // On record, so not deleted from under the change order.
    expect((await send(admin, 'DELETE', `data/crm_contract/${c.id}`)).status).not.toBe(200);
  });
});

describe('change orders saved before the upgrade hold no kind', () => {
  it('stay a change of terms: the agreement still applies them and the contract stays Activated', async () => {
    const c = await contractOf();
    const made = await send(rep, 'POST', 'data/crm_contract_change', { crm_contract: c.id, reason: 'Re-scoped', new_value: 120_000 });
    expect(made.status, said(made)).toBe(201);
    const ch = (await verify.rows('crm_contract_change', { crm_contract: c.id }))[0]!;
    expect(ch.kind).toBe('terms');
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_contract_change').update('crm_contract_change', ch.id, { kind: null });
    await decide(managerA, ch.id, 'approve');
    await becomes(ch.id, 'approved');
    const up = await send(rep, 'PATCH', `data/crm_contract_change/${ch.id}`, { kind: 'terms', amendment: await committedFile(verify, rep.id) });
    expect(up.status, said(up)).toBe(200);
    expect(await changeRow(ch.id)).toMatchObject({ status: 'applied' });
    expect([(await contractRow(c.id)).status, num((await contractRow(c.id)).contract_value)]).toEqual(['activated', 120_000]);
  });
});

describe('after a termination nothing renews (contract_renewal)', () => {
  it('no renewal task and no renewal deal for the terminated contract, both for the one that runs on', async () => {
    const due = { end_date: daysFromNow(10), start_date: daysFromNow(-355), renewal_notice_days: 30, auto_renewal: true };
    const ends = await contractOf(due);
    const runs = await contractOf(due);
    const ch = await asked(rep, ends.id);
    await decide(managerA, ch.id, 'approve');
    await becomes(ch.id, 'applied');
    const count = async (c: Rec): Promise<number[]> => [
      (await verify.rows('crm_task', { related_to_account: c.crm_account })).length,
      (await verify.rows('crm_opportunity', { crm_account: c.crm_account })).length,
    ];
    await runScheduledFlow(verify, 'contract_renewal');
    await settle(async () => expect(await count(runs)).toEqual([1, 1]));
    expect(await count(ends)).toEqual([0, 0]);
  });
});

describe('the two Terminate buttons', () => {
  const offered = (name: string, record: Rec, positions: string[]): boolean => {
    const result = ExpressionEngine.evaluate<boolean>(actionMeta(name).visible as never, {
      record, user: { id: 'me', positions },
      permissions: { crm_contract: { allowRead: true, allowEdit: true }, crm_contract_change: { allowRead: true, allowCreate: true } } as never,
    } as never);
    expect(result.ok, JSON.stringify(result)).toBe(true);
    return (result as Rec).value === true;
  };

  it('a contract is offered one of them at most, by its status', () => {
    const on = (status: string): string[] => ['terminate_contract', 'terminate_active_contract']
      .filter((name) => offered(name, { status, owner_id: 'me' }, ['crm_sales_rep']));
    expect(Object.fromEntries(['draft', 'pending_signature', 'activated', 'in_approval', 'expired', 'terminated'].map((s) => [s, on(s)]))).toEqual({
      draft: ['terminate_contract'], pending_signature: ['terminate_contract'], activated: ['terminate_active_contract'],
      in_approval: [], expired: [], terminated: [],
    });
  });

  it('on an Activated contract it is offered to those who may make the change order', () => {
    const theirs = { status: 'activated', owner_id: 'someone-else' };
    expect(offered('terminate_active_contract', theirs, ['crm_sales_rep'])).toBe(false);
    for (const p of ['crm_sales_manager', 'platform_admin']) expect(offered('terminate_active_contract', theirs, [p]), p).toBe(true);
  });
});
