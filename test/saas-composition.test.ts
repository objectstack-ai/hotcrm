// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, vi } from 'vitest';
import { PLATFORM_CAPABILITIES } from '@objectstack/spec/security';
import defaultStack from './helpers/composed-stack';
import {
  CrmSeedDataAllLocales, SaasTenantSeedData, ServiceSeedData, RevenueSeedData, MarketingSeedData, PsaSeedData, O2cSeedData, ExpenseSeedData,
  AppSeedData, serviceStack, revenueStack, marketingStack, psaStack, o2cStack, expenseStack, appStack,
} from '../objectstack.composition';
import { COMPOSITION_ENV_VAR, resolveComposition } from '../src/sales/data/index';
import { SystemAdminProfile } from '../src/sales/profiles/system-admin.profile';
import { TenantAdminProfile } from '../src/sales/profiles/tenant-admin.profile';
import { DemoOrgStaffing } from '../src/sales/sharing/demo-staffing';
import { pauseGate } from './helpers/multitenant-pause-gate';

// The #2700 pause (single-database multi-tenant): test/helpers/multitenant-pause.ts.
const pause = pauseGate(import.meta.url);

/**
 * The SaaS / multi-org composition (#1361).
 *
 * `HOTCRM_COMPOSITION=saas` assembles the shape a multi-org operator deploys on
 * the enterprise runtime under a walled tenancy posture. Three registrations
 * differ from the community app — the seed families, the admin permission set,
 * and the Admin Manual's audience, which follows that set (#2327) — and
 * nothing else does; these tests pin BOTH
 * directions, because the two failure modes are opposite and equally bad:
 *
 *  - the SaaS shape quietly keeping something (a tenant receives another
 *    company's pipeline), and
 *  - the community shape quietly losing something (this card's one hard
 *    boundary is that the default composition is behaviourally unchanged).
 *
 * The flows used to be a third difference: the SaaS shape dropped the
 * `demo_bootstrap` ownership sweep, which crossed the organization wall. The
 * sweep is retired from the app (#1892), so both shapes register the same
 * flows, and that is pinned below too.
 */

type AnyRec = Record<string, any>;

/**
 * Load the app's stack afresh under a given composition value — the composed
 * view of `test/helpers/composed-stack.ts`, which re-imports
 * `objectstack.composition.ts`, where the knob is resolved and the two package
 * stacks are built.
 *
 * `value` is a plain `string`: every caller names a composition, so an
 * "unset it instead" branch here would be code no test can reach. The RESTORE
 * side below is a different question and does keep its guard — the ambient
 * environment genuinely may not have the variable set, and `delete` and
 * `= undefined` are not the same thing to `process.env`.
 */
async function loadStack(value: string): Promise<AnyRec> {
  return ((await loadUnder(value, './helpers/composed-stack')) as AnyRec).default as AnyRec;
}

/** A module imported fresh under one value of the composition knob. */
async function loadUnder(value: string, specifier: string): Promise<AnyRec> {
  const previous = process.env[COMPOSITION_ENV_VAR];
  process.env[COMPOSITION_ENV_VAR] = value;
  vi.resetModules();
  try {
    return (await import(/* @vite-ignore */ specifier)) as AnyRec;
  } finally {
    if (previous === undefined) delete process.env[COMPOSITION_ENV_VAR];
    else process.env[COMPOSITION_ENV_VAR] = previous;
    vi.resetModules();
  }
}

const nameOf = (items: AnyRec[] = []): string[] => items.map((i) => String(i.name)).sort();

// ───────────────────────────────────────── the resolver refuses, loudly ──

