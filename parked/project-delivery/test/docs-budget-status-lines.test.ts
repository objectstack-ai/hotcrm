// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { REPO_ROOT } from './helpers/repo-root';

/**
 * The Project Delivery manual states the two Budget Status lines, and states the
 * ones the hook cuts at (#2706).
 *
 * #2706 took the numbers an administrator can change out of the manuals' prose:
 * a page names the flow that holds them, and embeds it where it is an approval.
 * These two cannot go that way. They are not on a flow: `project_budget_status`
 * (`src/psa/objects/project.hook.ts`) computes Budget Status in code, so no
 * embed can draw them, and a reader who sees a project turn to Warning has only
 * the manual to say where the line is. So the page keeps the numbers, and this
 * file ties them to the hook that runs: each value is read out of the hook body
 * (the copy that executes; `test/psa-approvals.test.ts` holds it equal to
 * `src/psa/objects/_thresholds.ts`) and each page, English and Chinese, must
 * state it as a percentage. Change a line in the hook without the manual and
 * this goes red.
 */

const HOOK = readFileSync(join(REPO_ROOT, 'src/psa/objects/project.hook.ts'), 'utf8');

const line = (constant: string): number => {
  const m = HOOK.match(new RegExp(`const ${constant} = (\\d+);`));
  if (!m) throw new Error(`project.hook.ts no longer declares ${constant}: re-point this pin at where the line moved`);
  return Number(m[1]);
};

const PAGES = ['src/psa/docs/crm_psa_approvals_budget.md', 'src/psa/docs/crm_psa_approvals_budget.zh.md'];

describe('the Project Delivery manual states the Budget Status lines the hook cuts at (#2706)', () => {
  for (const constant of ['BUDGET_WARNING_PERCENT', 'BUDGET_EXCEEDED_PERCENT']) {
    for (const page of PAGES) {
      it(`${page} states ${constant}`, () => {
        const value = line(constant);
        const text = readFileSync(join(REPO_ROOT, page), 'utf8');
        expect(
          [`${value} %`, `${value}%`].some((spelling) => text.includes(spelling)),
          `${page} should state the Budget Status line ${constant} = ${value} % that project.hook.ts cuts at`,
        ).toBe(true);
      });
    }
  }
});
