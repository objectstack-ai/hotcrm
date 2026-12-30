// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import {
  allProfiles, appStack, CrmPositions, compositionPositions, expenseStack, packageStacks, psaEnabled, psaStack, withoutPsaGrants,
} from '../objectstack.composition';
import artifact from '../objectstack.config';
import { resolvePsaEnabled, PSA_ENV_VAR } from '../src/sales/data/index';
import { expenseFlows, expenseFlowsWith, expenseViews } from '../src/expense';
import { withColumns, withEntryGuards } from '../src/expense/_add-ons';
import { PsaExpenseAddOns } from '../src/psa';
import { PSA_APPS, PSA_OBJECTS, PSA_ON, PSA_POSITIONS, PSA_SETS } from './helpers/psa-composition';

type Rec = Record<string, any>;

/**
 * ═══ The Project Delivery switch (hotcrm#3214) ═══
 *
 * The default package ships without Project Delivery
 * (`app.objectstack.hotcrm.psa`); `HOTCRM_PSA=on` builds it back, and the
 * source stays in `src/psa/`. This file pins the switch itself, what the
 * default build leaves out, and that the expense module no longer carries
 * anything of the module; it runs in both CI legs. The upgrade of an install
 * that ran the module is `test/psa-optional-upgrade.test.ts`.
 */

const PSA_ID = 'app.objectstack.hotcrm.psa';
const names = (list: readonly Rec[] | undefined): string[] => (list ?? []).map((item) => String(item.name)).sort();
const served: Rec[] = (appStack.permissions ?? []) as Rec[];
const sets = (): Rec[] => Object.values(allProfiles) as Rec[];

describe('the switch: HOTCRM_PSA, off unless on', () => {
  it.each([['', false], ['  ', false], ['off', false], ['on', true], [' on ', true]] as const)(
    '%j reads %s', (raw, enabled) => expect(resolvePsaEnabled(raw)).toBe(enabled),
  );

  it.each(['On', 'true', '1', 'yes', 'psa'])('%j is refused, naming the variable and the values it takes', (raw) => {
    expect(() => resolvePsaEnabled(raw)).toThrow(new RegExp(`${PSA_ENV_VAR}="${raw}".*off, on`));
  });

  it('this build read the variable the suite reads, so the two legs cannot cross', () => {
    expect(psaEnabled).toBe(PSA_ON);
    expect(psaEnabled).toBe(resolvePsaEnabled(process.env[PSA_ENV_VAR]));
  });
});

describe('the suite\'s names for what Project Delivery brings are the module\'s own', () => {
  it('its eight objects and its app', () => {
    expect([...PSA_OBJECTS].sort()).toEqual(names(psaStack.objects as Rec[]));
    expect([...PSA_APPS].sort()).toEqual(names(psaStack.apps as Rec[]));
  });

  it('its two sets, and the four positions that hand them out', () => {
    expect([...PSA_SETS].sort()).toEqual(['project_manager', 'project_member']);
    const handing = CrmPositions.filter((p) => ((p.permissionSets ?? []) as string[]).some((s) => PSA_SETS.includes(s)));
    expect(names(handing as Rec[])).toEqual([...PSA_POSITIONS].sort());
  });
});