describe('resolveComposition', () => {
  it('treats unset, empty and whitespace as the community default', () => {
    expect(resolveComposition(undefined)).toBe('default');
    expect(resolveComposition('')).toBe('default');
    expect(resolveComposition('   ')).toBe('default');
  });

  it('accepts exactly the two declared shapes', () => {
    expect(resolveComposition('default')).toBe('default');
    expect(resolveComposition('saas')).toBe('saas');
  });

  it('THROWS on anything else rather than assembling the wrong app', () => {
    // The whole reason this is a function. A silent fall-through on a typo
    // would ship the full demo union into every tenant of a SaaS deployment,
    // and the operator would find out only after tenants had edited the rows.
    expect(() => resolveComposition('sass')).toThrow(/is not a HotCRM composition/);
    expect(() => resolveComposition('SaaS')).toThrow(/is not a HotCRM composition/);
    expect(() => resolveComposition('true')).toThrow(/Expected one of: default, saas/);
  });
});

// ──────────────────────────────── the community composition is unchanged ──

describe('the default composition is the community app, untouched', () => {
  it('registers the FULL seed union', () => {
    // Compared by CONTENT, not by reference: `defineStack` parses its input
    // through the spec schemas, so what lands on the stack is a fresh value —
    // reference identity holds only upstream of that call, which is exactly
    // where `objectstack.composition.ts` does its filtering.
    //
    // As a SET of families, not a sequence: each family is registered by the
    // package that owns its object (the next test), so the composed view lists
    // the service package's families first and the app package's after them.
    const objectsOf = (list: AnyRec[]) => list.map((d) => String(d.object));
    const registered = objectsOf((defaultStack as AnyRec).data as AnyRec[]);
    // Both language markets' stories (#2411): the English datasets and their
    // zh-CN twins, each scoped by `Seed.locale`, so a load gets one of the two.
    expect([...registered].sort()).toEqual(objectsOf(CrmSeedDataAllLocales as AnyRec[]).sort());
    const rows = (list: AnyRec[]) =>
      list.reduce((n, d) => n + (Array.isArray(d.records) ? d.records.length : 0), 0);
    expect(rows((defaultStack as AnyRec).data as AnyRec[])).toBe(rows(CrmSeedDataAllLocales as AnyRec[]));
  });

  it('registers each family with the package that owns its object, in replay order', () => {
    // `defineStack` refuses `data` naming an object the stack does not define
    // and was not told the artifact defines, so the split is not a choice —
    // and the four parts together are exactly the union, each in the order
    // `CrmSeedData` gives its families.
    const objectsOf = (list: readonly unknown[] = []) => (list as AnyRec[]).map((d) => String(d.object));
    expect(objectsOf(serviceStack.data)).toEqual(objectsOf(ServiceSeedData));
    // Each family twice: the English story, then its zh-CN twin (#2411).
    expect(objectsOf(serviceStack.data)).toEqual(['crm_case', 'crm_knowledge_article', 'crm_case', 'crm_knowledge_article']);
    expect(objectsOf(revenueStack.data)).toEqual(objectsOf(RevenueSeedData));
    expect(objectsOf(revenueStack.data)).toEqual([
      'crm_product', 'crm_price_book', 'crm_price_book_entry', 'crm_opportunity_line_item', 'crm_quote', 'crm_quote_line_item',
      // The accepted quote's link onto its order (#2668): revenue's field on the app package's order.
      'crm_sales_order',
      'crm_product', 'crm_price_book', 'crm_price_book_entry', 'crm_opportunity_line_item', 'crm_quote', 'crm_quote_line_item',
      'crm_sales_order',
    ]);
    expect(objectsOf(marketingStack.data)).toEqual(objectsOf(MarketingSeedData));
    expect(objectsOf(marketingStack.data)).toEqual([
      'crm_campaign', 'crm_campaign_member', 'crm_campaign_member',
      'crm_campaign', 'crm_campaign_member', 'crm_campaign_member',
    ]);
    expect(objectsOf(psaStack.data)).toEqual(objectsOf(PsaSeedData));
    expect(objectsOf(psaStack.data)).toEqual([
      'crm_rate_card', 'crm_project', 'crm_project_task', 'crm_project_budget', 'crm_project_budget_line',
      'crm_rate_card', 'crm_project', 'crm_project_task', 'crm_project_budget', 'crm_project_budget_line',
    ]);
    expect(objectsOf(o2cStack.data)).toEqual(objectsOf(O2cSeedData));
    // Order to Cash (#2529): the plan, its invoices, their payments.
    expect(objectsOf(o2cStack.data)).toEqual([
      'crm_billing_milestone', 'crm_invoice', 'crm_payment',
      'crm_billing_milestone', 'crm_invoice', 'crm_payment',
    ]);
    // Expenses: the sample standards (hotcrm#3037), and no expense.
    expect(objectsOf(expenseStack.data)).toEqual(objectsOf(ExpenseSeedData));
    expect(objectsOf(expenseStack.data)).toEqual(['crm_expense_standard', 'crm_expense_standard']);
    expect(objectsOf(appStack.data)).toEqual(objectsOf(AppSeedData));
    expect(
      [serviceStack, revenueStack, marketingStack, psaStack, o2cStack, expenseStack, appStack].flatMap((stack) => objectsOf(stack.data)).sort(),
    ).toEqual(objectsOf(CrmSeedDataAllLocales).sort());
  });

  it('still ships every seed family, storytelling included', () => {
    const objects = new Set(((defaultStack as AnyRec).data as AnyRec[]).map((d) => String(d.object)));
    for (const object of [
      'crm_product',      // catalog
      'crm_account',      // sales
      'crm_case',         // service
      'crm_campaign',     // marketing
      'crm_contract',     // contracts — the app package's since plan item 11
    ]) {
      expect(objects.has(object), `the default composition dropped ${object} seeds`).toBe(true);
    }
  });

  it('still ships system_admin, and does NOT ship tenant_admin', () => {
    const setNames = nameOf((defaultStack as AnyRec).permissions as AnyRec[]);
    expect(setNames).toContain(SystemAdminProfile.name);
    expect(setNames).not.toContain(TenantAdminProfile.name);
  });
});

