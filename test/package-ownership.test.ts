// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { PSA_ON } from './helpers/psa-composition';
import artifact from '../objectstack.config';
import composed from './helpers/composed-stack';

/**
 * Which package of the artifact owns what (ADR-0130 D4, #1907).
 *
 * HotCRM ships ONE release artifact carrying FIVE packages that share the `crm`
 * namespace: `app.objectstack.hotcrm` (`src/sales/index.ts`, the `type: 'app'`
 * package a customer installs) and four modules —
 * `app.objectstack.hotcrm.service` (`src/service/index.ts`),
 * `app.objectstack.hotcrm.revenue` (`src/revenue/index.ts`),
 * `app.objectstack.hotcrm.marketing` (`src/marketing/index.ts`) and
 * `app.objectstack.hotcrm.o2c` (`src/o2c/index.ts`, no object until its phase 1, #2315). Per-package ownership is what
 * `ObjectQL.registerApp` stamps on every object at install, what
 * `GET /api/v1/packages` reports, and what Studio groups by — so which package
 * an object lands in is a fact about this app, pinned here off the artifact
 * itself rather than off the source that is meant to produce it.
 *
 * The suites read `test/helpers/composed-stack.ts` — the same five package
 * stacks, flattened by the platform's own composition — because the artifact
 * carries no flattened collections beside `packages[]` (ADR-0130 D4, 2026-09-22
 * addendum). The last block holds the two views to the same contents, so that
 * view cannot drift from what actually ships.
 */

type AnyRec = Record<string, any>;

const APP_ID = 'app.objectstack.hotcrm';
const SERVICE_ID = 'app.objectstack.hotcrm.service';
const REVENUE_ID = 'app.objectstack.hotcrm.revenue';
const MARKETING_ID = 'app.objectstack.hotcrm.marketing';
const O2C_ID = 'app.objectstack.hotcrm.o2c';
// PSA (#2316): joined in phase 0 owning no object; phase 1a brings its six.
const PSA_ID = 'app.objectstack.hotcrm.psa';
// Expenses (#2556): `crm_expense` left Project Delivery for its own module.
const EXPENSE_ID = 'app.objectstack.hotcrm.expense';
// Project Delivery only in a build that carries it (hotcrm#3214).
const MODULE_IDS = [SERVICE_ID, REVENUE_ID, MARKETING_ID, O2C_ID, EXPENSE_ID, ...(PSA_ON ? [PSA_ID] : [])];

/**
 * Each module's objects — `module-split-plan.md` decision 5, amended by item 11
 * (2026-10-26): `crm_contract` is the app package's, not revenue's.
 */
const SERVICE_OBJECTS = ['crm_article_feedback', 'crm_case', 'crm_knowledge_article'];
const REVENUE_OBJECTS = [
  'crm_opportunity_line_item', 'crm_price_book', 'crm_price_book_entry', 'crm_product', 'crm_quote', 'crm_quote_line_item',
];
const MARKETING_OBJECTS = ['crm_campaign', 'crm_campaign_member'];
// The account's billing info joined the module in hotcrm#3052, the invoice
// request and its lines in hotcrm#3054.
const O2C_OBJECTS = ['crm_billing_info', 'crm_billing_milestone', 'crm_invoice', 'crm_invoice_line', 'crm_invoice_request', 'crm_invoice_request_line', 'crm_invoice_reversal', 'crm_payment'];
const EXPENSE_OBJECTS = ['crm_expense', 'crm_expense_report', 'crm_expense_request', 'crm_expense_request_line', 'crm_expense_standard'];
const PSA_OBJECTS = [
  'crm_project', 'crm_project_budget', 'crm_project_budget_line', 'crm_project_member', 'crm_project_task',
  'crm_rate_card', 'crm_time_entry', 'crm_timesheet',
];
const MODULE_OBJECTS = [...SERVICE_OBJECTS, ...REVENUE_OBJECTS, ...MARKETING_OBJECTS, ...O2C_OBJECTS, ...EXPENSE_OBJECTS, ...(PSA_ON ? PSA_OBJECTS : [])];

/**
 * The assignment rule's roster of deliberate exceptions (AGENTS.md rule 11) —
 * empty. The four module items the app package once registered
 * (`quote_generation`, the two member-enroll flows, `product_metrics`) moved
 * to their modules once 18.2.0 carried objectstack#25514 (#2276); a new entry
 * needs a ruling of its own.
 */
