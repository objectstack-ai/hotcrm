// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PermissionEvaluator } from '@objectstack/plugin-security';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { signUpPerson, ensureProbePackage, PROBE_PACKAGE } from './helpers/verify-stack';
import { defineStack, PLATFORM_CAPABILITY_PROVIDERS } from '@objectstack/spec';
import artifact from '../objectstack.config';
import stack from './helpers/composed-stack';

/**
 * The READ half of the hierarchy-scope edition boundary (#1378) — the
 * counterpart of `test/contract-write-depth.test.ts`.
 *
 * ### What this file states
 *
 * On the community edition a hierarchy-valued `readScope` resolves
 * **owner-only**: the depth is computed exactly as declared, and then
 * `SharingService.resolveOwnerScopeIds` fails CLOSED to the caller alone
 * because the `hierarchy-scope-resolver` service ships only in
 * `@objectstack/security-enterprise`, which this repo does not depend on.
 *
 * That is the same boundary `contract-write-depth.test.ts` pins for `writeScope`
 * on `crm_contract`. The write half could pin it through the app's own
 * declaration, because the app authors one (`sales_manager.crm_contract.
 * writeScope = 'own_and_reports'`). The read half has no such declaration and
 * — per the #1378 ruling of 2026-09-08 — deliberately gains none, so the grants
 * below are **throwaway permission sets created inside this test**. No profile
 * is touched by this file, and none may be to satisfy it.
 *
 * ### Why the app authors no hierarchy `readScope` — the amendment, measured
 *
 * The 2026-08-31 ruling on #1378 named an action: give `sales_manager` a
 * `crm_opportunity.readScope` of `own_and_reports`. It was measured **inert**
 * and the ruling was amended on 2026-09-08. The mechanism is asserted in
 * `a hierarchy readScope beside viewAllRecords: true is never consulted` below,
 * and it is this: `PermissionEvaluator.getEffectiveScope` short-circuits to
 * `'org'` on `viewAllRecords || modifyAllRecords` (`@objectstack/plugin-security`
 * 17.3.0, `dist/index.mjs:1996`) one line BEFORE it reads `op.readScope`
 * (`dist/index.mjs:1998`) — and that line 1998 is the only runtime read of
 * `op.readScope` in any installed `@objectstack` package. `sales_manager` holds
 * `viewAllRecords: true` on `crm_opportunity`, so a `readScope` written there
 * would be stored, reported by a capability census as coverage, and never once
 * consulted. The platform accepts it with no diagnostic; that trap is filed
 * upstream as objectstack-ai/objectstack#16870 and is not compensated for here.
 *
 * ### ⭐ What would make this test WRONG — it is built to be falsifiable
 *
 * A pin that merely asserted "owner-only" would pass on any engine and prove
 * nothing. Every case below is arranged so the PRESENCE of the enterprise
 * resolver flips it:
 *
 *  1. **An enterprise-edition rig** — install `@objectstack/security-enterprise`
 *     and let it register `hierarchy-scope-resolver`. Then
 *     `resolveOwnerScopeIds` returns the manager's report chain,
 *     `buildReadFilter` widens `owner_id IN (…)`, and the hierarchy probe reads
 *     **two** deals instead of one. Cases `no hierarchy-scope resolver is
 *     registered`, `the manager reads only their OWN deal` and `own_and_reports
 *     conveys nothing beyond the own baseline` all go red together. This is the
 *     reversal path the ruling names, and it is the correct way for this file
 *     to fail: the pin is then obsolete and should be rewritten for the
 *     enterprise reality, not deleted.
 *  2. **The platform moving hierarchy resolution into the open edition** — the
 *     capability-registry case notices, read off the platform's own vocabulary
 *     rather than off this app's beliefs.
 *  3. **`resolveOwnerScopeIds` ceasing to fail closed** — if a hierarchy scope
 *     ever widened with no resolver installed, the hierarchy probe would see
 *     the report's deal here. That is a security regression to report upstream,
 *     ⛔ not a stale expectation to relax.
 *  4. **`crm_opportunity` losing `sharingModel: 'private'` or its owner field** —
 *     `buildReadFilter` abstains on both, every probe would see all five deals,
 *     and the subject of this pin would have moved out from under it.
 *
 * **Since @objectstack 18.2.0** (objectstack#26305) case 1's arm can no longer
 * be built here: the metadata door refuses to publish a hierarchy grant on a
 * runtime with no hierarchy resolver. The boundary is the same, stated earlier,
 * so the open-edition block asserts that refusal, and the baseline and org-wide
 * arms keep measuring what a non-bypass grant reads. Installing the enterprise
 * resolver still turns this file red, at the refusal case.
 *
 * The fixtures are wired so that none of those can be confused with missing
 * data: the report's `manager_id` really points at the hierarchy probe's
 * manager (asserted by read-back), so the one row it sees is a statement about
 * the absent resolver and not about an unwired chain.
 */

