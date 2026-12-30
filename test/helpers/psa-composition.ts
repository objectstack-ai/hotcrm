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
];
