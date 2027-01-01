// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { bootOptions, buildArtifactAgain, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/** Node's built-in SQLite (the pinned `@types/node` does not declare `node:sqlite`). */
type SqliteFile = { prepare(sql: string): { get(...args: unknown[]): unknown; all(...args: unknown[]): unknown[] }; close(): void };
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as {
  DatabaseSync: new (file: string, options: { readOnly: boolean }) => SqliteFile;
};

/**
 * ═══ An install that ran Project Delivery takes the package without it (hotcrm#3214) ═══
 *
 * 7.1.0 shipped Project Delivery (`app.objectstack.hotcrm.psa`) in the
 * package; 7.2.0 does not (maintainer, 2026-12-30: taken out of the package,
 * no switch to put it back; its code is parked in `parked/project-delivery/`).
 * The upgrade an existing install takes is measured on one SQLite file,
 * booted twice, as a restart on a new package does it:
 *
 *  1. a 7.1.0-shaped install: today's package with a Project Delivery module
 *     composed onto it, with its app, its eight tables, the expense's Project
 *     field, the `project_manager` set and the Project Manager position, and a
 *     project manager who has a project and an expense on it;
 *  2. the 7.2.0 package on the same file: it boots clean, serves no Project
 *     Delivery package, app or object, and offers the manager the launcher of
 *     a member with no role; the eight tables, their rows and the expense's
 *     stored project stay in the file, unread. Nothing is dropped.
 *
 * The module in step 1 is a stand-in this file writes, not the parked code:
 * the parked code takes no part in the build. It carries what the upgrade
 * meets on disk (the package id, the app, the tables, the extension column,
 * the role rows), which is all step 2 reads. Putting the module back is not
 * measured: there is no supported way back in this package.
 */

const databaseFile = join(mkdtempSync(join(tmpdir(), 'hotcrm-project-delivery-upgrade-')), 'install.db');
const PASSWORD = 'Upgrade-Pass-2026!';
const PM_EMAIL = 'pm@project-delivery-upgrade.test';
const APP_ID = 'app.objectstack.hotcrm';
const PSA_ID = 'app.objectstack.hotcrm.psa';

const PSA_TABLES = ['crm_project', 'crm_project_member', 'crm_project_task', 'crm_project_budget', 'crm_project_budget_line', 'crm_rate_card', 'crm_timesheet', 'crm_time_entry'];

/** A field the way the compiled artifact spells one. */
const field = (label: string, type: string, extra: Rec = {}): Rec => ({
  label, type, required: false, searchable: false, multiple: false, unique: false,
  hidden: false, readonly: false, sortable: true, externalId: false, ...extra,
});
const lookup = (label: string, reference: string): Rec => field(label, 'lookup', { reference, deleteBehavior: 'set_null' });

/** Each stand-in table: a name and one lookup, so a row can say whose it is. */
const PSA_FIELDS: Record<string, Rec> = {
  crm_project: { crm_account: lookup('Account', 'crm_account') },
  crm_project_member: { crm_project: lookup('Project', 'crm_project') },
  crm_project_task: { crm_project: lookup('Project', 'crm_project') },
  crm_project_budget: { crm_project: lookup('Project', 'crm_project') },
  crm_project_budget_line: { crm_project_budget: lookup('Budget', 'crm_project_budget') },
  crm_rate_card: { cost_rate: field('Cost Rate', 'number') },
  crm_timesheet: { crm_project: lookup('Project', 'crm_project') },
  crm_time_entry: { crm_timesheet: lookup('Timesheet', 'crm_timesheet') },
};

const grant = (over: Rec = {}): Rec => ({
  allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false, ...over,
});

/**
 * The artifact as a 7.1.0-era install ran it: today's packages, with a
 * Project Delivery module before the app package and its roles in the app
 * package, as 7.1.0 held them (ADR-0130: the sets stay whole in the app).
 */