type AnyRec = Record<string, any>;

process.env.OS_REGISTRY_LOG ??= 'silent';


/** ADR-0057 hierarchy scopes — the values that need the enterprise resolver. */
const HIERARCHY_SCOPES = new Set(['unit', 'unit_and_below', 'own_and_reports']);

/**
 * The three throwaway grants. They exist only as permission sets this test
 * saves through the metadata door; ⛔ none of them is authored in `src/profiles/`, and the
 * #1378 ruling forbids adding one there. Each differs from the next in exactly
 * one field, so a difference in what their holders can read is attributable.
 */
const PROBE_GRANTS = {
  // THE subject: the depth the app would declare if a hierarchy read were
  // authorable here.
  probe_read_hierarchy: {
    allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false,
    viewAllRecords: false, modifyAllRecords: false,
    readScope: 'own_and_reports' as const,
  },
  // The `own` baseline, for the comparison that gives the pin its edge: unset
  // `readScope` is `own` (`getEffectiveScope`'s documented default).
  probe_read_owner_only: {
    allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false,
    viewAllRecords: false, modifyAllRecords: false,
  },
  // The control that shows narrowing is DETECTABLE by this harness: the same
  // rig, one bit different, sees every seeded row.
  probe_read_org_wide: {
    allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false,
    viewAllRecords: true, modifyAllRecords: false,
  },
} as const;

let verify: VerifyStack;
const id: Record<string, string> = {};
const ctx: Record<string, AnyRec> = {};
const token: Record<string, string> = {};
/** The five deals this fixture writes — the population every arm reports on. */
const deals = new Set<string>();
/** The metadata door's answer to the hierarchy grant (it is not saved). */
let hierarchyRefusal: { status: number; body: AnyRec };
let admin: string;

/** A system write — the fixture's setup channel (the handle's `seed` door). */
const insert = async (object: string, doc: AnyRec): Promise<string> => {
  const [row] = await verify.seed(object, [doc]);
  return String(row?.id);
};

/**
 * Deal NAMES the given principal can read, sorted — the unit every arm reports
 * in. Read as that person through the handle, over THIS fixture's deals: the
 * boot replays the app's seed opportunities too, and the org-wide control reads
 * those as well, which says nothing about the arms.
 */
const dealsVisibleTo = async (as: string): Promise<string[]> => {
  const rows = await verify.rows('crm_opportunity', {}, { as });
  return rows.filter((r) => deals.has(String(r.id))).map((r) => String(r.name)).sort();
};

// ── the vocabulary, and why no profile declares this ────────────────────
// Static: these need no kernel, so a change in the platform's edition
// vocabulary is reported as itself rather than as a puzzling row count.