// ───────────────────────────────────────────── the SaaS composition ──

pause.describe('HOTCRM_COMPOSITION=saas', () => {
  let saas: AnyRec;

  beforeAll(async () => {
    saas = await loadStack('saas');
  }, 60_000);

  it('replays the CATALOGUE family, its standard price book (#2318), and nothing else', () => {
    const objects = ((saas.data ?? []) as AnyRec[]).map((d) => String(d.object));
    // Twice: the English catalogue and its zh-CN twin (#2411), each scoped by
    // `Seed.locale`, so a tenant receives one of the two.
    expect(objects).toEqual([
      'crm_product', 'crm_price_book', 'crm_price_book_entry',
      'crm_product', 'crm_price_book', 'crm_price_book_entry',
    ]);
    // Same length as the module's own declaration — so a family added to
    // `SaasTenantSeedData` has to be added deliberately, and lands here.
    expect((saas.data as AnyRec[]).length).toBe(SaasTenantSeedData.length);
  });

  it('the catalogue registers with the revenue package, and no other package registers any rows', async () => {
    // A seed family registers with the package that owns its object, under
    // either shape; `crm_product` and the standard price book are revenue's,
    // so under `saas` revenue is the one package with rows.
    const built = await loadUnder('saas', '../objectstack.composition');
    const objectsOf = (stack: AnyRec) => ((stack.data ?? []) as AnyRec[]).map((d) => String(d.object));
    expect(objectsOf(built.revenueStack)).toEqual([
      'crm_product', 'crm_price_book', 'crm_price_book_entry',
      'crm_product', 'crm_price_book', 'crm_price_book_entry',
    ]);
    expect(objectsOf(built.serviceStack)).toEqual([]);
    expect(objectsOf(built.marketingStack)).toEqual([]);
    expect(objectsOf(built.appStack)).toEqual([]);
  });

  it('excludes every storytelling family by name', () => {
    const objects = new Set(((saas.data ?? []) as AnyRec[]).map((d) => String(d.object)));
    // Not "the list is short" — each excluded object named, so a partial
    // regression (revenue creeps back, say) fails with the family that crept.
    for (const object of [
      'crm_account', 'crm_contact', 'crm_lead', 'crm_opportunity', 'crm_opportunity_line_item',
      'crm_task', 'crm_case', 'crm_knowledge_article', 'crm_event', 'crm_event_attendee',
      'crm_campaign', 'crm_campaign_member',
      'crm_contract', 'crm_quote', 'crm_quote_line_item', 'crm_forecast',
    ]) {
      expect(objects.has(object), `${object} seeds would land in every tenant`).toBe(false);
    }
  });

  it('the catalogue seeds carry no cross-object reference to strand', () => {
    // Why the shrink is safe: the catalogue and its standard price book
    // resolve nothing outside themselves — `crm_product` names no other
    // object, and a standard entry names its book and its product, both
    // shipped beside it (#2318) — so no lookup is left pointing at a family
    // that no longer ships. Every other family references one, which is why
    // they cannot be cherry-picked back in individually.
    const shipped = new Set(((saas.data ?? []) as AnyRec[]).map((d) => String(d.object)));
    const referenceValues = ((saas.data ?? []) as AnyRec[])
      .flatMap((d) => (Array.isArray(d.records) ? (d.records as AnyRec[]) : []))
      .flatMap((r) => Object.keys(r))
      .filter((key) => key.startsWith('crm_'));
    expect([...new Set(referenceValues)].sort()).toEqual(['crm_price_book', 'crm_product']);
    for (const target of referenceValues) expect(shipped.has(target), `${target} is not shipped beside it`).toBe(true);
  });

  it('registers exactly the flows the community app does', () => {
    // Flows are no longer a difference between the shapes (#1892), so any
    // divergence here is a registration nobody decided on.
    const flowNames = nameOf(saas.flows as AnyRec[]);
    expect(flowNames, 'the SaaS composition registered no flows at all').not.toEqual([]);
    expect(flowNames).toEqual(nameOf((defaultStack as AnyRec).flows as AnyRec[]));
  });

  it('replaces system_admin with tenant_admin, leaving the other personas alone', () => {
    const setNames = nameOf(saas.permissions as AnyRec[]);
    expect(setNames).not.toContain('system_admin');
    expect(setNames).toContain('tenant_admin');
    const communityNames = nameOf((defaultStack as AnyRec).permissions as AnyRec[]);
    expect(setNames).toEqual(
      [...communityNames.filter((n) => n !== 'system_admin'), 'tenant_admin'].sort(),
    );
  });

  it('gates the Admin Manual on tenant_admin, the admin set this shape registers (#2327)', () => {
    // A book gated on a set the install does not register is readable by
    // nobody, the administrator included (measured on 18.2.0), so the audience
    // must move with the set — in both directions.
    const audienceOf = (books: AnyRec[] = []) => books.find((b) => b.name === 'crm_admin_manual')?.audience;
    expect(audienceOf(saas.books as AnyRec[])).toEqual({ permissionSet: 'tenant_admin' });
    expect(audienceOf((defaultStack as AnyRec).books as AnyRec[])).toEqual({ permissionSet: 'system_admin' });
    // The other books are the community app's, unchanged.
    const others = (books: AnyRec[] = []) => books.filter((b) => b.name !== 'crm_admin_manual');
    expect(others(saas.books as AnyRec[])).toEqual(others((defaultStack as AnyRec).books as AnyRec[]));
  });

  it('keeps the demo staffing table out of the stack here too (#640)', () => {
    // `test/demo-staffing.test.ts` pins this for the community app. Restated
    // for the SaaS shape because that is where synthetic users would be worst:
    // they would land in a paying tenant's organization.
    const serialized = JSON.stringify(saas);
    for (const person of DemoOrgStaffing) {
      expect(serialized).not.toContain(person.email);
      expect(serialized).not.toContain(person.password);
    }
  });
});

