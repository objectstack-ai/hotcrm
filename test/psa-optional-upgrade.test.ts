// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, afterAll } from 'vitest';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { bootStack, type VerifyStack } from '@objectstack/verify';
import { bootOptions, buildArtifactAgain, signUpPerson, type Person } from './helpers/verify-stack';
import { PSA_ENV_VAR } from '../src/sales/data/index';

type Rec = Record<string, any>;

/**
 * ═══ An install that ran Project Delivery takes the default package (hotcrm#3214) ═══
 *
 * 7.1.0 shipped Project Delivery (`app.objectstack.hotcrm.psa`) in the
 * package; the default package no longer does, and `HOTCRM_PSA=on` builds it
 * back. The upgrade an existing install takes is measured here on one SQLite
 * file, booted three times, as a restart on a new package does it:
 *
 *  1. the 7.1.0-era build (Project Delivery in it) with the demo projects, a
 *     project manager's own project and an expense on a project;
 *  2. the new default build on the same file: it boots clean, and the project
 *     tables and rows stay in the file, unread — nothing is dropped;
 *  3. the build with Project Delivery switched back on, on the same file:
 *     every project, the expense's project and the manager's access return.
 *
 * Each boot builds the artifact afresh with the switch set
 * (`buildArtifactAgain`), so this suite runs the same in either CI leg.
 */

const databaseFile = join(mkdtempSync(join(tmpdir(), 'hotcrm-psa-optional-')), 'install.db');
const PASSWORD = 'Upgrade-Pass-2026!';
const PM_EMAIL = 'pm@psa-optional-upgrade.test';
const before = process.env[PSA_ENV_VAR];

/** The artifact with every package's manifest at `version` — the same install, re-installed. */
const atVersion = (base: Rec, version: string): Rec => ({
  ...base,
  ...(base.manifest ? { manifest: { ...base.manifest, version } } : {}),
  packages: (base.packages as Rec[]).map((p) => ({ ...p, manifest: { ...p.manifest, version } })),
});

let live: VerifyStack | undefined;
const boot = async (psa: 'on' | 'off', version: string): Promise<VerifyStack> => {
  process.env[PSA_ENV_VAR] = psa;
  try {
    const fresh = await buildArtifactAgain();
    live = await bootStack(atVersion(fresh as Rec, version) as never, bootOptions({ databaseFile }));
    return live;
  } finally {
    if (before === undefined) delete process.env[PSA_ENV_VAR];
    else process.env[PSA_ENV_VAR] = before;
  }
};
const stop = async (): Promise<void> => {
  await live?.stop();
  live = undefined;
};
afterAll(async () => {
  await stop();
  // The next suite in this worker builds the artifact as its leg sets it.
  if (before === undefined) delete process.env[PSA_ENV_VAR];
  else process.env[PSA_ENV_VAR] = before;
});