describe('the hierarchy READ capability in the platform vocabulary (#1378)', () => {
  it('hierarchy-security is an ENTERPRISE capability, provided by one package', () => {
    // Read off the platform's own registry. If ObjectStack ever moves the
    // resolver into the open edition, this is the case that notices — and the
    // whole premise of this file changes with it.
    const provider = (PLATFORM_CAPABILITY_PROVIDERS as AnyRec)['hierarchy-security'];
    expect(provider?.edition).toBe('enterprise');
    expect(provider?.package).toBe('@objectstack/security-enterprise');
  });

  it('the app requires the capability and authors NO hierarchy read scope', () => {
    // Both halves of the #1378 ruling, as one assertion:
    //   ⛔ nothing is removed from `requires[]` (the 2026-08-31 refusal stands);
    //   ⛔ no hierarchy `readScope` is declared in any profile.
    // The second is why the grants in this file are throwaways. If a future
    // card authors a hierarchy read scope for real, this case is where it
    // announces itself, and this file is the argument it has to answer:
    // measure the grant first — beside `viewAllRecords: true` the key is never
    // read (next case), and without the enterprise resolver it never widens
    // (the runtime block below).
    expect((stack as AnyRec).requires).toContain('hierarchy-security');

    const authoredReads: string[] = [];
    const authoredWrites: string[] = [];
    for (const ps of ((stack as AnyRec).permissions ?? []) as AnyRec[]) {
      for (const [objName, grant] of Object.entries((ps.objects ?? {}) as Record<string, AnyRec>)) {
        if (HIERARCHY_SCOPES.has(grant?.readScope)) authoredReads.push(`${ps.name}.${objName}`);
        if (HIERARCHY_SCOPES.has(grant?.writeScope)) authoredWrites.push(`${ps.name}.${objName}`);
      }
    }
    expect(authoredReads, 'no profile may declare a hierarchy readScope (#1378 ruling)').toEqual([]);
    // The write half was `sales_manager.crm_contract` (#880) until #549 made
    // `crm_contract` controlled_by_parent, where a scope is inert; the app now
    // authors NO hierarchy scope and `contract-write-depth.test.ts` pins that.
    // `requires` keeps the token regardless (the #1378 refusal above).
    expect(authoredWrites).toEqual([]);
  });

  it('a hierarchy readScope beside viewAllRecords: true would never be consulted', () => {
    // ⭐ THE MEASUREMENT THAT AMENDED THE 2026-08-31 RULING. `getEffectiveScope`
    // returns 'org' on `viewAllRecords || modifyAllRecords` BEFORE it reads
    // `readScope` (@objectstack/plugin-security 17.3.0, dist/index.mjs:1996 vs
    // :1998), so on the grant the earlier ruling named the key is inert: stored,
    // counted by a capability census as coverage, never once read.
    const evaluator = new PermissionEvaluator() as AnyRec;
    const salesManager = ((stack as AnyRec).permissions as AnyRec[])
      .find((p) => p.name === 'sales_manager') as AnyRec;
    expect(salesManager?.objects?.crm_opportunity?.viewAllRecords, 'the premise of this case')
      .toBe(true);

    const today = evaluator.getEffectiveScope(
      'read', 'crm_opportunity', [salesManager], { isPrivate: true },
    );
    // The counterfactual the ruling refused, spliced in HERE rather than in the
    // profile — this is what "measured inert" means, kept reproducible.
    const withReadScope = {
      ...salesManager,
      objects: {
        ...salesManager.objects,
        crm_opportunity: { ...salesManager.objects.crm_opportunity, readScope: 'own_and_reports' },
      },
    };
    const ruled = evaluator.getEffectiveScope(
      'read', 'crm_opportunity', [withReadScope], { isPrivate: true },
    );
    expect(today).toBe('org');
    expect(ruled, 'adding the readScope changes nothing — it is short-circuited').toBe('org');

    // And the same key IS read the moment the bypass is off — so the case above
    // is about the short-circuit, not about `readScope` being ignored outright.
    const narrowed = evaluator.getEffectiveScope(
      'read', 'crm_opportunity',
      [{ name: 'probe', objects: { crm_opportunity: PROBE_GRANTS.probe_read_hierarchy } }],
      { isPrivate: true },
    );
    expect(narrowed).toBe('own_and_reports');
  });
});

describe('the spec gate accepts a hierarchy readScope only when the capability is declared (#1378)', () => {
  // `defineStack` THROWS on a hierarchy scope with no capability declared —
  // pinned for `readScope` as `contract-write-depth.test.ts` pins it for
  // `writeScope`, so the `requires` line cannot be deleted as "unused" without
  // a red test naming exactly why it exists.
  const minimal = (requires: string[]) => ({
    manifest: {
      id: 'app.objectstack.hierarchy-read-gate-probe',
      namespace: 'probe',
      version: '1.0.0',
      type: 'app' as const,
      name: 'Hierarchy Read Gate Probe',
      engines: { protocol: '^17.0.0-rc.6' },
    },
    requires,
    objects: [],
    permissions: [
      {
        name: 'probe_reader',
        label: 'Probe Reader',
        objects: { crm_opportunity: { ...PROBE_GRANTS.probe_read_hierarchy } },
      },
    ],
  });

  it('accepts a readScope of own_and_reports when hierarchy-security is declared', () => {
    expect(() => defineStack(minimal(['hierarchy-security']) as never)).not.toThrow();
  });

  it('refuses it when it is not — naming the package AND the fail-closed behaviour', () => {
    let thrown: Error | undefined;
    try {
      defineStack(minimal([]) as never);
    } catch (err) {
      thrown = err as Error;
    }
    expect(thrown, 'the gate must refuse an undeclared hierarchy read scope').toBeDefined();
    expect(thrown?.message).toContain('hierarchy-scope capability validation failed');
    expect(thrown?.message).toContain("readScope='own_and_reports'");
    expect(thrown?.message).toContain('@objectstack/security-enterprise');
    // ⭐ The platform's own diagnostic states the behaviour this file then
    // measures for real, two describe blocks down. The pin and the platform
    // say the same sentence, and the runtime block is what proves it true here.
    expect(thrown?.message).toContain('fail closed to owner-only');
  });
});

