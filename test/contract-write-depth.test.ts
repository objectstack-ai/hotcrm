// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { signUpPerson, type Person } from './helpers/verify-stack';
import { defineStack, PLATFORM_CAPABILITY_PROVIDERS } from '@objectstack/spec';
import artifact from '../objectstack.config';
import stack from './helpers/composed-stack';

/**
 * A Sales Manager's WRITE reach on `crm_contract` — the declaration, and what it
 * resolves to on THIS edition (#880, re-taken for #549).
 *
 * ### What was broken (#880)
 *
 * `sales_manager` has held `allowEdit: true` on `crm_contract` since the app
 * shipped, and every contract that matters answered **403** anyway. The object
 * gate is only the first of two doors: `crm_contract` was `sharingModel:
 * 'private'` with an owner field, so `plugin-sharing`'s write gate then asked
 * whether the record's owner fell inside the caller's write DEPTH — `own` by
 * default — and the manager could edit only contracts they had created
 * themselves. That is precisely the wrong half: `quote_accepted_contract_draft`
 * (a hook until hotcrm#2558, now `src/revenue/flows/quote-accepted-contract-draft.flow.ts`,
 * and the order's Draft Contract after it) copies the source's `owner_id`
 * onto the contract it drafts, so the most common contract in the app hangs
 * under the **rep** who closed the deal.
 *
 * #880 answered with `writeScope: 'own_and_reports'`, an ADR-0057 HIERARCHY
 * scope that, through 19.0, only the enterprise `hierarchy-scope-resolver` resolved — so on
 * the open edition (this suite) the manager was still refused, and this file
 * pinned that 403 as an edition boundary.
 *
 * ### What this file pins now (hotcrm#3069 part C)
 *
 * A contract is `private` again: its own owner's, and its owner's company's.
 * The manager reaches it by the record scope Own Company on both bits
 * (`readScope` and `writeScope: 'company'`), not through the account and not
 * by Modify All, so the #880 workflow works on every edition, as it has since
 * #549. What changed is the REP: the account they own no longer opens a
 * contract on it that somebody else owns.
 *
 * ### What it pinned from #549 until then
 *
 * From #549 `crm_contract` was `controlled_by_parent` under `crm_account`
 * (ruling 2026-08-31). The second door was no longer "is the owner inside your
 * write depth" but "can you EDIT the account" — and `sales_manager` held
 * `modifyAllRecords: true` on `crm_account`, so a manager edited every
 * contract, on every edition, and the #880 workflow worked without a hierarchy
 * resolver. The `own_and_reports` scope was INERT on a parent-derived object
 * and is not declared. `requires:
 * ['hierarchy-security']` stays declared — the 2026-08-31 #1378 refusal to
 * remove it stands, pinned by `test/hierarchy-read-depth.test.ts`.
 *
 * ### How to read a failure here
 *
 * - The DECLARATION cases going red means a hierarchy scope crept back onto
 *   the grant or the object-level bits moved.
 * - The manager's edit going red means the company scope stopped resolving or
 *   left the grant: the #880 defect is back.
 * - The controls going red means the scope has been confused with the
 *   Modify All Data bypass on the CONTRACT, which the grant must not become.
 */

type AnyRec = Record<string, any>;

process.env.OS_REGISTRY_LOG ??= 'silent';


/** ADR-0057 hierarchy scopes — the values a hierarchy resolver turns into owners. */
const HIERARCHY_SCOPES = new Set(['unit', 'unit_and_below', 'own_and_reports']);

let verify: VerifyStack;
const id: Record<string, string> = {};
let mgr: Person;
let rep: Person;
let mgrCtx: AnyRec;
let repCtx: AnyRec;

/** A system write — the fixture's setup channel (the handle's `seed` door). */
const insert = async (object: string, doc: AnyRec): Promise<string> => {
  const [row] = await verify.seed(object, [doc]);
  return String(row?.id);
};

/** Attempt a write as `who`; report the refusal verbatim rather than a boolean. */
const attempt = async (object: string, doc: AnyRec, who: Person) => {
  try {
    await verify.hooks.run(object, 'update', doc, { as: who.token });
    return { ok: true as const };
  } catch (err: unknown) {
    const e = err as AnyRec;
    return {
      ok: false as const,
      message: String(e?.message ?? ''),
      code: e?.code,
      status: e?.status ?? e?.statusCode,
      details: e?.details,
      developerMessage: e?.developerMessage,
    };
  }
};