const APP_REGISTERED_MODULE_ITEMS: string[] = [];

const bodies: AnyRec[] = (((artifact as AnyRec).packages ?? []) as AnyRec[]).map(
  (entry) => (entry?.manifest ?? {}) as AnyRec,
);
const body = (id: string): AnyRec => {
  const found = bodies.find((b) => b.id === id);
  if (!found) throw new Error(`the artifact carries no package "${id}"`);
  return found;
};
const namesOf = (items: unknown): string[] =>
  ((Array.isArray(items) ? items : []) as AnyRec[]).map((item) => String(item?.name)).sort();

describe(`one artifact, ${PSA_ON ? 'seven' : 'six'} packages`, () => {
  it(`carries exactly the ${PSA_ON ? 'six' : 'five'} modules and the app package, the app last`, () => {
    expect(bodies.map((b) => b.id)).toEqual([...MODULE_IDS, APP_ID]);
    expect(body(APP_ID).type).toBe('app');
    for (const id of MODULE_IDS) expect(body(id).type, id).toBe('module');
  });

  it('carries the artifact version on every package', () => {
    expect(new Set(bodies.map((b) => b.version))).toEqual(new Set([body(APP_ID).version]));
  });

  it('identifies as the app a customer installs (ADR-0019 D1)', () => {
    expect((artifact as AnyRec).manifest?.id).toBe(APP_ID);
  });

  it('shares one namespace, so no object is renamed (ADR-0130 D1)', () => {
    expect(bodies.map((b) => b.namespace)).toEqual([...MODULE_IDS, APP_ID].map(() => 'crm'));
  });

  it('declares the edges: every module depends on the app package, and Project Delivery on Expenses (item 18) and on Order to Cash (item 21) too', () => {
    for (const id of MODULE_IDS.filter((m) => m !== PSA_ID)) expect(Object.keys(body(id).dependencies ?? {}), id).toEqual([APP_ID]);
    // The two module-to-module edges the maintainer allowed: expense
    // (2026-11-16, REQ-0011) and Order to Cash (2026-11-17, hotcrm#2621: one
    // billing run is one plan step).
    if (PSA_ON) expect(Object.keys(body(PSA_ID).dependencies ?? {})).toEqual([APP_ID, EXPENSE_ID, O2C_ID]);
  });

  it.skipIf(PSA_ON)('carries no Project Delivery package in the default build (hotcrm#3214)', () => {
    expect(bodies.map((b) => b.id)).not.toContain(PSA_ID);
  });
});

