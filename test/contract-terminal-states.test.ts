// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { Contract } from '../src/sales/objects/contract.object';
import { hotcrmStack, signUpPerson, committedFile, type Person } from './helpers/verify-stack';

/**
 * A contract's status moves only along CON-002, and its two end states are
 * final (#2192).
 *
 * `docs/feature-inventory.md` CON-002: `draft → in_approval → activated →
 * expired/terminated`; a renewal is a new contract, never a revived row. The
 * `contract_status_progression` table encoded exactly that, at `warning`
 * severity, so the engine logged a departure and stored it. Measured on
 * `main` `d723f6f9` with `@objectstack/*` 18.0.0, as the dev admin and as a
 * sales manager, through `PATCH /data/crm_contract/:id`: expired → activated,
 * terminated → activated, activated → draft and draft → activated each
 * answered 200 and stored the new status.
 *
 * The rule is now `error`. What these pins hold, as both people who can edit a
 * contract, through the REST door and the engine's write door (`hooks.run`):
 *
 *   1. A move outside the table is refused — HTTP 400 `VALIDATION_FAILED`,
 *      on `status`, carrying the rule's own message — and the contract keeps
 *      the status it had.
 *   2. Every move inside the table saves, walked end to end.
 *   3. An edit that leaves the status as stored saves on an expired or a
 *      terminated contract, with the status re-sent (as a full form submit
 *      does) or not: the rule judges a status CHANGE, so it freezes no row.
 *   4. A create is not judged (the rule's `initialStates` name every
 *      status): a contract imported straight into a late state still lands.
 *
 * The one automated edge, `contract_expiration` (activated → expired, as the
 * system), is pinned where the sweep is: `test/flow-scheduled.test.ts`.
 *
 * Since hotcrm#3086 nobody sets the status by hand: a person's move is one of
 * the buttons' (`contract_approval_status`, pinned with the approval in
 * `test/contract-approval.test.ts`), or an administrator's Set Status, which
 * carries a reason. So the table is judged here through Set Status — the one
 * person's door that reaches it off the buttons' path — and the sales manager
 * is refused before the table for every other move. In Approval is no initial
 * state any more: it stands for an open request, which only a submission opens.
 */

type Rec = Record<string, any>;

let verify: VerifyStack;
const people = {} as Record<'admin' | 'manager', Person>;
let k = 0;