/** A table's rows read straight off the file, with no package between: what the install still stores. */
const stored = (table: string, where = ''): Rec[] => {
  const db = new DatabaseSync(databaseFile, { readOnly: true });
  try {
    const exists = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table);
    if (!exists) return [];
    return db.prepare(`SELECT * FROM "${table}" ${where}`).all() as Rec[];
  } finally {
    db.close();
  }
};
const hasTable = (table: string): boolean => {
  const db = new DatabaseSync(databaseFile, { readOnly: true });
  try {
    return Boolean(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
  } finally {
    db.close();
  }
};

const packageIds = async (stack: VerifyStack): Promise<string[]> => {
  const res = await stack.apiAs(await stack.signIn(), 'GET', '/packages');
  const body = (await res.json()) as Rec;
  return ((body.data?.packages ?? []) as Rec[]).map((p) => String(p.manifest?.id)).filter((id) => id.startsWith('app.objectstack.hotcrm'));
};
const appsOf = async (stack: VerifyStack, token: string): Promise<string[]> => {
  const res = await stack.apiAs(token, 'GET', '/me/apps');
  const body = (await res.json()) as Rec;
  const list = ((body.data ?? body).apps ?? body.data ?? body) as Rec[];
  return list.map((a) => String(a.name)).filter((name) => name.startsWith('crm_')).sort();
};

const PSA_TABLES = ['crm_project', 'crm_project_member', 'crm_project_task', 'crm_project_budget', 'crm_project_budget_line', 'crm_rate_card', 'crm_timesheet', 'crm_time_entry'];

let pm: Person;
let pmProject: string;
let expenseId: string;
let projectsBefore: number;
const tablesBefore: Record<string, number> = {};

describe('an install that ran Project Delivery upgrades to the default package and back (hotcrm#3214)', { timeout: 300_000 }, () => {
  it('7.1.0 with Project Delivery: the demo projects, a project manager\'s own project and an expense on it', async () => {
    const stack = await boot('on', '7.1.0');
    expect(await packageIds(stack)).toContain('app.objectstack.hotcrm.psa');
    const admin = await stack.signIn();
    const token = await stack.signUp(PM_EMAIL, PASSWORD, 'Upgrade PM');
    pm = { token, id: String((await stack.contextFor(token)).userId) };
    await stack.seed('sys_user_position', [{ user_id: pm.id, position: 'crm_project_manager' }]);
    await stack.seed('sys_user_permission_set', [{ user_id: pm.id, permission_set: 'project_manager' }]);
    expect(await appsOf(stack, pm.token), 'fixture: the manager works in Project Delivery').toContain('crm_psa');

    const [account] = await stack.rows('crm_account', {});
    const project = await stack.hooks.run('crm_project', 'insert', { name: 'Upgrade Rollout', crm_account: account!.id, kind: 'internal' }, { as: pm.token });
    pmProject = String(project.id);
    const expense = await stack.hooks.run('crm_expense', 'insert', {
      name: 'Upgrade taxi', expense_date: '2026-11-02', category: 'travel', amount: 40, crm_project: pmProject,
    }, { as: admin });
    expenseId = String(expense.id);
    expect((await stack.rows('crm_expense', { id: expenseId }))[0]?.crm_project, 'fixture: the expense names the project').toBe(pmProject);
    projectsBefore = (await stack.rows('crm_project', {})).length;
    expect(projectsBefore, 'fixture: the demo projects and the manager\'s own').toBeGreaterThan(1);
    await stop();
    for (const table of PSA_TABLES) tablesBefore[table] = stored(table).length;
    expect(tablesBefore.crm_project).toBe(projectsBefore);
  });

  it('the default package on the same file: a clean boot, no Project Delivery, and every project row still stored', async () => {
    const stack = await boot('off', '7.3.0');
    expect(await packageIds(stack), 'the package the upgrade installs').not.toContain('app.objectstack.hotcrm.psa');
    const admin = await stack.signIn();
    expect((await stack.apiAs(admin, 'GET', '/meta/app/crm_psa')).status, 'the app is not served').toBe(404);
    expect((await stack.apiAs(admin, 'GET', '/meta/object/crm_project')).status, 'the object is not served').toBe(404);
    // The expense stays, without the field the absent module contributed.
    const [expense] = await stack.rows('crm_expense', { id: expenseId });
    expect(expense, 'the expense is kept').toBeDefined();
    const meta = (await (await stack.apiAs(admin, 'GET', '/meta/object/crm_expense')).json()) as Rec;
    expect(Object.keys(((meta.item ?? meta.data ?? meta).fields ?? {}) as Rec)).not.toContain('crm_project');
    // The other modules work: a sales record is listed.
    expect((await stack.apiAs(admin, 'GET', '/data/crm_account')).status).toBe(200);

    // The manager: their position row stays, the sets it named are no longer served.
    const pmToken = await stack.signIn(PM_EMAIL, PASSWORD);
    const context = await stack.contextFor(pmToken) as Rec;
    // The manager now holds no set the build serves: they are in the state of
    // a member nobody has given a role, offered the launcher that member is
    // offered and reading no business record of anyone else's.
    const bare = await stack.signUp('bare@psa-optional-upgrade.test', PASSWORD, 'No Role');
    expect(await appsOf(stack, pmToken), 'the launcher of a member with no role').toEqual(await appsOf(stack, bare));
    expect(context.positions, 'the position row is still read, and names nothing the build serves').toContain('crm_project_manager');
    const accounts = (await (await stack.apiAs(pmToken, 'GET', '/data/crm_account')).json()) as Rec;
    expect((accounts.data ?? accounts.records ?? []) as Rec[], 'no account of anyone else\'s').toEqual([]);
    expect((await stack.rows('sys_user_position', { user_id: pm.id })).map((r) => r.position), 'the position row is kept').toEqual(['crm_project_manager']);
    await stop();

    for (const table of PSA_TABLES) {
      expect(hasTable(table), `${table} is still in the file`).toBe(true);
      expect(stored(table).length, `${table}: no row was deleted`).toBe(tablesBefore[table]);
    }
    expect(stored('crm_expense', `WHERE id = '${expenseId}'`)[0]?.crm_project, 'the expense\'s project is still stored').toBe(pmProject);
  });

  it('Project Delivery switched back on, on the same file: the projects, the expense\'s project and the manager\'s access return', async () => {
    const stack = await boot('on', '7.3.0');
    expect(await packageIds(stack)).toContain('app.objectstack.hotcrm.psa');
    expect((await stack.rows('crm_project', {})).length).toBe(projectsBefore);
    expect((await stack.rows('crm_expense', { id: expenseId }))[0]?.crm_project).toBe(pmProject);
    const pmToken = await stack.signIn(PM_EMAIL, PASSWORD);
    expect(await appsOf(stack, pmToken)).toContain('crm_psa');
    expect((await stack.apiAs(pmToken, 'GET', `/data/crm_project/${pmProject}`)).status, 'the manager reads their project').toBe(200);
    await stop();
  });
});