describe('every object has exactly one owner', () => {
  it('the service module owns the case, knowledge-article and article-feedback objects', () => {
    expect(namesOf(body(SERVICE_ID).objects)).toEqual(SERVICE_OBJECTS);
  });

  it('the revenue module owns the product, price-book, line-item and quote objects', () => {
    expect(namesOf(body(REVENUE_ID).objects)).toEqual(REVENUE_OBJECTS);
  });

  it('the marketing module owns the campaign and campaign-member objects', () => {
    expect(namesOf(body(MARKETING_ID).objects)).toEqual(MARKETING_OBJECTS);
  });

  it('the Order to Cash module owns the collection plan, invoice and payment objects (#2315)', () => {
    expect(namesOf(body(O2C_ID).objects)).toEqual(O2C_OBJECTS);
  });

  it('the Expenses module owns the expense (#2556)', () => {
    expect(namesOf(body(EXPENSE_ID).objects)).toEqual(EXPENSE_OBJECTS);
  });

  it.runIf(PSA_ON)('the Project Delivery module owns the project, staffing, task, rate card and time objects (#2316, #2545)', () => {
    expect(namesOf(body(PSA_ID).objects)).toEqual(PSA_OBJECTS);
  });

  it('the app package owns the contract — one dependency level (`module-split-plan.md` items 10, 11)', () => {
    // O2C and PSA hang off the contract; owned by revenue, it would put a
    // second level under both. Its references all point at app-package
    // objects, so the move adds no edge back into a module.
    expect(namesOf(body(APP_ID).objects)).toContain('crm_contract');
    expect(namesOf(body(APP_ID).picklists)).toContain('payment_terms');
    for (const id of MODULE_IDS) {
      expect(namesOf(body(id).picklists), id).toEqual([]);
      expect(((body(id).navigationContributions ?? []) as AnyRec[])
        .flatMap((c) => (c.items ?? []) as AnyRec[])
        .map((item) => item.objectName), id).not.toContain('crm_contract');
    }
  });

  it('the app package owns every other object of the app', () => {
    const appObjects = namesOf(body(APP_ID).objects);
    // Eleven since #2555: the order and its lines; twelve since #2809, the
    // contract's change orders.
    expect(appObjects).toHaveLength(12);
    expect(appObjects.filter((name) => MODULE_OBJECTS.includes(name))).toEqual([]);
    expect([...appObjects, ...MODULE_OBJECTS].sort()).toEqual(namesOf((composed as AnyRec).objects));
  });

  it('an item authored against a module object ships in that module', () => {
    // The assignment rule (AGENTS.md *Project Architecture*, rule 3), read off
    // the artifact for the item classes that name their object directly.
    const strays: string[] = [];
    for (const b of bodies) {
      const own = new Set(namesOf(b.objects));
      const check = (kind: string, items: unknown, objectOf: (item: AnyRec) => unknown) => {
        for (const item of (Array.isArray(items) ? items : []) as AnyRec[]) {
          // A hook may name several objects (`quote_workflow` does, #2060):
          // every one of them is judged, never the list skipped as a non-string.
          for (const object of [objectOf(item)].flat()) {
            if (typeof object !== 'string' || !object.startsWith('crm_')) continue;
            if (!own.has(object)) strays.push(`${b.id}: ${kind} "${item.name ?? item.object}" is authored against ${object}`);
          }
        }
      };
      check('hook', b.hooks, (h) => h.object);
      check('sharing rule', b.sharingRules, (r) => r.object);
      // A seed family that only sets, on rows another package seeded, fields
      // this package adds to that object through `objectExtensions` is
      // authored against those fields, which are this package's: revenue's
      // accepted-quote link onto its order (`crm_sales_order.crm_quote`,
      // #2668). Any other column on another package's object is still a stray,
      // and so is a family with no records or a record that writes only its key:
      // each record must write at least one extension field.
      const extended = (object: string): Set<string> => new Set(((b.objectExtensions ?? []) as AnyRec[])
        .filter((e) => e.extend === object).flatMap((e) => Object.keys(e.fields ?? {})));
      const writesOnlyExtensions = (d: AnyRec): boolean => {
        const records = (d.records ?? []) as AnyRec[];
        const fields = extended(String(d.object));
        return d.mode === 'update' && records.length > 0 && records.every((r) => {
          const written = Object.keys(r).filter((key) => key !== d.externalId);
          return written.length > 0 && written.every((key) => fields.has(key));
        });
      };
      check('seed family', b.data, (d) => (writesOnlyExtensions(d) ? undefined : d.object));
      check('dataset', b.datasets, (d) => d.object);
      check('view', b.views, (v) => v.list?.data?.object);
      check('action', b.actions, (a) => a.objectName);
      check('page', b.pages, (p) => p.object);
      check('flow', b.flows, (f) => f.objectName);
    }
    expect(strays, `items shipped in a package that does not own their object:\n  ${strays.join('\n  ')}`)
      .toEqual(APP_REGISTERED_MODULE_ITEMS);
  });

  it('a module flow an app action reaches ships in its module (objectstack#25514, #2276)', () => {
    // The sweep above cannot see the three flows: a flow carries no top-level
    // object. So the reference is read from the app side, and its target found
    // in the module that owns it — and in no other package.
    const appActions = (body(APP_ID).actions ?? []) as AnyRec[];
    const flowOf = (action: string) => appActions.find((a) => a.name === action)?.target;
    const reached: Array<[string, string, unknown]> = [
      [REVENUE_ID, 'flows', flowOf('generate_quote')],
      [MARKETING_ID, 'flows', flowOf('create_campaign')],
      [MARKETING_ID, 'flows', flowOf('add_contact_to_campaign')],
    ];
    expect(reached.map(([, , name]) => name)).toEqual([
      'quote_generation', 'campaign_lead_member_enroll', 'campaign_contact_member_enroll',
    ]);
    for (const [owner, key, name] of reached) {
      const carriers = bodies.filter((b) => namesOf(b[key]).includes(String(name))).map((b) => b.id);
      expect(carriers, `${key} "${name}"`).toEqual([owner]);
    }
  });

  it('every dashboard tile binds a dataset of its own package or of one it depends on (objectstack#32929, #2436)', () => {
    // From 18.4.0 a dataset is read only from inside the reader package's
    // dependency closure (ADR-0150 D3), and the app may not depend on a
    // module. So an app tile on a module dataset draws an error (409), and the
    // List Price by Category chart moved with `product_metrics` into revenue's
    // Product Catalog dashboard.
    const holder = new Map<string, string>();
    for (const b of bodies) for (const ds of (b.datasets ?? []) as AnyRec[]) holder.set(ds.name, b.id);
    const closure = (id: string): string[] => [id, ...Object.keys(body(id).dependencies ?? {})];
    const outside: string[] = [];
    for (const b of bodies) {
      for (const d of (b.dashboards ?? []) as AnyRec[]) {
        for (const w of (d.widgets ?? []) as AnyRec[]) {
          if (!w.dataset) continue;
          const owner = holder.get(w.dataset);
          if (!owner || !closure(b.id).includes(owner)) outside.push(`${b.id}: ${d.name}.${w.id} → ${w.dataset} (${owner ?? 'no package'})`);
        }
      }
    }
    expect(outside).toEqual([]);
    const catalog = ((body(REVENUE_ID).dashboards ?? []) as AnyRec[]).find((d) => d.name === 'product_catalog_dashboard');
    expect(catalog?.widgets?.map((w: AnyRec) => `${w.id}:${w.dataset}`)).toEqual(['top_products:product_metrics']);
    expect(holder.get('product_metrics')).toBe(REVENUE_ID);
  });

  it('the permission sets stay whole in the app package (ADR-0130, 2026-09-02 addendum)', () => {
    for (const id of MODULE_IDS) expect(namesOf(body(id).permissions), id).toEqual([]);
    const grantingOn = (objects: string[]) => ((body(APP_ID).permissions ?? []) as AnyRec[]).filter((set) =>
      Object.keys(set.objects ?? {}).some((object) => objects.includes(object)));
    expect(grantingOn(SERVICE_OBJECTS).length, 'no app-owned set grants on a service object').toBeGreaterThan(0);
    expect(grantingOn(REVENUE_OBJECTS).length, 'no app-owned set grants on a revenue object').toBeGreaterThan(0);
    expect(grantingOn(MARKETING_OBJECTS).length, 'no app-owned set grants on a marketing object').toBeGreaterThan(0);
    expect(grantingOn(O2C_OBJECTS).length, 'no app-owned set grants on an Order to Cash object').toBeGreaterThan(0);
    // Without Project Delivery no set grants on its objects (hotcrm#3214).
    if (PSA_ON) expect(grantingOn(PSA_OBJECTS).length, 'no app-owned set grants on a Project Delivery object').toBeGreaterThan(0);
    else expect(grantingOn(PSA_OBJECTS).map((set) => set.name), 'a set grants on a Project Delivery object the build does not carry').toEqual([]);
  });
});