// ── what a hierarchy readScope resolves to on THIS edition ──────────────

beforeAll(async () => {
  // The platform's boot — `@objectstack/verify`'s `bootStack` over the shipped
  // artifact (objectql, auth and its `tenancy` service, security with the app's
  // own default profile, sharing) — on the SQL in-memory datasource. Through 17.7.0 this file measured on
  // `driver-memory`; on 18.0.0-next.0 that driver refuses every tenant-scoped
  // call, and the boot now creates the Default Organization (ADR-0131 D3), so
  // `@objectstack/verify` 34dba5a moves such a leg to the SQL driver.
  //
  // NB: no `hierarchy-scope-resolver` is registered — that service ships in
  // `@objectstack/security-enterprise`, which this repo does not depend on.
  // That absence is the whole subject of this file.
  verify = await bootStack(artifact);

  // The throwaway permission sets, saved through the metadata door at boot.
  // ⛔ Nothing here is authored in `src/profiles/`; #1378 rules that no profile
  // may gain a hierarchy readScope, and this file must not become the reason
  // one does. Through 18.0.0-next.0 they were `sys_permission_set` DATA rows;
  // 18.0.0-next.1 retires that object (objectstack 66949b7, ADR-0131 D3) and
  // names `PUT /api/v1/meta/permission/:name` as its replacement.
  //
  // Since @objectstack 18.2.0 (objectstack#26305) that door refuses the
  // hierarchy grant on a runtime that mounts no hierarchy resolver, so
  // `probe_read_hierarchy` is the one set NOT saved: its refusal is kept here
  // and is what the open-edition block below asserts.
  admin = await verify.signIn();
  // Since 19.0.0-next.5 (objectstack#39386) a new set is saved into a named,
  // installed, writable package: the throwaway package of the test helpers.
  await ensureProbePackage(verify, admin);
  for (const [name, grant] of Object.entries(PROBE_GRANTS)) {
    const res = await verify.apiAs(admin, 'PUT', `/meta/permission/${name}?package=${PROBE_PACKAGE}`, {
      name,
      label: `#1378 probe — ${name}`,
      description: 'Throwaway grant created by test/hierarchy-read-depth.test.ts. Not an app profile.',
      objects: { crm_opportunity: grant },
    });
    if (name === 'probe_read_hierarchy') {
      hierarchyRefusal = { status: res.status, body: await res.json() as AnyRec };
      continue;
    }
    expect(res.status, `saving the throwaway set ${name}: ${await res.clone().text()}`).toBeLessThan(300);
  }

  // Three managers, one per throwaway grant, so the three arms differ ONLY in
  // the grant and never in who is reading or in how the rows are owned. Fresh
  // sign-ups are plain members — the stack's first user is its own platform
  // admin, so nobody below inherits that bypass.
  const managers = {
    mgrOwn: ['own@hierarchy-read.test', 'Baseline Manager', 'probe_read_owner_only', 'own'],
    mgrOrg: ['org@hierarchy-read.test', 'Org-wide Manager', 'probe_read_org_wide', 'org'],
  } as const;
  for (const [key, [email, name, set, arm]] of Object.entries(managers)) {
    const person = await signUpPerson(verify, email, { name, permissionSets: [set] });
    id[key] = person.id;
    token[arm] = person.token;
  }
  // The hierarchy manager's set cannot be published (above), so they are a
  // plain row: their deal and their report's deal stay in the population the
  // other arms are measured against.
  id.mgrHier = await insert('sys_user', { name: 'Hierarchy Manager', email: 'hier@hierarchy-read.test' });
  // One direct report each. `manager_id` is the chain `own_and_reports` is
  // defined over (`@objectstack/spec`: "me + my sys_user.manager_id report
  // chain"), and it is wired for real so that owner-only below is a reading of
  // the ABSENT RESOLVER rather than of absent data.
  id.repHier = await insert('sys_user', {
    name: 'Hierarchy Report', email: 'hier-rep@hierarchy-read.test', manager_id: id.mgrHier,
  });
  id.repOwn = await insert('sys_user', {
    name: 'Baseline Report', email: 'own-rep@hierarchy-read.test', manager_id: id.mgrOwn,
  });
  id.outsider = await insert('sys_user', { name: 'Outsider', email: 'out@hierarchy-read.test' });

  const account = await insert('crm_account', {
    name: 'Depth Co', type: 'customer', is_active: true, owner_id: id.mgrHier,
    billing_address: { country: 'US' },
  });

  const deal = (name: string, owner: string) => ({
    name, crm_account: account, owner_id: owner, stage: 'negotiation',
    amount: 1000, close_date: '2026-12-01', is_private: false,
  });
  // Five deals. Each manager owns one, two of them have a report who owns one,
  // and one belongs to nobody in any chain.
  for (const [name, owner] of [
    ['Hierarchy manager deal', id.mgrHier],
    ['Hierarchy REPORT deal', id.repHier],
    ['Baseline manager deal', id.mgrOwn],
    ['Baseline REPORT deal', id.repOwn],
    ['Outsider deal', id.outsider],
  ] as const) {
    deals.add(await insert('crm_opportunity', deal(name, owner)));
  }

  for (const arm of ['own', 'org']) ctx[arm] = await verify.contextFor(token[arm]) as AnyRec;
}, 120_000);