// ── the declaration ─────────────────────────────────────────────────────
// Static, and deliberately first: these run without a kernel, so a dropped
// declaration is reported as itself rather than as a downstream permission
// oddity.

describe('the declaration (#880 → #549 → hotcrm#3069)', () => {
  const salesManager = ((stack as AnyRec).permissions as AnyRec[])
    .find((p) => p.name === 'sales_manager');
  const contract = ((stack as AnyRec).objects as AnyRec[]).find((o) => o.name === 'crm_contract');

  it('crm_contract is private, and still deleted with its crm_account, a required master-detail', () => {
    expect(contract?.sharingModel).toBe('private');
    expect(contract?.fields?.crm_account?.type).toBe('master_detail');
    expect(contract?.fields?.crm_account?.required).toBe(true);
  });

  it('sales_manager reads and changes the contracts of their company, by the record scope', () => {
    expect(salesManager?.objects?.crm_contract?.writeScope).toBe('company');
    expect(salesManager?.objects?.crm_contract?.readScope).toBe('company');
    expect(salesManager?.objects?.crm_contract?.allowEdit).toBe(true);
    // Not the super-user bypass — the bypass would also skip RLS, reach
    // ownerless rows and widen DELETE.
    expect(salesManager?.objects?.crm_contract?.modifyAllRecords).toBe(false);
    // Delete since hotcrm#3087, for a Draft never submitted alone: the hook
    // narrows it (`contract_delete_guard`), measured in the last block below.
    expect(salesManager?.objects?.crm_contract?.allowDelete).toBe(true);
  });

  it('the app authors no hierarchy scope anywhere, and still declares the capability', () => {
    // `own_and_reports` on crm_contract was the app's only hierarchy scope. The
    // sweep is kept so a second such grant added later is covered; the
    // `requires` line stays by the #1378 ruling (see hierarchy-read-depth).
    const authored: string[] = [];
    for (const ps of ((stack as AnyRec).permissions ?? []) as AnyRec[]) {
      for (const [objName, grant] of Object.entries((ps.objects ?? {}) as Record<string, AnyRec>)) {
        for (const key of ['readScope', 'writeScope'] as const) {
          if (HIERARCHY_SCOPES.has(grant?.[key])) authored.push(`${ps.name}.${objName}.${key}`);
        }
      }
    }
    expect(authored).toEqual([]);
    expect((stack as AnyRec).requires).toContain('hierarchy-security');
  });

  it('hierarchy-security is a COMMUNITY capability in the platform vocabulary since 19.1', () => {
    // Through 19.0 it named `@objectstack/security-enterprise`; 19.1 moved the
    // resolver into record sharing (objectstack 0dd1b6e).
    const provider = (PLATFORM_CAPABILITY_PROVIDERS as AnyRec)['hierarchy-security'];
    expect(provider?.edition).toBe('open');
    expect(provider?.package).toBe('@objectstack/plugin-sharing');
  });
});

describe('the spec gate accepts a hierarchy write scope, the capability declared or not (#880)', () => {
  // Through 19.0 `defineStack` THREW on a hierarchy scope with no capability
  // declared, and this block asserted both directions. Since 19.1 (objectstack
  // 0dd1b6e) the depths are community and need no declaration; the `requires`
  // line stays by the #1378 ruling (the declaration block above).
  const minimal = (requires: string[]) => ({
    manifest: {
      id: 'app.objectstack.hierarchy-gate-probe',
      namespace: 'probe',
      version: '1.0.0',
      type: 'app' as const,
      name: 'Hierarchy Gate Probe',
      engines: { protocol: '^17.0.0-rc.6' },
    },
    requires,
    objects: [],
    permissions: [
      {
        name: 'probe_manager',
        label: 'Probe Manager',
        objects: {
          crm_contract: {
            allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false,
            viewAllRecords: true, modifyAllRecords: false,
            writeScope: 'own_and_reports' as const,
          },
        },
      },
    ],
  });

  it('accepts own_and_reports when hierarchy-security is declared', () => {
    expect(() => defineStack(minimal(['hierarchy-security']) as never)).not.toThrow();
  });

  it('accepts own_and_reports when it is not declared too (19.1)', () => {
    expect(() => defineStack(minimal([]) as never)).not.toThrow();
  });
});

