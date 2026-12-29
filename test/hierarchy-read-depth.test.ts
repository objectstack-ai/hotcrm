// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { PermissionEvaluator } from '@objectstack/plugin-security';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { signUpPerson, ensureProbePackage, PROBE_PACKAGE } from './helpers/verify-stack';
import { defineStack } from '@objectstack/spec';
import artifact from '../objectstack.config';
import stack from './helpers/composed-stack';

/**
 * A hierarchy `readScope` on this app's objects (#1378).
 *
 * ### What this file states
 *
 * `readScope: 'own_and_reports'` opens a person's own records and those of
 * their reports (`sys_user.manager_id`), and it does so on the community
 * edition. Through 19.0 it did not: the resolver shipped only in
 * `@objectstack/security-enterprise`, a publish without it was refused, and
 * this file pinned that boundary. 19.1 moved the three hierarchy depths into
 * the open platform and asks for no capability (objectstack#46337, #46470), so
 * the file now pins what they open.
 *
 * ### Why the app authors no hierarchy `readScope` — the amendment, measured
 *
 * The 2026-08-31 ruling on #1378 named an action: give `sales_manager` a
 * `crm_opportunity.readScope` of `own_and_reports`. It was measured **inert**
 * and the ruling was amended on 2026-09-08: `PermissionEvaluator.getEffectiveScope`
 * answers `'org'` on `viewAllRecords || modifyAllRecords` before it reads
 * `readScope`, and `sales_manager` held `viewAllRecords: true` there. Since
 * hotcrm#3069 it holds the record scope `company` instead, which is not a
 * hierarchy depth and reads wider than one. The case `a hierarchy readScope
 * beside viewAllRecords: true …` measures the first half. So the
 * grants below are **throwaway permission sets created inside this test**. No
 * profile is touched by this file, and none may be to satisfy it.
 *
 * The fixtures are wired so that a narrow answer cannot be missing data: each
 * report's `manager_id` really points at their manager (asserted by read-back),
 * and the baseline manager, who has a report too, reads one deal while the
 * hierarchy manager reads two.
 */

type AnyRec = Record<string, any>;

process.env.OS_REGISTRY_LOG ??= 'silent';


/** ADR-0057 hierarchy scopes. */
const HIERARCHY_SCOPES = new Set(['unit', 'unit_and_below', 'own_and_reports']);

/**
 * The three throwaway grants. They exist only as permission sets this test
 * saves through the metadata door; ⛔ none of them is authored in `src/profiles/`, and the
 * #1378 ruling forbids adding one there. Each differs from the next in exactly
 * one field, so a difference in what their holders can read is attributable.
 */