afterAll(async () => {
  await verify?.stop();
});

describe('the harness enforces (negative controls)', () => {
  it('no hierarchy-scope resolver is registered — this IS the open edition', () => {
    // The premise of every assertion below. Stated explicitly so a failure here
    // reads as "the edition changed" rather than surfacing as a puzzling row
    // count two cases later.
    let resolver: unknown = null;
    try {
      resolver = verify.kernel.getService('hierarchy-scope-resolver');
    } catch {
      resolver = null;
    }
    expect(resolver ?? null).toBeNull();
  });

  it('each probe principal holds exactly its throwaway set and no admin bypass', () => {
    const held: Record<string, string> = {
      own: 'probe_read_owner_only', org: 'probe_read_org_wide',
    };
    for (const [arm, setName] of Object.entries(held)) {
      const c = ctx[arm];
      expect(c.permissions, `${arm} must hold its probe set`).toContain(setName);
      // ⛔ No app profile. If one of these principals ever picked up
      // `sales_manager`, its `viewAllRecords: true` would decide the read and
      // the arms would stop measuring their own grants.
      // The app's `isDefault` set (`crm_user`, #2231) is the exception, and it is
      // excused by what it is rather than by name: `objectstack serve` and this
      // boot hand it to every member as the baseline (ADR-0056 D7), so no
      // principal here can be without it. It reads `crm_opportunity` at
      // `readScope: 'own'` with no View All, a reach every arm below already
      // has, so it decides no read.
      const profiles = ((stack as AnyRec).permissions as AnyRec[]).filter((p) => p.isDefault !== true);
      for (const profile of profiles.map((p) => p.name)) {
        expect(c.permissions, `${arm} must not hold the app profile ${profile}`)
          .not.toContain(profile);
      }
      // The resolver's admin verdict is the context's `posture`.
      expect(c.posture, `${arm} must not be a platform admin`).toBe('MEMBER');
    }
  });

  it('the manager chain is really wired — owner-only here is NOT missing data', async () => {
    // ⭐ The case that makes the pin a statement about the EDITION. If this ever
    // fails, the one row the hierarchy arm reads would be explained by an
    // unwired chain and the pin below would prove nothing.
    const rows = await verify.rows('sys_user', { id: { $in: [id.repHier, id.repOwn] } });
    const managerOf = Object.fromEntries(rows.map((r) => [String(r.id), String(r.manager_id ?? '')]));
    expect(managerOf[id.repHier], "the hierarchy report's manager_id must be the hierarchy manager")
      .toBe(id.mgrHier);
    expect(managerOf[id.repOwn]).toBe(id.mgrOwn);
  });

  it('all five deals exist and are owned as claimed', async () => {
    const rows = (await verify.rows('crm_opportunity')).filter((r) => deals.has(String(r.id)));
    expect(rows.map((r) => String(r.name)).sort()).toEqual([
      'Baseline REPORT deal', 'Baseline manager deal', 'Hierarchy REPORT deal',
      'Hierarchy manager deal', 'Outsider deal',
    ]);
    const ownerOf = Object.fromEntries(rows.map((r) => [String(r.name), String(r.owner_id)]));
    expect(ownerOf['Hierarchy manager deal']).toBe(id.mgrHier);
    expect(ownerOf['Hierarchy REPORT deal']).toBe(id.repHier);
  });

  it('narrowing is DETECTABLE: the org-wide arm reads every seeded deal', async () => {
    // ⭐ THE CONTROL. One bit apart from the baseline arm (`viewAllRecords`),
    // this principal reads all five. So a one-row result below is a real
    // narrowing measured by a working harness, ⛔ not a rig that returns
    // nothing for everyone.
    expect(await dealsVisibleTo(token.org)).toEqual([
      'Baseline REPORT deal', 'Baseline manager deal', 'Hierarchy REPORT deal',
      'Hierarchy manager deal', 'Outsider deal',
    ]);
  });
});