describe('what the build carries', () => {
  it(`${PSA_ON ? 'with' : 'without'} the Project Delivery package, app, objects and flows`, () => {
    const ids = ((artifact as Rec).packages as Rec[]).map((p) => p.manifest?.id);
    expect(ids.includes(PSA_ID)).toBe(PSA_ON);
    expect(packageStacks.some((s) => (s as Rec).manifest?.id === PSA_ID)).toBe(PSA_ON);
    const objects = packageStacks.flatMap((s) => names((s as Rec).objects));
    for (const object of PSA_OBJECTS) expect(objects.includes(object), object).toBe(PSA_ON);
    const apps = packageStacks.flatMap((s) => names((s as Rec).apps));
    expect(apps.includes('crm_psa')).toBe(PSA_ON);
  });

  it(`${PSA_ON ? 'with' : 'without'} the two delivery sets and the four positions`, () => {
    for (const set of PSA_SETS) expect(names(served).includes(set), set).toBe(PSA_ON);
    expect(names(served)).toEqual(names(sets().filter((s) => PSA_ON || !PSA_SETS.includes(s.name))));
    const positions = names(compositionPositions as Rec[]);
    for (const position of PSA_POSITIONS) expect(positions.includes(position), position).toBe(PSA_ON);
    expect(names((appStack as Rec).positions)).toEqual(positions);
    expect(positions, 'Finance Controller stays: its set keeps the expense standards and works invoices').toContain('crm_finance_controller');
  });

  it('no served set names anything the build does not carry: no object grant, field row or tab row of the module', () => {
    const extensionKeys = ((psaStack.objectExtensions ?? []) as Rec[]).flatMap((e) => Object.keys(e.fields ?? {}).map((f) => `${e.extend}.${f}`));
    const leaks = served.flatMap((set) => [
      ...Object.keys(set.objects ?? {}).filter((k) => PSA_OBJECTS.includes(k)),
      ...Object.keys(set.fields ?? {}).filter((k) => PSA_OBJECTS.includes(k.split('.')[0]!) || extensionKeys.includes(k)),
      ...Object.keys(set.tabPermissions ?? {}).filter((k) => PSA_APPS.includes(k)),
    ].map((k) => `${String(set.name)}: ${k}`));
    if (PSA_ON) expect(leaks.length, 'anti-phantom: the full build carries the grants').toBeGreaterThan(0);
    else expect(leaks).toEqual([]);
  });

  it('the app\'s locale packs label no set or position the build does not carry', () => {
    const packs = ((appStack.translations ?? []) as Rec[]).flatMap((bundle) => Object.values(bundle) as Rec[]);
    expect(packs.length).toBeGreaterThan(0);
    const labelled = (key: 'permissions' | 'positions', name: string) => packs.some((pack) => name in (pack[key] ?? {}));
    for (const set of PSA_SETS) expect(labelled('permissions', set), set).toBe(PSA_ON);
    for (const position of PSA_POSITIONS) expect(labelled('positions', position), position).toBe(PSA_ON);
  });
});

describe('withoutPsaGrants: a set with the module\'s rows taken out, derived from the module', () => {
  const finance = sets().find((s) => s.name === 'finance_controller')!;
  const stripped = withoutPsaGrants(finance as never, psaStack) as Rec;

  it('takes out the object grants, field rows and the tab row the module brings', () => {
    expect(Object.keys(finance.objects), 'anti-phantom: the authored set grants a project').toContain('crm_project');
    expect(Object.keys(stripped.objects).filter((k) => PSA_OBJECTS.includes(k))).toEqual([]);
    expect(Object.keys(stripped.fields ?? {}).filter((k) => PSA_OBJECTS.includes(k.split('.')[0]!))).toEqual([]);
    expect(Object.keys(finance.fields ?? {}), 'anti-phantom: the expense\'s Billed On, a field the module adds').toContain('crm_expense.crm_billing_milestone');
    expect(Object.keys(stripped.fields ?? {})).not.toContain('crm_expense.crm_billing_milestone');
  });

  it('keeps every other row, as authored', () => {
    for (const [key, row] of Object.entries(finance.objects as Rec)) {
      if (!PSA_OBJECTS.includes(key)) expect(stripped.objects[key], key).toBe(row);
    }
    expect(stripped.name).toBe(finance.name);
    expect(stripped.description).toBe(finance.description);
  });

  it('returns a set that names nothing of the module unchanged, by identity', () => {
    const plain = sets().find((s) => !Object.keys(s.objects ?? {}).some((k) => PSA_OBJECTS.includes(k))
      && !Object.keys(s.tabPermissions ?? {}).some((k) => PSA_APPS.includes(k))
      && !Object.keys(s.fields ?? {}).some((k) => PSA_OBJECTS.includes(k.split('.')[0]!) || k === 'crm_expense.crm_billing_milestone'))!;
    expect(plain, 'anti-phantom: some authored set names nothing of the module').toBeDefined();
    expect(withoutPsaGrants(plain as never, psaStack)).toBe(plain);
  });
});