const withProjectDelivery = (base: Rec): Rec => {
  const packages = base.packages as Rec[];
  const template = packages.find((p) => p.manifest.id === `${APP_ID}.expense`)!.manifest;
  const standard = (template.objects as Rec[]).find((o) => o.name === 'crm_expense_standard')!;
  const objects = PSA_TABLES.map((name) => ({
    ...standard,
    name,
    label: name.slice('crm_'.length).replace(/_/g, ' '),
    pluralLabel: name.slice('crm_'.length).replace(/_/g, ' '),
    description: 'Project Delivery stand-in (hotcrm#3214 upgrade test).',
    fields: { owner_id: standard.fields.owner_id, name: field('Name', 'text', { maxLength: 200 }), ...PSA_FIELDS[name] },
    indexes: [],
    fieldGroups: undefined,
    highlightFields: undefined,
    nameField: 'name',
  }));
  const psa: Rec = {
    manifest: {
      id: PSA_ID,
      namespace: template.namespace,
      defaultDatasource: template.defaultDatasource,
      version: template.version,
      type: 'module',
      scope: template.scope,
      name: 'Project Delivery',
      description: 'Projects, staffing, time and budgets.',
      dependencies: { [APP_ID]: `^${template.version}` },
      engines: template.engines,
      requires: template.requires,
      objects,
      objectExtensions: [{ extend: 'crm_expense', fields: { crm_project: lookup('Project', 'crm_project') } }],
      apps: [{
        name: 'crm_psa', label: 'Project Delivery', description: 'Projects and their delivery', icon: 'briefcase',
        active: true, isDefault: false,
        navigation: [{
          id: 'group_projects', label: 'Projects', icon: 'briefcase', type: 'group', expanded: true,
          children: [{ id: 'nav_projects', label: 'Projects', icon: 'briefcase', type: 'object', objectName: 'crm_project' }],
        }],
      }],
    },
  };
  const app = packages.find((p) => p.manifest.id === APP_ID)!;
  const appWithRoles: Rec = {
    ...app,
    manifest: {
      ...app.manifest,
      permissions: [...(app.manifest.permissions as Rec[]), {
        name: 'project_manager', label: 'Project Manager', description: 'Delivery: runs projects (upgrade stand-in).', isDefault: false,
        objects: {
          ...Object.fromEntries(PSA_TABLES.map((t) => [t, grant({ allowCreate: true, allowEdit: true })])),
          crm_account: grant({ viewAllRecords: true }),
          crm_expense: grant({ allowCreate: true, allowEdit: true }),
        },
      }],
      positions: [...(app.manifest.positions as Rec[]), {
        name: 'crm_project_manager', label: 'Project Manager', description: 'Runs delivery projects (upgrade stand-in).',
        permissionSets: ['project_manager'], delegatable: false,
      }],
    },
  };
  return { ...base, packages: [...packages.filter((p) => p !== app), psa, appWithRoles] };
};

/** The artifact with every package at `version`, and the edges onto the app at it. */
const atVersion = (base: Rec, version: string): Rec => ({
  ...base,
  ...(base.manifest ? { manifest: { ...base.manifest, version } } : {}),
  packages: (base.packages as Rec[]).map((p) => ({
    ...p,
    manifest: {
      ...p.manifest,
      version,
      ...(p.manifest.dependencies
        ? { dependencies: Object.fromEntries(Object.keys(p.manifest.dependencies).map((id) => [id, `^${version}`])) }
        : {}),
    },
  })),
});

let live: VerifyStack | undefined;
const boot = async (artifact: Rec): Promise<VerifyStack> => {
  live = await bootStack(artifact as never, bootOptions({ databaseFile }));
  return live;
};
const stop = async (): Promise<void> => {
  await live?.stop();
  live = undefined;
};
afterAll(stop);

/** Read straight off the file, with no package between: what the install still stores. */
const onDisk = <T>(read: (db: SqliteFile) => T): T => {
  const db = new DatabaseSync(databaseFile, { readOnly: true });
  try {
    return read(db);
  } finally {
    db.close();
  }
};
const hasTable = (table: string): boolean =>
  onDisk((db) => Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table)));
const stored = (table: string, where = ''): Rec[] =>
  hasTable(table) ? onDisk((db) => db.prepare(`SELECT * FROM "${table}" ${where}`).all() as Rec[]) : [];

const packageIds = async (stack: VerifyStack): Promise<string[]> => {
  const res = await stack.apiAs(await stack.signIn(), 'GET', '/packages');
  const body = (await res.json()) as Rec;
  return ((body.data?.packages ?? []) as Rec[]).map((p) => String(p.manifest?.id)).filter((id) => id.startsWith(APP_ID));
};
const appsOf = async (stack: VerifyStack, token: string): Promise<string[]> => {
  const res = await stack.apiAs(token, 'GET', '/me/apps');
  expect(res.status, 'the launcher is served').toBe(200);
  const body = (await res.json()) as Rec;
  const list = ((body.data ?? body).apps ?? body.data ?? body) as Rec[];
  return list.map((a) => String(a.name)).filter((name) => name.startsWith('crm_')).sort();
};
const accountsReadBy = async (stack: VerifyStack, token: string): Promise<Rec[]> => {
  const body = (await (await stack.apiAs(token, 'GET', '/data/crm_account')).json()) as Rec;
  return (body.data ?? body.records ?? []) as Rec[];
};

let pm: Person;
let pmProject: string;
let expenseId: string;
const tablesBefore: Record<string, number> = {};