describe('open edition: a hierarchy readScope is refused at publish (#1378)', () => {
  it('the DEPTH resolves exactly as declared — the loss is further down', () => {
    // Not the depth computation: `getEffectiveScope` hands back
    // `own_and_reports` for this grant, faithfully. What cannot happen on this
    // edition is turning that depth into an owner-id SET, which is
    // `SharingService.resolveOwnerScopeIds` (@objectstack/plugin-sharing 17.3.0,
    // dist/index.mjs:3062) — `if (!resolver) return [me]` at :3066.
    const evaluator = new PermissionEvaluator() as AnyRec;
    const scope = evaluator.getEffectiveScope(
      'read', 'crm_opportunity',
      [{ name: 'probe_read_hierarchy', objects: { crm_opportunity: PROBE_GRANTS.probe_read_hierarchy } }],
      { isPrivate: true },
    );
    expect(scope).toBe('own_and_reports');
  });

  it('the metadata door refuses to publish the hierarchy grant here', () => {
    // ⚠️ EDITION BOUNDARY. Through 18.1.0 this grant saved, and its holder then
    // read only their OWN deal: resolving `own_and_reports` into owners needs
    // the enterprise `hierarchy-scope-resolver`, absent here, so
    // `resolveOwnerScopeIds` returned the caller alone. Since 18.2.0
    // (objectstack#26305) the same boundary is stated before anyone can hold
    // the grant: a runtime with no hierarchy resolver refuses to publish it,
    // naming the capability it lacks and the key it refuses.
    //
    // ⭐ THIS IS THE CASE THAT FLIPS. Install
    // `@objectstack/security-enterprise` and the set saves; rewrite this file
    // for the enterprise reality then, ⛔ do not relax it.
    expect(hierarchyRefusal.status).toBe(422);
    expect(hierarchyRefusal.body.code).toBe('INVALID_METADATA');
    expect(hierarchyRefusal.body.issues).toEqual([
      expect.objectContaining({
        severity: 'error',
        rule: 'hierarchy-scope-capability-required',
        path: 'permissions.probe_read_hierarchy.objects.crm_opportunity.readScope',
      }),
    ]);
  });

  it('so no one can hold own_and_reports here: the refused set is not served', async () => {
    // The refusal is total, not a warning beside a stored set: the stack serves
    // no permission set of that name, so no member can be assigned it
    // (`signUpPerson` refuses an unserved set by name) and the baseline arm's
    // owner-only read is the most a non-bypass grant conveys on this edition.
    expect(verify.metadata.items<{ name?: string }>('permission').map((p) => p.name))
      .not.toContain('probe_read_hierarchy');
    expect(await dealsVisibleTo(token.own)).toEqual(['Baseline manager deal']);
  });

  it('the depth does not leak sideways — no arm reads the outsider deal', async () => {
    // Owner-only is a floor as well as a ceiling here: a rig that had simply
    // broken sharing open would show up as the outsider's deal appearing in a
    // narrowed arm.
    expect(await dealsVisibleTo(token.own)).not.toContain('Outsider deal');
  });
});