// ── what it resolves to on THIS edition ─────────────────────────────────

beforeAll(async () => {
  // The platform's boot: `@objectstack/verify`'s `bootStack` over the shipped
  // artifact — objectql, auth (and its `tenancy` service), security with the
  // app's own default profile, sharing. On the SQL in-memory datasource — through 17.7.0
  // `driver-memory`, which on 18.0.0-next.0 refuses every tenant-scoped call
  // once the boot creates the Default Organization (ADR-0131 D3; `@objectstack/verify`
  // 34dba5a moves such a leg to the SQL driver).
  //
  // NB: no `hierarchy-scope-resolver` is registered — that service ships in
  // `@objectstack/security-enterprise`, which this repo does not depend on.
  // The manager's edit below must succeed WITHOUT it.
  verify = await bootStack(artifact);

  // Fresh sign-ups are plain members (the stack's first user is its own
  // platform admin), given exactly the standing the fixture names.
  mgr = await signUpPerson(verify, 'mgr@contract-depth.test', {
    name: 'Sales Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  rep = await signUpPerson(verify, 'rep@contract-depth.test', {
    name: 'Sales Rep', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  id.mgr = mgr.id;
  id.rep = rep.id;

  // The account is owned by the REP and shared to nobody: a JP prospect, so
  // neither territory rule nor `account_team_sharing` (active CUSTOMER
  // accounts → sales_manager) materialises a share. The manager reaches it
  // through `modifyAllRecords` on crm_account and nothing else.
  id.account = await insert('crm_account', {
    name: 'Depth Co', type: 'prospect', is_active: true, owner_id: id.rep,
    billing_address: { country: 'JP' },
  });
  id.contact = await insert('crm_contact', {
    first_name: 'Dana', last_name: 'Depth', email: 'dana@contract-depth.test',
    crm_account: id.account, owner_id: id.rep,
  });

  const contractOwnedBy = (owner: string) => ({
    crm_account: id.account, crm_contact: id.contact, owner_id: owner, status: 'draft',
    name: 'Fixture Contract', contract_term_months: 12, start_date: '2026-01-01', end_date: '2026-12-31',
    contract_value: 1000,
  });
  // THE record #880 is about: the shape `quote_accepted_contract_draft` drafts — owned by
  // the rep who closed the deal, not by the manager.
  id.repContract = await insert('crm_contract', contractOwnedBy(id.rep));
  id.mgrContract = await insert('crm_contract', contractOwnedBy(id.mgr));

  // A case: the manager holds `allowEdit: false` there.
  id.case = await insert('crm_case', {
    subject: 'Depth control', description: 'Negative control for #880.',
    crm_account: id.account, crm_contact: id.contact,
    owner_id: id.rep, status: 'new', priority: 'medium', origin: 'web',
  });

  mgrCtx = await verify.contextFor(mgr.token) as AnyRec;
  repCtx = await verify.contextFor(rep.token) as AnyRec;
}, 120_000);

afterAll(async () => {
  await verify?.stop();
});

describe('the harness enforces (negative controls)', () => {
  it('neither principal carries a platform-admin bypass', () => {
    expect(mgrCtx.permissions).toContain('sales_manager');
    expect(repCtx.permissions).toContain('sales_rep');
    for (const ctx of [mgrCtx, repCtx]) {
      expect(ctx.permissions).not.toContain('admin_full_access');
      // The resolver's admin verdict is the context's `posture`.
      expect(ctx.posture).toBe('MEMBER');
    }
  });

  it('the fixture contract really is owned by the rep, not the manager', async () => {
    const rows = await verify.rows('crm_contract', { id: id.repContract });
    expect(String(rows[0]?.owner_id)).toBe(id.rep);
    expect(String(rows[0]?.owner_id)).not.toBe(id.mgr);
  });

  it('a hierarchy-scope resolver is registered (19.1), and decides nothing here', () => {
    // Through 19.0 none was registered on this edition. Since 19.1 record
    // sharing brings it; the manager's edit below still does not depend on it,
    // because the app authors no hierarchy scope (the declaration block) and
    // the contract's write is the company scope's.
    let resolver: unknown = null;
    try {
      resolver = verify.kernel.getService('hierarchy-scope-resolver');
    } catch {
      resolver = null;
    }
    expect(resolver ?? null).not.toBeNull();
  });

  it('the account is shared to nobody — the manager reaches it by the company scope alone', async () => {
    const shares = await verify.rows('sys_record_share', { object_name: 'crm_account', record_id: id.account });
    expect(shares).toEqual([]);
  });
});

describe('open edition: a Sales Manager edits a REP-owned contract (#880)', () => {
  it('the manager changes the value of a contract standing in a rep’s name', async () => {
    // Before #549 this was refused (`own_and_reports` with no resolver fails
    // closed to owner-only). Now the scope asks whether the rep's company is
    // the manager's, and with one company it is everybody's.
    const r = await attempt('crm_contract', { id: id.repContract, contract_value: 2500 }, mgr);
    expect(r, `the manager was refused on a rep-owned contract: ${JSON.stringify(r)}`)
      .toEqual({ ok: true });
    const rows = await verify.rows('crm_contract', { id: id.repContract });
    expect(Number(rows[0]?.contract_value)).toBe(2500);
  });

  it('and terminates it — the act contracts.mdx describes', async () => {
    const r = await attempt('crm_contract', { id: id.repContract, status: 'terminated' }, mgr);
    expect(r).toEqual({ ok: true });
  });

  it('and still edits their OWN contract (positive control)', async () => {
    const r = await attempt('crm_contract', { id: id.mgrContract, contract_value: 1500 }, mgr);
    expect(r).toEqual({ ok: true });
  });

  it('the rep does not reach a Draft contract of somebody else on the account they own (hotcrm#3069)', async () => {
    // Until part C the account they own opened it. `allowEdit: true` on
    // crm_contract (#3087) is for their own Drafts, which the next case's
    // hook then holds them to.
    const r = await attempt('crm_contract', { id: id.mgrContract, contract_value: 1800 }, rep);
    expect(r).toMatchObject({ ok: false, code: 'RECORD_NOT_FOUND', status: 404 });
    await verify.seed('crm_contract', [{
      crm_account: id.account, crm_contact: id.contact, owner_id: id.rep, status: 'draft', name: 'Own Draft',
      contract_term_months: 12, start_date: '2026-01-01', end_date: '2026-12-31', contract_value: 1000,
    }]).then(([own]) => { id.ownDraft = String(own?.id); });
    expect(await attempt('crm_contract', { id: id.ownDraft, contract_value: 1800 }, rep), 'their own').toEqual({ ok: true });
  });

  it('the rep is refused a contract that is no longer a Draft — the hook, not the object gate', async () => {
    // `repContract` was terminated above. `contract_approval_status` holds a
    // rep's writes to Draft and Pending Signature (hotcrm#3087).
    const r = await attempt('crm_contract', { id: id.repContract, description: 'Rewritten by the rep' }, rep);
    expect(r.ok, 'a rep edited a terminated contract').toBe(false);
    expect(r.code).toBe('FORBIDDEN');
    expect(r.status).toBe(403);
  });
});

describe('what the grant deliberately does NOT convey', () => {
  it('DELETE stays refused on a contract that is no longer a Draft — the hook, not the Modify All Data bypass', async () => {
    // `allowDelete: true` since hotcrm#3087 is for a Draft never submitted;
    // `contract_delete_guard` refuses the rest to everyone but an
    // administrator. The scope widens which ROWS the caller reaches, never
    // past that rule.
    let refused = false;
    try {
      await verify.hooks.run('crm_contract', 'delete', { id: id.repContract }, { as: mgr.token });
    } catch {
      refused = true;
    }
    expect(refused, 'a Sales Manager must not be able to delete a terminated contract').toBe(true);
    const rows = await verify.rows('crm_contract', { id: id.repContract });
    expect(rows.length, 'the contract must still exist').toBe(1);
  });

  it('and a Draft never submitted is deleted (positive control, hotcrm#3087)', async () => {
    await verify.hooks.run('crm_contract', 'delete', { id: id.mgrContract }, { as: mgr.token });
    expect(await verify.rows('crm_contract', { id: id.mgrContract })).toEqual([]);
  });

  it('does not leak to another object — crm_case is still read-only for the manager', async () => {
    const r = await attempt('crm_case', { id: id.case, subject: 'Rewritten' }, mgr);
    expect(r.ok, `the manager edited a case: ${JSON.stringify(r)}`).toBe(false);
  });
});