describe('the expense module carries nothing of the module of its own; the module hands it over (the inversion of hotcrm#2575)', () => {
  const columnsOf = (stack: Rec, object: string, view: string): string[] => {
    const group = (stack.views as Rec[]).find((v) => v.list?.data?.object === object);
    const list = view === 'list' ? group?.list : group?.listViews?.[view];
    return ((list?.columns ?? []) as unknown[]).map((c) => (typeof c === 'string' ? c : String((c as Rec).field)));
  };

  it('its authored views and flows spell no crm_project', () => {
    expect(JSON.stringify(expenseViews).includes('crm_project')).toBe(false);
    expect(JSON.stringify(expenseFlows).includes('crm_project')).toBe(false);
  });

  it(`the built lists ${PSA_ON ? 'carry' : 'carry no'} the Project column`, () => {
    for (const add of PsaExpenseAddOns.columns) {
      const columns = columnsOf(expenseStack as Rec, add.object, add.view);
      expect(columns.length, `${add.object} ${add.view}: anti-phantom`).toBeGreaterThan(0);
      expect(columns.includes('crm_project'), `${add.object} ${add.view}`).toBe(PSA_ON);
      if (PSA_ON) expect(columns.indexOf('crm_project'), `${add.object} ${add.view}: after ${add.after}`).toBe(columns.indexOf(add.after) + 1);
    }
  });

  it('the module\'s columns go back where 7.1.0 had them, and a column that misses its place is refused', () => {
    const built = withColumns(expenseViews as Rec[], PsaExpenseAddOns.columns);
    for (const add of PsaExpenseAddOns.columns) {
      const columns = columnsOf({ views: built }, add.object, add.view);
      expect(columns.indexOf('crm_project'), `${add.object} ${add.view}`).toBe(columns.indexOf(add.after) + 1);
    }
    expect(JSON.stringify(expenseViews).includes('crm_project'), 'the authored views are not mutated').toBe(false);
    expect(() => withColumns(expenseViews as Rec[], [{ object: 'crm_expense', view: 'nope', after: 'name', column: { field: 'x' } }])).toThrow();
    expect(() => withColumns(expenseViews as Rec[], [{ object: 'crm_expense', view: 'list', after: 'nope', column: { field: 'x' } }])).toThrow();
  });

  it('the guard ANDs onto the two approvals\' start, and an unknown flow is refused', () => {
    const start = (flows: readonly Rec[], name: string): string => {
      const c = (flows.find((f) => f.name === name)!.nodes as Rec[]).find((n) => n.type === 'start')!.config.condition;
      return String(c?.source ?? c);
    };
    const guarded = expenseFlowsWith(PsaExpenseAddOns as never) as Rec[];
    for (const name of Object.keys(PsaExpenseAddOns.entryGuards)) {
      const authored = start(expenseFlows as Rec[], name);
      expect(start(guarded, name), name).toContain(authored);
      expect(start(guarded, name), name).toContain(String((PsaExpenseAddOns.entryGuards as Rec)[name].source));
    }
    expect(() => withEntryGuards(expenseFlows as never, { nope: (PsaExpenseAddOns.entryGuards as Rec).expense_report_approval })).toThrow();
  });

  it(`the registered approvals ${PSA_ON ? 'carry' : 'carry no'} the guard`, () => {
    for (const name of Object.keys(PsaExpenseAddOns.entryGuards)) {
      const flow = ((expenseStack.flows ?? []) as Rec[]).find((f) => f.name === name)!;
      expect(JSON.stringify(flow).includes('crm_project'), name).toBe(PSA_ON);
    }
  });
});

describe('the manifest presents five apps', () => {
  it('no project business function or tag', () => {
    const manifest = (artifact as Rec).manifest as Rec;
    expect(JSON.stringify(manifest.businessFunctions ?? [])).not.toMatch(/project/);
    expect(JSON.stringify(manifest.tags ?? [])).not.toMatch(/project|timesheet/);
    expect(String(manifest.description)).not.toMatch(/Project Delivery|project/i);
  });
});
