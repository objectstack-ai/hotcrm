// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * `objectstack lint --strict`, with one reviewed warning let through (#3035).
 * What is let through, why, and when to delete this wrapper:
 * `scripts/lib/lint-verdict.mjs`. For the platform's full report, suggestions
 * included, run `pnpm exec objectstack lint --strict`.
 */

import { spawnSync } from 'node:child_process';
import { judgeLintReport } from './lib/lint-verdict.mjs';

const result = spawnSync('objectstack', ['lint', '--strict', '--json'], {
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
  stdio: ['inherit', 'pipe', 'inherit'],
  shell: process.platform === 'win32',
});

let verdict;
try {
  if (result.error) throw result.error;
  if (result.signal) throw new Error(`killed by ${result.signal}`);
  const report = JSON.parse(result.stdout);
  verdict = judgeLintReport(report);
  // The exit code and the report must tell the same story.
  if (result.status !== (report.failing > 0 ? 1 : 0)) {
    throw new Error(`exit code ${result.status} does not match ${report.failing} failing finding(s)`);
  }
} catch (error) {
  console.error(`✗ objectstack lint gave no usable verdict: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
}

for (const issue of verdict.failures) {
  console.error(`✗ ${issue.severity}: ${issue.message}`);
  console.error(`    rule: ${issue.rule}  at: ${issue.path}`);
  if (issue.fix) console.error(`    fix: ${issue.fix}`);
}

console.log(
  verdict.allowanceUsed
    ? 'ℹ️  1 reviewed warning let through (prepare_billing, #3035): see scripts/lib/lint-verdict.mjs.'
    : '⚠️  The warning allowed for prepare_billing is gone. Remove the allowance: see scripts/lib/lint-verdict.mjs.',
);

if (verdict.failures.length > 0) {
  console.error(`✗ lint failed: ${verdict.failures.length} error(s) or warning(s). ${verdict.suggestions} suggestion(s) are advisory.`);
  process.exit(1);
}
console.log(`✓ lint passed. ${verdict.suggestions} suggestion(s) are advisory.`);