describe('an install that ran Project Delivery upgrades to the package without it (hotcrm#3214)', { timeout: 300_000 }, () => {
  it('7.1.0 with Project Delivery: a project manager, their project and an expense on it', async () => {
    const stack = await boot(atVersion(withProjectDelivery(await buildArtifactAgain() as Rec), '7.1.0'));
    expect(await packageIds(stack), 'fixture: the install runs Project Delivery').toContain(PSA_ID);
    const admin = await stack.signIn();
    const token = await stack.signUp(PM_EMAIL, PASSWORD, 'Upgrade PM');
    pm = { token, id: String((await stack.contextFor(token)).userId) };
    await stack.seed('sys_user_position', [{ user_id: pm.id, position: 'crm_project_manager' }]);
    await stack.seed('sys_user_permission_set', [{ user_id: pm.id, permission_set: 'project_manager' }]);
    expect(await appsOf(stack, pm.token), 'fixture: the manager works in Project Delivery').toContain('crm_psa');
    expect((await accountsReadBy(stack, pm.token)).length, 'fixture: the manager reads every account').toBeGreaterThan(0);

    const [account] = await stack.rows('crm_account', {});
    const [project] = await stack.seed('crm_project', [{ name: 'Upgrade Rollout', crm_account: account!.id, owner_id: pm.id }]);
    pmProject = String(project!.id);
    const [budget] = await stack.seed('crm_project_budget', [{ name: 'Baseline', crm_project: pmProject }]);
    await stack.seed('crm_project_budget_line', [{ name: 'Delivery', crm_project_budget: budget!.id }]);
    await stack.seed('crm_project_member', [{ name: 'Upgrade PM', crm_project: pmProject }]);
    await stack.seed('crm_project_task', [{ name: 'Kick-off', crm_project: pmProject }]);
    await stack.seed('crm_rate_card', [{ name: 'Senior', cost_rate: 50 }]);
    const [sheet] = await stack.seed('crm_timesheet', [{ name: 'Week 45', crm_project: pmProject, owner_id: pm.id }]);
    await stack.seed('crm_time_entry', [{ name: 'Monday', crm_timesheet: sheet!.id }]);
    const expense = await stack.hooks.run('crm_expense', 'insert', {
      name: 'Upgrade taxi', expense_date: '2026-11-02', category: 'travel', amount: 40, crm_project: pmProject,
    }, { as: admin });
    expenseId = String(expense.id);
    expect((await stack.rows('crm_expense', { id: expenseId }))[0]?.crm_project, 'fixture: the expense names the project').toBe(pmProject);
    await stop();
    for (const table of PSA_TABLES) {
      tablesBefore[table] = stored(table).length;
      expect(tablesBefore[table], `fixture: ${table} holds a row`).toBeGreaterThan(0);
    }
  });

  it('7.2.0 on the same file: a clean boot, no Project Delivery anywhere, and every row still stored', async () => {
    const stack = await boot(atVersion(await buildArtifactAgain() as Rec, '7.2.0'));
    expect(await packageIds(stack), 'the packages the upgrade installs').not.toContain(PSA_ID);
    const admin = await stack.signIn();
    expect((await stack.apiAs(admin, 'GET', '/meta/app/crm_psa')).status, 'the app is not served').toBe(404);
    expect((await stack.apiAs(admin, 'GET', '/meta/object/crm_project')).status, 'the object is not served').toBe(404);
    expect(await appsOf(stack, admin), 'no Project Delivery in the administrator\'s launcher').not.toContain('crm_psa');
    // The expense stays, without the field the absent module contributed.
    const [expense] = await stack.rows('crm_expense', { id: expenseId });
    expect(expense, 'the expense is kept').toBeDefined();
    const meta = (await (await stack.apiAs(admin, 'GET', '/meta/object/crm_expense')).json()) as Rec;
    expect(Object.keys(((meta.item ?? meta.data ?? meta).fields ?? {}) as Rec), 'the expense form has no Project').not.toContain('crm_project');

    // The manager: the position row stays, and names nothing the package
    // serves. They are in the state of a member nobody has given a role.
    const pmToken = await stack.signIn(PM_EMAIL, PASSWORD);
    const bare = await stack.signUp('bare@project-delivery-upgrade.test', PASSWORD, 'No Role');
    expect(await appsOf(stack, pmToken), 'the launcher of a member with no role').toEqual(await appsOf(stack, bare));
    expect(await appsOf(stack, pmToken)).not.toContain('crm_psa');
    expect(await accountsReadBy(stack, pmToken), 'no account of anyone else\'s').toEqual([]);
    expect((await stack.rows('sys_user_position', { user_id: pm.id })).map((r) => r.position), 'the position row is kept').toEqual(['crm_project_manager']);
    await stop();

    for (const table of PSA_TABLES) {
      expect(hasTable(table), `${table} is still in the file`).toBe(true);
      expect(stored(table).length, `${table}: no row was deleted`).toBe(tablesBefore[table]);
    }
    expect(stored('crm_expense', `WHERE id = '${expenseId}'`)[0]?.crm_project, 'the expense\'s project is still stored').toBe(pmProject);
  });
});