const PROBE_GRANTS = {
  // THE subject: the depth over the reporting line.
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
// Static: these need no kernel, so a change in the declaration is reported as
// itself rather than as a puzzling row count.

describe('the app authors no hierarchy read scope (#1378)', () => {
  it('the app requires the capability and authors NO hierarchy read scope', () => {
    // Both halves of the #1378 ruling, as one assertion:
    //   ⛔ nothing is removed from `requires[]` (the 2026-08-31 refusal stands);
    //   ⛔ no hierarchy `readScope` is declared in any profile.
    // The second is why the grants in this file are throwaways. If a future
    // card authors a hierarchy read scope for real, this case is where it
    // announces itself, and this file is the argument it has to answer:
    // measure the grant first — beside `viewAllRecords: true` the key is never
    // read (next case).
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
    const authored = ((stack as AnyRec).permissions as AnyRec[])
      .find((p) => p.name === 'sales_manager') as AnyRec;
    // The grant the ruling was measured on. Since hotcrm#3069 the profile holds
    // the record scope `company` here, so View All is spliced back in.
    expect(authored?.objects?.crm_opportunity?.readScope).toBe('company');
    const { readScope: _read, writeScope: _write, ...rest } = authored.objects.crm_opportunity as AnyRec;
    const salesManager = { ...authored, objects: { ...authored.objects, crm_opportunity: { ...rest, viewAllRecords: true } } };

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

describe('a hierarchy readScope needs no declared capability (#1378)', () => {
  it('defineStack accepts own_and_reports with and without hierarchy-security', () => {
    const minimal = (requires: string[]) => ({
      manifest: {
        id: 'app.objectstack.hierarchy-read-gate-probe',
        namespace: 'probe',
        version: '1.0.0',
        type: 'app' as const,
        name: 'Hierarchy Read Gate Probe',
        engines: { protocol: '^19.0.0' },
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
    expect(() => defineStack(minimal([]) as never)).not.toThrow();
    expect(() => defineStack(minimal(['hierarchy-security']) as never)).not.toThrow();
  });
});

// ── what a hierarchy readScope opens ────────────────────────────────────

beforeAll(async () => {
  // The platform's boot — `@objectstack/verify`'s `bootStack` over the shipped
  // artifact (objectql, auth and its `tenancy` service, security with the app's
  // own default profile, sharing) — on the SQL in-memory datasource. Through 17.7.0 this file measured on
  // `driver-memory`; on 18.0.0-next.0 that driver refuses every tenant-scoped
  // call, and the boot now creates the Default Organization (ADR-0131 D3), so
  // `@objectstack/verify` 34dba5a moves such a leg to the SQL driver.
  verify = await bootStack(artifact);

  // The throwaway permission sets, saved through the metadata door at boot.
  // ⛔ Nothing here is authored in `src/profiles/`; #1378 rules that no profile
  // may gain a hierarchy readScope, and this file must not become the reason
  // one does. Through 18.0.0-next.0 they were `sys_permission_set` DATA rows;
  // 18.0.0-next.1 retires that object (objectstack 66949b7, ADR-0131 D3) and
  // names `PUT /api/v1/meta/permission/:name` as its replacement.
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
    expect(res.status, `saving the throwaway set ${name}: ${await res.clone().text()}`).toBeLessThan(300);
  }

  // Three managers, one per throwaway grant, so the three arms differ ONLY in
  // the grant and never in who is reading or in how the rows are owned. Fresh
  // sign-ups are plain members — the stack's first user is its own platform
  // admin, so nobody below inherits that bypass.
  const managers = {
    mgrHier: ['hier@hierarchy-read.test', 'Hierarchy Manager', 'probe_read_hierarchy', 'hier'],
    mgrOwn: ['own@hierarchy-read.test', 'Baseline Manager', 'probe_read_owner_only', 'own'],
    mgrOrg: ['org@hierarchy-read.test', 'Org-wide Manager', 'probe_read_org_wide', 'org'],
  } as const;
  for (const [key, [email, name, set, arm]] of Object.entries(managers)) {
    const person = await signUpPerson(verify, email, { name, permissionSets: [set] });
    id[key] = person.id;
    token[arm] = person.token;
  }
  // One direct report each. `manager_id` is the chain `own_and_reports` is
  // defined over (`@objectstack/spec`: "me + my sys_user.manager_id report
  // chain"), and the baseline manager has one too, so owner-only below is a
  // reading of the GRANT rather than of absent data.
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

  for (const arm of ['hier', 'own', 'org']) ctx[arm] = await verify.contextFor(token[arm]) as AnyRec;
}, 120_000);

afterAll(async () => {
  await verify?.stop();
});

describe('the harness enforces (negative controls)', () => {
  it('each probe principal holds exactly its throwaway set and no admin bypass', () => {
    const held: Record<string, string> = {
      hier: 'probe_read_hierarchy', own: 'probe_read_owner_only', org: 'probe_read_org_wide',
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
    // If this ever fails, the one row the baseline arm reads would be explained
    // by an unwired chain and the comparison below would prove nothing.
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

describe('own_and_reports opens the reports\' deals on the community edition (#1378)', () => {
  it('the manager reads their own deal and their report\'s', async () => {
    expect(await dealsVisibleTo(token.hier)).toEqual(['Hierarchy REPORT deal', 'Hierarchy manager deal']);
  });

  it('without the scope a manager reads their own deal only, though they have a report', async () => {
    expect(await dealsVisibleTo(token.own)).toEqual(['Baseline manager deal']);
  });

  it('the depth does not leak sideways — no arm reads the outsider deal', async () => {
    // A rig that had simply broken sharing open would show up as the outsider's
    // deal appearing in a narrowed arm.
    expect(await dealsVisibleTo(token.hier)).not.toContain('Outsider deal');
    expect(await dealsVisibleTo(token.own)).not.toContain('Outsider deal');
  });
});