// ─────────────────────────────── the walled admin profile, against the ──
// ─────────────────────────────── platform's OWN capability registry ──

pause.describe('tenant_admin is an ORG admin, judged by the platform capability registry', () => {
  const scopeOf = new Map(PLATFORM_CAPABILITIES.map((c) => [c.name, c.scope]));

  it('holds the org-scoped member-management capability', () => {
    expect(TenantAdminProfile.systemPermissions).toContain('manage_org_users');
    expect(
      scopeOf.get('manage_org_users'),
      'manage_org_users is not org-scoped on the installed platform line — the substitution this profile exists for no longer holds',
    ).toBe('org');
  });

  it('holds no presentation-authoring grant: 18.0.0-next.0 retired the org-scoped one (#1369)', () => {
    // #1369 granted `manage_org_presentation`, the org-bounded subset of
    // metadata authoring. 18.0.0-next.0 retires it with the per-organization
    // overlay axis (ADR-0131 D6; the spec's `manage-org-presentation-retired`
    // entry): it leaves the registry, nothing consults it, and the remedy is to
    // delete it from every set. Read off the installed registry, so the day the
    // platform declares an org-scoped authoring capability again this goes red
    // and #1369 is re-measured rather than forgotten.
    expect(
      scopeOf.has('manage_org_presentation'),
      'the installed platform declares manage_org_presentation again — re-measure #1369 before granting it',
    ).toBe(false);
    expect(TenantAdminProfile.systemPermissions).not.toContain('manage_org_presentation');
    // The one key that still admits those writes lands them environment-wide,
    // so a tenant profile may not hold it.
    expect(scopeOf.get('manage_metadata')).toBe('platform');
    expect(TenantAdminProfile.systemPermissions).not.toContain('manage_metadata');
  });

  it('grants NO platform-scoped capability', () => {
    // Read off the platform's own registry rather than a hand-listed denylist,
    // so a capability that becomes platform-scoped upstream — or a new one
    // added to this profile — is judged the day it changes.
    const platformScoped = TenantAdminProfile.systemPermissions.filter(
      (name) => scopeOf.get(name) === 'platform',
    );
    expect(
      platformScoped,
      `tenant_admin holds platform-scoped capabilities, which reach past its own organization: ${platformScoped.join(', ')}`,
    ).toEqual([]);
  });

  it('and the community admin DOES — so the rule above is not vacuous', () => {
    // The discriminator. Without it, "no platform-scoped capability" would pass
    // just as well against a registry this app referenced none of.
    const platformScoped = SystemAdminProfile.systemPermissions.filter(
      (name) => scopeOf.get(name) === 'platform',
    );
    expect(platformScoped).toContain('manage_users');
  });

  it('covers every business object with full CRUD, exactly like system_admin', () => {
    // Same rule `test/authorization-coverage.test.ts` holds the community admin
    // to. Permission sets are explicit-allow, so an object missing here is
    // permission-denied for tenant admins too.
    const objects: AnyRec[] = (defaultStack as AnyRec).objects ?? [];
    const businessObjects = objects
      .filter((o) => typeof o.name === 'string' && !o.name.startsWith('sys_'))
      .map((o) => o.name as string);
    expect(businessObjects.length).toBeGreaterThan(0);

    const bad: string[] = [];
    for (const name of businessObjects) {
      const perm = (TenantAdminProfile.objects as AnyRec)[name];
      if (!perm) {
        bad.push(`${name}: not granted`);
        continue;
      }
      for (const flag of ['allowCreate', 'allowRead', 'allowEdit', 'allowDelete'] as const) {
        if (perm[flag] !== true) bad.push(`${name}: ${flag} is not true`);
      }
    }
    expect(bad, `tenant_admin gaps:\n  ${bad.join('\n  ')}`).toEqual([]);
  });

  it('is a distinct value from the community admin, not an alias of it', () => {
    // The object map is DERIVED from `system_admin`, and a shared reference
    // would put one mutable map in two published permission sets.
    expect(TenantAdminProfile.objects).not.toBe(SystemAdminProfile.objects);
    expect(TenantAdminProfile.objects).toEqual(SystemAdminProfile.objects);
  });
});
