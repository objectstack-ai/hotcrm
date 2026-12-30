// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Which build the suite runs against, Project Delivery's side of it
 * (hotcrm#3214) — the ONE list of the tests that need the module in the build.
 *
 * The default package ships without Project Delivery; `HOTCRM_PSA=on` builds
 * it back (`resolvePsaEnabled`, `src/sales/data/index.ts`). CI runs the whole
 * suite twice, once per build (`.github/workflows/ci.yml`), so the kept code
 * keeps being tested: every test runs in the `on` leg, and the default leg
 * runs every test that does not need the module.
 *
 * An entry is a whole FILE that boots, or reads the composed artifact of, a
 * build carrying Project Delivery: `vitest.config.ts` leaves it out of the
 * default leg. A file that tests Project Delivery's source directly (an
 * object, an extension, a hook body) is not listed, and runs in both legs. A
 * file that is otherwise about the whole app names its Project Delivery cases
 * through {@link PSA_ON} instead.
 *
 * This file imports nothing, because `vitest.config.ts` imports it; it reads
 * the variable the same way `resolvePsaEnabled` does (`on`, after trimming),
 * and `test/psa-optional.test.ts` holds the two readings equal.
 */
export const PSA_ON = (process.env.HOTCRM_PSA ?? '').trim() === 'on';

/** The test files that need a build carrying Project Delivery. Repo-relative. */
export const PSA_ONLY_FILES: readonly string[] = [
  // Project Delivery's own suites, on the booted app or the composed artifact.
  'test/psa-approvals.test.ts',
  'test/psa-approvals-composition.test.ts',
  'test/psa-billed-after-cancel.test.ts',
  'test/psa-billed.test.ts',
  'test/psa-budget-versions.test.ts',
  'test/psa-member-title.test.ts',
  'test/psa-module-package.test.ts',
  'test/psa-no-rate-card.test.ts',
  'test/psa-objects.test.ts',
  'test/psa-prepare-billing-cancelled-order.test.ts',
  'test/psa-prepare-billing-order-step.test.ts',
  'test/psa-prepare-billing-timeout.test.ts',
  'test/psa-prepare-billing.test.ts',
  'test/psa-project-tasks.test.ts',
  'test/psa-timesheets-to-approve.test.ts',
  'test/psa-weekly-time.test.ts',
  'test/project-budget-lines-group.test.ts',
  'test/project-source-order.test.ts',
  // Booted suites whose fixture stands on Project Delivery for every case:
  // a one-person organization's timesheet and project are the setup the
  // expense and deal cases share, and the two-role field rows are ruled for
  // `project_member` held beside another set (hotcrm#2820).
  'test/solo-organization-approval.test.ts',
  'test/two-role-field-rows.test.ts',
];

/**
 * What Project Delivery brings, by name: its eight objects, its two
 * permission sets, the four positions that hand them out and its app.
 * `test/psa-optional.test.ts` holds each list equal to the module and the
 * composition, so a suite that drops these names in a build without the
 * module cannot drop the wrong ones.
 */
export const PSA_OBJECTS: readonly string[] = [
  'crm_project', 'crm_project_budget', 'crm_project_budget_line', 'crm_project_member', 'crm_project_task',
  'crm_rate_card', 'crm_time_entry', 'crm_timesheet',
];
export const PSA_SETS: readonly string[] = ['project_manager', 'project_member'];
export const PSA_POSITIONS: readonly string[] = ['crm_project_director', 'crm_pmo', 'crm_project_manager', 'crm_project_member'];
/** Its one app. */
export const PSA_APPS: readonly string[] = ['crm_psa'];

/** Whether a name is one Project Delivery brings (an object, a set, a position or its app), or a field key on one of its objects. */
export const isPsaName = (name: string): boolean =>
  [...PSA_OBJECTS, ...PSA_SETS, ...PSA_POSITIONS, ...PSA_APPS].includes(name) || PSA_OBJECTS.includes(name.split('.')[0]!);

/**
 * A ledger keyed by name, as the build carries it: whole with Project
 * Delivery on, and without every entry {@link isPsaName} names otherwise.
 */
export const asBuilt = <T>(rows: Readonly<Record<string, T>>): Record<string, T> =>
  PSA_ON ? { ...rows } : Object.fromEntries(Object.entries(rows).filter(([key]) => !isPsaName(key)));

/** A list of names, as the build carries it — see {@link asBuilt}. */
export const namesAsBuilt = (names: readonly string[]): string[] => (PSA_ON ? [...names] : names.filter((name) => !isPsaName(name)));