describe('the composed view the suites read is the artifact, flattened', () => {
  // Every collection the two package bodies carry, against the same collection
  // in `test/helpers/composed-stack.ts`, by item name. A collection the view
  // dropped, or an item it invented, fails here rather than letting every suite
  // that reads the view pass over the wrong set.
  const COLLECTIONS = [
    'objects', 'views', 'pages', 'dashboards', 'reports', 'datasets', 'actions', 'flows',
    'skills', 'hooks', 'permissions', 'sharingRules', 'positions', 'mappings', 'apps',
  ];

  it.each(COLLECTIONS)('%s', (key) => {
    const fromBodies = bodies.flatMap((b) => namesOf(b[key])).sort();
    expect(fromBodies.length, `no package carries any ${key}`).toBeGreaterThan(0);
    expect(namesOf((composed as AnyRec)[key])).toEqual(fromBodies);
  });

  it('data and translations, which carry no name', () => {
    const objectsOf = (items: unknown) =>
      ((Array.isArray(items) ? items : []) as AnyRec[]).map((item) => String(item.object)).sort();
    expect(objectsOf((composed as AnyRec).data)).toEqual(bodies.flatMap((b) => objectsOf(b.data)).sort());
    expect(((composed as AnyRec).translations ?? []).length).toBe(
      bodies.reduce((n, b) => n + ((b.translations ?? []) as unknown[]).length, 0),
    );
  });
});
