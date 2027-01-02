// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { ExpressionEngine } from '@objectstack/formula';
import { P } from '@objectstack/spec';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { SecurityPlugin } from '@objectstack/plugin-security';
import { CrmPositions } from '../src/sales/sharing/positions';
import { DemoOrgStaffing } from '../src/sales/sharing/demo-staffing';
import { servedApp } from './helpers/composed-stack';
import { bootOptions, buildArtifactAgain, hotcrmStack, signUpPerson, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * Who is shown which sidebar entry, persona by persona (#2244).
 *
 * A sales rep's permission set reads cases, so until #2244 the case read gate
 * kept Service Overview, Cases, My Cases and the three case reports in a rep's
 * sidebar: 6 of 34 entries for work a rep does not do. The service module now
 * also asks that the member does not hold the `crm_sales_rep` position, the same
 * question the app's Home gate asks.
 *
 * This pins the sidebar each persona is SHOWN, the way the console draws it:
 * every entry of the served tree (the app's own entries and the service
 * module's contributions, merged by the platform registry), kept when its
 * `visible` evaluates true against the caller's positions and the effective
 * object permissions the server publishes at `/auth/me/permissions`, and an
 * object entry kept only when its object is read. The console opens the app
 * on the first entry of the app's `landing` that holds for the member and
 * names an entry shown to them, and otherwise on the first entry shown
 * (objectui#12426), so the same list, read through `landsOn`, pins each
 * persona's landing (#2060 item 5, #2740).
 *
 * The personas are the five the demo staffs (`demo-staffing.ts`: two reps, the
 * sales manager, the service agent, the service manager), each signed up with
 * its position and the sets the position declares, plus the administrator.
 * Each also holds what the platform gives every member (the package's
 * `isDefault` set, `crm_user`, since #2231): measured here, not modelled.
 *
 * "Unchanged" is pinned against the gates these six entries carried before
 * #2244 (`BEFORE`): no gate on the three service entries, case read on the
 * three reports. Every persona but the reps must be shown exactly what those
 * gates showed it, and every persona's first entry must be the same.
 *
 * #2262 pins the service personas' landing the same way, against the gate
 * Home carried before it (`BEFORE_2262`), and #2268 pins the
 * opportunity entry they are no longer shown against the plain read gate it
 * carried before it (`BEFORE_2268`).
 *
 * #3304 settled the Sales menu: its block pins what each persona is shown of
 * it. The blocks of the older cards keep the facts that still hold.
 *
 * #2250 adds the member who holds no HotCRM grant at all (see its block at the
 * end of this file): the console sends them to the platform's access page
 * before it consults this order.
 *
 * #2417 split the one menu into three apps: the Sales app (`crm_enterprise`),
 * the Service app and the Marketing app. Every entry kept its gate and moved
 * whole, so each pin above still holds, asked in the app the entry now lives
 * in: `shownTo` reads one app's served tree, by default the persona's HOME
 * app, the one its launcher offers first (`HOME_APP`). Which apps a
 * persona's launcher offers is measured at `/me/apps` (the last block).
 */

const APPS = ['crm_enterprise', 'crm_service', 'crm_marketing', 'crm_o2c'] as const;
type AppName = (typeof APPS)[number];
const walkLeaves = (nodes: Rec[]): Rec[] =>
  nodes.flatMap((n) => (n.type === 'group' ? walkLeaves((n.children ?? []) as Rec[]) : [n]));
/** Each app's served tree, top level and leaves. */
const TREES = Object.fromEntries(APPS.map((app) => {
  const nav = (servedApp(app).navigation ?? []) as Rec[];
  return [app, { nav, leaves: walkLeaves(nav) }];
})) as Record<AppName, { nav: Rec[]; leaves: Rec[] }>;
/** Every entry of the three apps, once per id: for "is it served at all" questions. */
const LEAVES: Rec[] = APPS.flatMap((app) => TREES[app].leaves)
  .filter((n, i, all) => all.findIndex((o) => o.id === n.id) === i);
/** The app a persona's launcher offers first; everyone else's is the Sales app. */
const HOME_APP: Record<string, AppName> = { service_agent: 'crm_service', service_manager: 'crm_service' };
const homeOf = (persona: string): AppName => HOME_APP[persona] ?? 'crm_enterprise';

/** The six entries a rep no longer sees (#2244). Knowledge was not one of them; it left with #2367 (its block below). */
const SERVICE_ONLY = [
  'nav_service_dashboard', 'nav_case', 'nav_my_cases',
  'nav_report_cases_by_status', 'nav_report_sla', 'nav_report_cases_opened_by_day',
];

/** The gates the six carried before #2244. */
const READS_CASES = P`current_user.can("crm_case", "read")`;
const BEFORE: Record<string, unknown> = {
  nav_service_dashboard: undefined, nav_case: undefined, nav_my_cases: undefined,
  nav_report_cases_by_status: READS_CASES, nav_report_sla: READS_CASES, nav_report_cases_opened_by_day: READS_CASES,
};

/** The gate Home carried before #2262: it asked no service position. */
const BEFORE_2262: Record<string, unknown> = {
  nav_home: P`current_user.can("crm_opportunity", "read") && !("crm_sales_rep" in current_user.positions)`,
};

/** Sales Performance (#2268; five more entries carried its gate until #3304 took them out of the menu). */
const OPPORTUNITY_ONLY = ['nav_sales_dashboard'];

/** The gate it carried before #2268: the read question alone, which `crm_user` answers yes for everyone (#2231). */
const READS_OPPORTUNITIES = P`current_user.can("crm_opportunity", "read")`;
const BEFORE_2268: Record<string, unknown> = Object.fromEntries(OPPORTUNITY_ONLY.map((id) => [id, READS_OPPORTUNITIES]));

const PERSONAS = ['na_rep', 'eu_rep', 'sales_manager', 'service_agent', 'service_manager'] as const;
const REPS = ['na_rep', 'eu_rep'];

let verify: VerifyStack;
const who: Record<string, Person & { positions: string[]; objects: Rec }> = {};

const permissionsOf = async (token: string): Promise<Rec> => {
  const res = await verify.apiAs(token, 'GET', '/auth/me/permissions');
  expect(res.status, await res.clone().text()).toBe(200);
  const body: Rec = await res.json();
  const objects = (body.data ?? body).objects;
  expect(objects, 'the permissions answer carries no objects map').toBeTruthy();
  return objects;
};

beforeAll(async () => {
  verify = await hotcrmStack();
  for (const key of PERSONAS) {
    const member = DemoOrgStaffing.find((m) => m.key === key)!;
    const positions = [...member.positions];
    const sets = positions.flatMap((p) => CrmPositions.find((c) => c.name === p)?.permissionSets ?? []);
    const person = await signUpPerson(verify, `${key}@nav-audience.test`, {
      name: `Nav ${key}`, positions, permissionSets: sets,
    });
    who[key] = { ...person, positions, objects: await permissionsOf(person.token) };
  }
  // Staffed by nobody in the demo, so signed up here the same way (#2338 item 1).
  const marketer = await signUpPerson(verify, 'marketing_user@nav-audience.test', {
    name: 'Nav marketing_user', positions: ['crm_marketing_user'],
    permissionSets: CrmPositions.find((c) => c.name === 'crm_marketing_user')?.permissionSets ?? [],
  });
  who.marketing_user = { ...marketer, positions: ['crm_marketing_user'], objects: await permissionsOf(marketer.token) };
  // Finance (#2465): asked only which apps its launcher offers.
  const accountant = await signUpPerson(verify, 'ar_accountant@nav-audience.test', {
    name: 'Nav ar_accountant', positions: ['crm_ar_accountant'],
    permissionSets: CrmPositions.find((c) => c.name === 'crm_ar_accountant')?.permissionSets ?? [],
  });
  // The finance controller (#3304): reads every deal, holds no sales position.
  const controller = await signUpPerson(verify, 'finance_controller@nav-audience.test', {
    name: 'Nav finance_controller', positions: ['crm_finance_controller'],
    permissionSets: CrmPositions.find((c) => c.name === 'crm_finance_controller')?.permissionSets ?? [],
  });
  who.finance_controller = { ...controller, positions: ['crm_finance_controller'], objects: await permissionsOf(controller.token) };
  who.ar_accountant = { ...accountant, positions: ['crm_ar_accountant'], objects: await permissionsOf(accountant.token) };
  const token = await verify.signIn();
  const context = (await verify.contextFor(token)) as Rec;
  who.admin = {
    token,
    id: String(context.userId),
    positions: (context.positions ?? []) as string[],
    objects: await permissionsOf(token),
  };
}, 180_000);

/**
 * The entries `persona` is shown in `app` (its home app by default), in
 * sidebar order; `before` evaluates the entries it names with those gates
 * instead.
 */
const shownTo = (persona: string, before?: Record<string, unknown>, app: AppName = homeOf(persona)): string[] => {
  const p = who[persona]!;
  return TREES[app].leaves.filter((n) => {
    if (n.type === 'object' && p.objects[n.objectName]?.allowRead !== true) return false;
    const visible = before && n.id in before ? before[n.id] : n.visible;
    if (visible === undefined) return true;
    const result = ExpressionEngine.evaluate<boolean>(visible as never, {
      user: { id: p.id, positions: p.positions },
      permissions: p.objects as never,
    });
    expect(result.ok, `${n.id}.visible did not evaluate for ${persona}: ${JSON.stringify(result)}`).toBe(true);
    return (result as Rec).value === true;
  }).map((n) => n.id as string);
};

/**
 * Where `persona` lands in `app`, the way the console's app root chooses
 * (#2740, spec `app.landing`, read by the console since objectstack#28450):
 * the first entry of the app's `landing` whose `visible` holds for the member
 * and whose `item` the member is shown, else the first entry shown. A
 * `visible` that faults passes its entry over, as the console does. `before`
 * is handed to `shownTo`.
 */
const landsOn = (persona: string, before?: Record<string, unknown>, app: AppName = homeOf(persona)): string => {
  const p = who[persona]!;
  const shown = shownTo(persona, before, app);
  for (const entry of (servedApp(app).landing ?? []) as Rec[]) {
    const result = ExpressionEngine.evaluate<boolean>(entry.visible as never, {
      user: { id: p.id, positions: p.positions },
      permissions: p.objects as never,
    });
    if (result.ok && (result as Rec).value === true && shown.includes(entry.item)) return entry.item as string;
  }
  return shown[0]!;
};

describe('a sales rep is not shown the service entries (#2244)', () => {
  it('reads a real served tree that carries all six entries', () => {
    expect(LEAVES.length).toBeGreaterThan(20);
    expect(SERVICE_ONLY.filter((id) => !LEAVES.some((n) => n.id === id))).toEqual([]);
  });

  it('both demo reps hold the sales_rep position and read cases, so the position is what hides them', () => {
    for (const rep of REPS) {
      expect(who[rep]!.positions, rep).toContain('crm_sales_rep');
      expect(who[rep]!.objects.crm_case?.allowRead, rep).toBe(true);
    }
  });

  it('all six live in the Service app since #2417', () => {
    expect(SERVICE_ONLY.filter((id) => !TREES.crm_service.leaves.some((n) => n.id === id))).toEqual([]);
  });

  it.each(REPS)('%s is shown none of the six, in either app', (rep) => {
    expect(shownTo(rep).filter((id) => SERVICE_ONLY.includes(id))).toEqual([]);
    expect(shownTo(rep, undefined, 'crm_service').filter((id) => SERVICE_ONLY.includes(id))).toEqual([]);
  });

  it.each(['sales_manager', 'service_agent', 'service_manager', 'admin'])(
    '%s is shown all six, as before',
    (persona) => {
      expect(who[persona]!.positions, persona).not.toContain('crm_sales_rep');
      expect(SERVICE_ONLY.filter((id) => !shownTo(persona, undefined, 'crm_service').includes(id))).toEqual([]);
    },
  );

  it('the two reps are shown the same sidebar', () => {
    expect(shownTo('eu_rep')).toEqual(shownTo('na_rep'));
  });
});

describe("no other persona's sidebar or landing moves (#2060 item 5, #2244)", () => {
  const ALL = [...PERSONAS, 'admin'];

  it('the pre-#2244 gates showed every persona all six (a rep included), so the comparison is real', () => {
    for (const persona of ALL) {
      expect(SERVICE_ONLY.filter((id) => !shownTo(persona, BEFORE, 'crm_service').includes(id)), persona).toEqual([]);
    }
  });

  it.each(['sales_manager', 'service_agent', 'service_manager', 'admin'])('%s is shown exactly the sidebar it was shown before, in both apps', (persona) => {
    for (const app of ['crm_enterprise', 'crm_service'] as const) {
      expect(shownTo(persona, undefined, app), app).toEqual(shownTo(persona, BEFORE, app));
    }
  });

  it.each(REPS)('%s is shown its old sidebar less the six, nothing else, in both apps', (rep) => {
    for (const app of ['crm_enterprise', 'crm_service'] as const) {
      expect(shownTo(rep, undefined, app), app).toEqual(shownTo(rep, BEFORE, app).filter((id) => !SERVICE_ONLY.includes(id)));
    }
  });

  it.each(ALL)('%s lands where it landed before', (persona) => {
    expect(landsOn(persona)).toBe(landsOn(persona, BEFORE));
  });

  // The ruled homes, one per persona: the app's order, and its `landing` for a rep (#2740).
  it.each([
    ['na_rep', 'nav_deals_rep'],
    ['eu_rep', 'nav_deals_rep'],
    ['sales_manager', 'nav_home'],
    ['service_agent', 'nav_service_dashboard'],
    ['service_manager', 'nav_service_dashboard'],
    ['admin', 'nav_home'],
    ['marketing_user', 'nav_home'],
  ])('%s lands on %s', (persona, landing) => {
    expect(landsOn(persona)).toBe(landing);
  });
});

/**
 * A rep lands on their own open deals, by the app's `landing` (#2740, maintainer ruling
 * 「1b、同意 landing、两点确认、W1」, hotcrm#2740 comment 7181610829).
 *
 * A rep used to land, by order, on the custom home page that came second
 * after Home. The cleanup of HotCRM's custom pages deleted it, and order alone
 * would then open a rep's Sales app on Leads, the first entry a rep is shown.
 * The app declares the rep's landing instead, on the deals they own; every
 * other persona has no entry and keeps the landing the order gives it.
 */
describe("a rep lands on their own open deals by the app's landing; no other persona's landing moves (#2740)", () => {
  const OTHERS = ['sales_manager', 'admin', 'marketing_user'];

  it('the Sales app declares one landing entry, for the rep position, on the entry for their own open deals', () => {
    const landing = (servedApp('crm_enterprise').landing ?? []) as Rec[];
    expect(landing.map((e) => [e.item, e.visible?.source ?? e.visible])).toEqual([
      ['nav_deals_rep', '"crm_sales_rep" in current_user.positions'],
    ]);
    expect(TREES.crm_enterprise.leaves.find((n) => n.id === 'nav_deals_rep')).toMatchObject({
      type: 'object', objectName: 'crm_opportunity', viewName: 'my_open_deals',
    });
  });

  it.each(REPS)('%s is not shown Home, so order alone would open on Leads; the landing opens their own open deals', (rep) => {
    expect(shownTo(rep)).not.toContain('nav_home');
    expect(shownTo(rep)[0]).toBe('nav_lead');
    expect(shownTo(rep)).toContain('nav_deals_rep');
    expect(landsOn(rep)).toBe('nav_deals_rep');
  });

  it.each(OTHERS)('%s holds no rep position, so the entry passes it over and it lands on Home, its first entry shown', (persona) => {
    expect(who[persona]!.positions).not.toContain('crm_sales_rep');
    expect(shownTo(persona)[0]).toBe('nav_home');
    expect(landsOn(persona)).toBe('nav_home');
  });

  it.each(['service_agent', 'service_manager'])('%s, opening the Sales app by its address, still lands on Leads', (persona) => {
    expect(landsOn(persona, undefined, 'crm_enterprise')).toBe('nav_lead');
  });
});

describe('a service persona lands on Service Overview again (#2262)', () => {
  const SERVICE = ['service_agent', 'service_manager'];
  const PINNED = ['nav_home'];

  it.each(SERVICE)('%s reads opportunities (crm_user, since #2231), so its position is what hides Home', (persona) => {
    expect(who[persona]!.positions).toContain(`crm_${persona}`);
    expect(who[persona]!.objects.crm_opportunity?.allowRead).toBe(true);
  });

  // Asked in the Sales app, where Home lives: the service personas'
  // launcher no longer offers it (#2417), but its address still opens it.
  it.each(SERVICE)('the gates before #2262 opened %s on Home', (persona) => {
    expect(shownTo(persona, BEFORE_2262, 'crm_enterprise')[0]).toBe('nav_home');
  });

  it.each(SERVICE)('%s is shown its old sidebar less Home, nothing else', (persona) => {
    expect(shownTo(persona, undefined, 'crm_enterprise')).toEqual(
      shownTo(persona, BEFORE_2262, 'crm_enterprise').filter((id) => !PINNED.includes(id)),
    );
  });

  it.each([...REPS, 'sales_manager', 'admin'])('%s is shown exactly the sidebar it was shown before', (persona) => {
    expect(shownTo(persona)).toEqual(shownTo(persona, BEFORE_2262));
  });
});

describe('a service persona is not shown Sales Performance (#2268)', () => {
  const SERVICE = ['service_agent', 'service_manager'];
  const OTHERS = [...REPS, 'sales_manager', 'admin'];

  it('reads a real served tree that carries the entry', () => {
    expect(OPPORTUNITY_ONLY.filter((id) => !LEAVES.some((n) => n.id === id))).toEqual([]);
  });

  // It lives in the Sales app, so it is asked there (#2417).
  const SALES = 'crm_enterprise';

  it.each(SERVICE)('the gate before #2268 showed it to %s, who reads opportunities through crm_user', (persona) => {
    expect(who[persona]!.objects.crm_opportunity?.allowRead).toBe(true);
    expect(OPPORTUNITY_ONLY.filter((id) => !shownTo(persona, BEFORE_2268, SALES).includes(id))).toEqual([]);
  });

  it.each(SERVICE)('%s is not shown it', (persona) => {
    expect(shownTo(persona, undefined, SALES).filter((id) => OPPORTUNITY_ONLY.includes(id))).toEqual([]);
  });

  it.each(SERVICE)('%s is shown its old sidebar less that entry, nothing else, and the other object entries stay', (persona) => {
    const shown = shownTo(persona, undefined, SALES);
    expect(shown).toEqual(shownTo(persona, BEFORE_2268, SALES).filter((id) => !OPPORTUNITY_ONLY.includes(id)));
    // Opportunities left with #2367 (the #3304 block below); the rest stay.
    expect(shown).toEqual(expect.arrayContaining(['nav_lead', 'nav_account', 'nav_contact']));
  });

  it.each(SERVICE)('%s still lands on Service Overview', (persona) => {
    expect(landsOn(persona)).toBe('nav_service_dashboard');
  });

  it.each(OTHERS)('%s is shown it and exactly the sidebar it was shown before', (persona) => {
    const shown = shownTo(persona);
    expect(OPPORTUNITY_ONLY.filter((id) => !shown.includes(id))).toEqual([]);
    expect(shown).toEqual(shownTo(persona, BEFORE_2268));
  });
});

/**
 * What each persona is shown of the Sales menu (#3304), in order.
 *
 * Opportunities is two entries with one label: a rep's opens their own open
 * deals, everyone else's all deals. Their gates are exact complements, so
 * nobody is shown both, and the two service positions are shown neither, as
 * since #2367: they read opportunities through `crm_user` (#2231) and own none.
 */
describe('the Sales menu, persona by persona (#3304)', () => {
  const SALES = 'crm_enterprise';
  const DEALS = ['nav_deals_rep', 'nav_opportunity'];

  it.each(REPS)('%s is shown 4 groups and 17 entries, in the settled order', (rep) => {
    // The server drops the Admin Manual from the tree it serves whoever lacks
    // `setup.access`; the composed tree read here still carries it.
    const shown = shownTo(rep, undefined, SALES).filter((id) => id !== 'nav_help_admin');
    const groups = TREES[SALES].nav.map((n) => [
      n.label, (n.type === 'group' ? (n.children as Rec[]) : [n]).filter((c) => shown.includes(c.id)).map((c) => c.label),
    ]).filter(([, labels]) => labels!.length > 0);
    expect(groups).toEqual([
      ['Sales', ['Leads', 'Accounts', 'Contacts', 'Opportunities', 'Orders', 'Contracts', 'Quotes', 'My Tasks', 'My Calendar']],
      ['Invoicing and Collection', ['Payment Plans', 'Invoice Requests']],
      ['Analytics', ['Sales Performance', 'Forecasts', 'Sales Activity', 'All Reports']],
      ['More', ['User Manual', 'Products']],
    ]);
    expect(shown).toHaveLength(17);
  });

  it.each([
    ['na_rep', ['nav_deals_rep']],
    ['eu_rep', ['nav_deals_rep']],
    ['sales_manager', ['nav_opportunity']],
    ['admin', ['nav_opportunity']],
    ['finance_controller', ['nav_opportunity']],
    ['marketing_user', ['nav_opportunity']],
    ['service_agent', []],
    ['service_manager', []],
  ])('%s is shown %j for Opportunities', (persona, entries) => {
    expect(who[persona]!.objects.crm_opportunity?.allowRead).toBe(true);
    expect(shownTo(persona, undefined, SALES).filter((id) => DEALS.includes(id))).toEqual(entries);
  });

  it('whoever holds the rep position beside another one is shown the rep\'s entry alone, and lands on it', () => {
    for (const other of ['crm_sales_manager', 'crm_finance_controller', 'crm_service_agent']) {
      who.two_hats = { ...who.na_rep!, positions: [...who.na_rep!.positions, other] };
      expect(shownTo('two_hats').filter((id) => DEALS.includes(id)), other).toEqual(['nav_deals_rep']);
      expect(landsOn('two_hats'), other).toBe('nav_deals_rep');
    }
  });

  it.each([
    ['na_rep', false], ['sales_manager', true], ['finance_controller', false],
    ['service_agent', false], ['marketing_user', false], ['admin', true],
  ])('%s may edit price books and is offered them: %s', (persona, edits) => {
    expect(who[persona]!.objects.crm_price_book?.allowEdit === true).toBe(edits);
    expect(shownTo(persona, undefined, SALES).includes('nav_price_book')).toBe(edits);
  });
});

/**
 * Service Overview is offered only to a member who reads cases (#2338 item 1).
 *
 * The console prunes an object entry by read access, but not a dashboard
 * entry. The marketing user reads no cases, so Cases and My Cases were already
 * pruned from their sidebar, while Service Overview, gated on the rep position
 * alone (`BEFORE_2338`), was offered and refused every tile (measured on
 * 18.2.0). It now asks the read question the case reports ask.
 */
describe('a member who reads no cases is not offered Service Overview (#2338 item 1)', () => {
  const BEFORE_2338: Record<string, unknown> = { nav_service_dashboard: P`!("crm_sales_rep" in current_user.positions)` };
  const OTHERS = [...PERSONAS, 'admin'];

  it('the marketing user reads no cases and holds no sales_rep position', () => {
    expect(who.marketing_user!.objects.crm_case?.allowRead === true).toBe(false);
    expect(who.marketing_user!.positions).not.toContain('crm_sales_rep');
  });

  // Asked in the Service app, where Service Overview lives since #2417.
  it('the gate before #2338 offered them Service Overview, beside no Cases and no My Cases', () => {
    const before = shownTo('marketing_user', BEFORE_2338, 'crm_service');
    expect(before).toContain('nav_service_dashboard');
    expect(before).not.toContain('nav_case');
    expect(before).not.toContain('nav_my_cases');
  });

  it('they are shown their old sidebar less Service Overview, nothing else', () => {
    expect(shownTo('marketing_user', undefined, 'crm_service')).toEqual(
      shownTo('marketing_user', BEFORE_2338, 'crm_service').filter((id) => id !== 'nav_service_dashboard'),
    );
  });

  it.each(OTHERS)('%s is shown exactly the sidebar it was shown before, in the Service app', (persona) => {
    expect(shownTo(persona, undefined, 'crm_service')).toEqual(shownTo(persona, BEFORE_2338, 'crm_service'));
  });
});

/**
 * A member who holds no HotCRM grant lands on the platform's access page, not
 * on Service Overview (#2250, the HotCRM half of objectstack#25338).
 *
 * WHO. On a managed environment an invited member is created holding the
 * platform baseline (`member_default`) alone, and `crm_user` reaches them only
 * once an administrator accepts the package's suggestion (#2231). Until then
 * they read none of the app's objects. The shared boot cannot model them: it
 * hands every member `crm_user` as the self-hosted baseline. So this block
 * boots the app with the platform's SecurityPlugin built bare, exactly as
 * `test/default-permission-set.test.ts` models a managed environment, from a
 * fresh build of the configuration (one configuration holds one live kernel).
 *
 * WHAT THE CONSOLE DOES. Since objectui#13347 (in the 18.1.0 console) the app
 * root asks one question before any landing is chosen: does the app name
 * objects in its navigation, and may the member read none of them? On a yes
 * it renders the platform's "Nothing in HotCRM is available to you yet" page
 * (`data-reason="no-readable-object"`) instead of opening the first entry
 * shown. The gates above never get a say. So the HotCRM half needs no gate of
 * its own, and ⛔ HotCRM authors no access page: what this pins is the app's
 * own fact that such a member reads none of the objects its served tree
 * names, which is what hands them to the platform. Measured in a browser on
 * 18.1.0: the member opens `/_console/` and lands on that page.
 *
 * `landingOf` is that order of questions: the platform's page when every
 * object the served tree names is unread, otherwise `landsOn` (the app's
 * `landing`, then the first entry shown).
 */
const PLATFORM_ACCESS_PAGE = 'platform:no-readable-object';
/** The objects an app's served tree names: the console asks its question per app. */
const namedObjects = (app: AppName): string[] =>
  [...new Set(TREES[app].leaves.filter((n) => n.type === 'object').map((n) => n.objectName as string))];
const NAMED_OBJECTS = [...new Set(APPS.flatMap(namedObjects))];

const landingOf = (persona: string, app: AppName = homeOf(persona)): string => {
  const p = who[persona]!;
  if (namedObjects(app).every((o) => p.objects[o]?.allowRead !== true)) return PLATFORM_ACCESS_PAGE;
  return landsOn(persona, undefined, app);
};

describe('a member with no HotCRM grant lands on the platform access page (#2250)', () => {
  let managed: VerifyStack;

  beforeAll(async () => {
    managed = await bootStack(await buildArtifactAgain(), bootOptions({ security: new SecurityPlugin() }));
    const person = await signUpPerson(managed, 'no-grant@nav-audience.test', { name: 'Nav no grant' });
    const res = await managed.apiAs(person.token, 'GET', '/auth/me/permissions');
    expect(res.status, await res.clone().text()).toBe(200);
    const body: Rec = await res.json();
    expect((body.data ?? body).permissionSets, 'the managed boot must hand this member no HotCRM set').not.toContain('crm_user');
    const context = (await managed.contextFor(person.token)) as Rec;
    who.no_grant = {
      ...person,
      positions: (context.positions ?? []) as string[],
      objects: (body.data ?? body).objects,
    };
  }, 180_000);

  afterAll(() => managed?.stop());

  it('the served tree names objects, so the console asks the question at all', () => {
    expect(NAMED_OBJECTS.length).toBeGreaterThan(10);
    expect(NAMED_OBJECTS).toEqual(expect.arrayContaining(['crm_case', 'crm_account', 'crm_opportunity']));
  });

  it('the member reads none of them', () => {
    expect(NAMED_OBJECTS.filter((o) => who.no_grant!.objects[o]?.allowRead === true)).toEqual([]);
  });

  // Service Overview was the reported first screen. Since #2338 it asks for
  // case read, so the gates alone now open the app further down, on Sales
  // Activity, which carries no gate and which the platform page preempts.
  it('the gates alone would open the app on a HotCRM entry: Sales Activity since #3304', () => {
    expect(shownTo('no_grant')).not.toContain('nav_service_dashboard');
    expect(shownTo('no_grant')[0]).toBe('nav_activity_dashboard');
  });

  it('so the member lands on the platform access page, not on any HotCRM entry, in every app', () => {
    for (const app of APPS) expect(landingOf('no_grant', app), app).toBe(PLATFORM_ACCESS_PAGE);
  });

  it.each([
    ['na_rep', 'nav_deals_rep'],
    ['eu_rep', 'nav_deals_rep'],
    ['sales_manager', 'nav_home'],
    ['service_agent', 'nav_service_dashboard'],
    ['service_manager', 'nav_service_dashboard'],
    ['admin', 'nav_home'],
  ])('%s still lands on %s', (persona, landing) => {
    expect(landingOf(persona)).toBe(landing);
    expect(landingOf(persona)).toBe(landsOn(persona));
  });
});

/**
 * Which apps each persona's launcher offers (#2417).
 *
 * Visibility, not access: the permission sets' `tabPermissions` make
 * `/me/apps` (what the launcher and the app switcher draw) leave an app out,
 * and its address still opens it. Sets merge most-visible-wins, and every
 * member also holds `crm_user`, which says nothing about apps, so a set's
 * `hidden` is not undone by it (measured on 18.3.0 in a browser, the
 * screenshots are on the PR).
 */
describe("each persona's launcher offers the apps its work needs (#2417, #2465, #2316)", () => {
  const appsOf = async (persona: string): Promise<string[]> => {
    const res = await verify.apiAs(who[persona]!.token, 'GET', '/me/apps');
    expect(res.status, await res.clone().text()).toBe(200);
    const body: Rec = await res.json();
    const list = ((body.data ?? body).apps ?? body.data ?? body) as Rec[];
    // An app at `active: false` is still in this answer, marked; the console draws
    // it on no launcher (walked in a browser, #3303).
    return list.filter((a) => a.active !== false).map((a) => String(a.name)).filter((name) => (APPS as readonly string[]).includes(name)).sort();
  };

  it.each([
    ['na_rep', ['crm_enterprise']],
    ['eu_rep', ['crm_enterprise']],
    // Nobody is offered the Service or the Marketing app since #3303: both are
    // `active: false`. Expenses is on everybody's launcher and is not in APPS.
    ['sales_manager', ['crm_enterprise', 'crm_o2c']],
    ['service_agent', []],
    ['service_manager', []],
    ['marketing_user', ['crm_enterprise']],
    // Finance works in Order to Cash alone (#2465).
    ['ar_accountant', ['crm_o2c']],
    ['admin', ['crm_enterprise', 'crm_o2c']],
  ])('%s is offered %j', async (persona, apps) => {
    expect(await appsOf(persona)).toEqual(apps);
  });

  it.each(['na_rep', 'service_agent', 'ar_accountant'])('an app left off the launcher still opens for %s by its name: visibility, not access', async (persona) => {
    for (const app of APPS) {
      const res = await verify.apiAs(who[persona]!.token, 'GET', `/meta/app/${app}`);
      expect(res.status, `${persona} ${app}: ${await res.clone().text()}`).toBe(200);
    }
  });
});