beforeAll(async () => {
  verify = await hotcrmStack();
  const adminToken = await verify.signIn();
  people.admin = { token: adminToken, id: String((await verify.contextFor(adminToken)).userId) };
  people.manager = await signUpPerson(verify, 'manager@contract-terminal-states.test', {
    name: 'Contract Status Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
}, 120_000);


/** The rule under test, read off the object so the pins follow its message rather than copy it. */
const rule = (Contract.validations as Rec[]).find((v) => v.name === 'contract_status_progression')!;

/**
 * A contract of the manager's stored at `status`, written as the system (an
 * insert is not judged). Each carries its signed copy, so a move to Activated
 * is judged by the status table alone, not by the signed-copy gate (#2317).
 */
const contractAt = async (status: string): Promise<Rec> => {
  const n = ++k;
  const [account] = await verify.seed('crm_account', [{ name: `Terminal Works ${n}`, owner_id: people.manager.id }]);
  const [contact] = await verify.seed('crm_contact', [{
    first_name: 'Tess', last_name: `Terminal ${n}`, email: `tess${n}@contract-terminal-states.test`,
    crm_account: account!.id, owner_id: people.manager.id,
  }]);
  // In Approval is no initial state (#3086): a contract left there by the
  // Internal Review of old is put there beneath the engine, as the upgrade finds it.
  const legacy = status === 'in_approval';
  const row = (await verify.seed('crm_contract', [{
    crm_account: account!.id, crm_contact: contact!.id, owner_id: people.manager.id, status: legacy ? 'draft' : status,
    contract_type: 'subscription', contract_value: 12_000, billing_frequency: 'monthly', payment_terms: 'net_30',
    name: 'Fixture Contract', contract_term_months: 12, start_date: '2025-01-01', end_date: '2026-01-01',
    signed_copy: await committedFile(verify, people.manager.id),
  }]))[0]!;
  if (legacy) {
    const ql = verify.kernel.getService<Rec>('objectql');
    await ql.getDriverForObject('crm_contract').update('crm_contract', row.id, { status: 'in_approval' });
  }
  return row;
};

const stored = async (id: string): Promise<Rec> => (await verify.rows('crm_contract', { id }))[0]!;

/** A REST call as `who`: the HTTP status and the parsed body. */
const rest = async (who: Person, method: string, path: string, body?: unknown): Promise<{ status: number; body: Rec }> => {
  const res = await verify.apiAs(who.token, method, path, body);
  const text = await res.text();
  let parsed: Rec = {};
  try { parsed = JSON.parse(text); } catch { parsed = { raw: text }; }
  return { status: res.status, body: parsed };
};

const patch = (who: Person, id: string, body: Rec) => rest(who, 'PATCH', `/data/crm_contract/${id}`, body);

/** Moves the table does not hold: reviving either end state, going back from Activated, skipping approval. */
const REFUSED = [
  ['expired', 'activated'],
  ['terminated', 'activated'],
  ['activated', 'draft'],
  ['draft', 'activated'],
] as const;

/** The administrator's Set Status write: the move and its reason. */
const setStatus = (id: string, status: string) =>
  patch(people.admin, id, { status, status_change_reason: `Set to ${status} in test ${++k}.` });

describe('the rule is the contract lifecycle’s hold (#2192)', () => {
  it('blocks, over status, and names every status but In Approval an initial state', () => {
    expect(rule, 'contract_status_progression is not declared on crm_contract').toBeTruthy();
    expect({ type: rule.type, field: rule.field, severity: rule.severity })
      .toEqual({ type: 'state_machine', field: 'status', severity: 'error' });
    // The whole option list, read off the field: a status left out is one an import can no longer land in.
    const statuses = (Contract.fields.status as Rec).options.map((o: Rec) => o.value);
    expect([...rule.initialStates].sort()).toEqual(statuses.filter((s: string) => s !== 'in_approval').sort());
  });

  it('refuses each probed move by its own table — the precondition for the cases below', () => {
    // A case here that the table allowed would pass below for the wrong reason.
    for (const [from, to] of REFUSED) expect(rule.transitions[from], `${from} → ${to}`).not.toContain(to);
  });
});

describe('a move outside the table is refused, and the contract keeps its status (#2192)', () => {
  it.each(REFUSED)('the admin, with Set Status: %s → %s through REST PATCH', async (from, to) => {
    const contract = await contractAt(from);
    const res = await setStatus(contract.id, to);
    expect({ status: res.status, code: res.body.code }).toEqual({ status: 400, code: 'VALIDATION_FAILED' });
    expect(res.body.fields).toEqual([expect.objectContaining({
      field: 'status', code: 'invalid_transition', message: rule.message, constraint: { from, to },
    })]);
    expect((await stored(contract.id)).status).toBe(from);
  });

  it.each(REFUSED)('a sales manager: %s → %s is refused before the table, as no button\'s move (#3086)', async (from, to) => {
    const contract = await contractAt(from);
    const res = await patch(people.manager, contract.id, { status: to });
    expect({ status: res.status, code: res.body.code }).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect((await stored(contract.id)).status).toBe(from);
  });

  it('expired → activated through the engine write door, with Set Status\'s reason', async () => {
    const contract = await contractAt('expired');
    const err = await verify.hooks.run('crm_contract', 'update', {
      id: contract.id, status: 'activated', status_change_reason: 'Revive it.',
    }, { as: people.admin.token }).then(() => null, (e: Rec) => e);
    expect({ name: err?.name, code: err?.code, message: err?.message })
      .toEqual({ name: 'ValidationError', code: 'VALIDATION_FAILED', message: rule.message });
    expect((await stored(contract.id)).status).toBe('expired');
  });
});

describe('every move inside the table saves (#2192, #3086)', () => {
  it('a sales manager makes the buttons\' moves', async () => {
    for (const [from, to] of [['draft', 'terminated'], ['pending_signature', 'draft'], ['pending_signature', 'terminated'],
      ['pending_signature', 'activated']] as const) {
      const contract = await contractAt(from);
      // Terminate carries its reason (hotcrm#3279).
      const res = await patch(people.manager, contract.id, { status: to, ...(to === 'terminated' ? { termination_reason: 'Called off.' } : {}) });
      expect({ from, to, status: res.status }).toEqual({ from, to, status: 200 });
      expect((await stored(contract.id)).status).toBe(to);
    }
  });

  it('the admin makes the others with Set Status', async () => {
    for (const [from, to] of [['in_approval', 'draft'], ['in_approval', 'pending_signature'], ['in_approval', 'terminated'],
      ['activated', 'expired'], ['activated', 'terminated']] as const) {
      const contract = await contractAt(from);
      const res = await setStatus(contract.id, to);
      expect({ from, to, status: res.status }).toEqual({ from, to, status: 200 });
      expect((await stored(contract.id)).status).toBe(to);
    }
  });
});

describe('an edit that leaves the status as stored still saves on an ended contract (#2192)', () => {
  it.each((['admin', 'manager'] as const).flatMap((key) => (['expired', 'terminated'] as const).map((s) => [key, s] as const)))(
    '%s edits a %s contract, with and without the status re-sent',
    async (key, status) => {
      const contract = await contractAt(status);
      // The name, not a term: an Expired contract keeps its terms locked
      // (hotcrm#3220, `contract-activated-locks.test.ts`).
      const plain = await patch(people[key], contract.id, { name: 'Archived copy filed with legal' });
      expect(plain.status).toBe(200);
      const resent = await patch(people[key], contract.id, { status, description: 'Closed out.' });
      expect(resent.status).toBe(200);
      const row = await stored(contract.id);
      expect({ status: row.status, name: row.name, description: row.description })
        .toEqual({ status, name: 'Archived copy filed with legal', description: 'Closed out.' });
    },
  );
});

describe('a create is not judged by the table (#2192); a person who is not an administrator creates a Draft (#3086)', () => {
  const create = async (who: Person, status: string) => {
    const n = ++k;
    const [account] = await verify.seed('crm_account', [{ name: `Imported Works ${n}`, owner_id: people.manager.id }]);
    const [contact] = await verify.seed('crm_contact', [{
      first_name: 'Ivo', last_name: `Import ${n}`, email: `ivo${n}@contract-terminal-states.test`,
      crm_account: account!.id, owner_id: people.manager.id,
    }]);
    const res = await rest(who, 'POST', '/data/crm_contract', {
      crm_account: account!.id, crm_contact: contact!.id, status, contract_type: 'subscription',
      contract_value: 1_000, name: 'Fixture Contract', contract_term_months: 12, start_date: '2025-01-01', end_date: '2026-01-01',
    });
    return { res, contact: contact! };
  };

  it('the admin imports a contract straight into Expired', async () => {
    const { res, contact } = await create(people.admin, 'expired');
    expect(res.status).toBe(201);
    const [row] = await verify.rows('crm_contract', { crm_contact: contact.id });
    expect(row?.status).toBe('expired');
  });

  it('a sales manager cannot', async () => {
    const { res, contact } = await create(people.manager, 'expired');
    expect({ status: res.status, code: res.body.code }).toEqual({ status: 403, code: 'FORBIDDEN' });
    expect(await verify.rows('crm_contract', { crm_contact: contact.id })).toEqual([]);
  });
});
