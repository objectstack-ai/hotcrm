// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The one lint warning `pnpm lint` lets through, and the verdict around it
 * (#3035). Approved by the maintainer on 2026-12-30.
 *
 * WHY. `prepare_billing` runs as the system and its handler names the project's
 * order, a field `project_member` hides. The rule asks the author to read the
 * handler and make sure it returns nothing of the field to a caller who may not
 * read it. It lets in the project's own manager, a project director, the PMO and
 * an administrator, and refuses everyone else, a plain project member included,
 * with `403 FORBIDDEN` before any billing work; the answer names no order.
 * `test/psa-prepare-billing.test.ts` pins the refusal. (Somebody who holds only
 * `project_member` and is staffed as the project's manager is let in as that
 * manager, and gets back the billed amount and what is left on the order's
 * automatic payment plan.) The platform has no key that
 * records that check, so `objectstack lint --strict` would stay red for good.
 *
 * SCOPE. Exactly one finding, matched on severity, rule and the whole message,
 * which names the action, the object, the field and the permission set. Another
 * action, field or set, a second copy, or a reworded message is not covered and
 * fails: read the handler again before touching the text below.
 *
 * REMOVE this file, `scripts/lint.mjs` and `test/lint-verdict.test.ts`, and put
 * `objectstack lint --strict` back in `package.json`, once the warning is gone
 * (the platform can record the check, or the action leaves the build). The run
 * says so when that happens. ⛔ Do not add a second entry here: a new warning is
 * fixed, or goes to the maintainer.
 */
export const ALLOWED_WARNING = {
  severity: 'warning',
  rule: 'security-action-handler-reads-hidden-field',
  message:
    'action "prepare_billing" on "crm_project": action "prepare_billing" on "crm_project" runs its handler as the system, ' +
    "and the handler names 'crm_project.crm_sales_order', which permission set \"project_member\" hides: the handler reads " +
    'the field for a holder of "project_member", who is answered whatever it returns',
};

/** @param {{ severity?: string, rule?: string, message?: string }} issue */
const isAllowed = (issue) =>
  issue.severity === ALLOWED_WARNING.severity &&
  issue.rule === ALLOWED_WARNING.rule &&
  issue.message === ALLOWED_WARNING.message;

/**
 * Judge an `objectstack lint --strict --json` report. Every finding that is not
 * a suggestion fails, except the first exact match of the allowed warning.
 * Throws on a report that does not add up: an unreadable run is never a pass.
 *
 * @param {any} report
 */
export function judgeLintReport(report) {
  if (report?.error) throw new Error(String(report.error));
  if (!Array.isArray(report?.issues) || report.strict !== true || typeof report.failing !== 'number') {
    throw new Error('the lint report is not in the expected `--strict --json` shape');
  }
  const strictFailures = report.issues.filter((/** @type {any} */ i) => i.severity !== 'suggestion');
  if (strictFailures.length !== report.failing) {
    throw new Error(`the lint report counts ${report.failing} failing finding(s) but lists ${strictFailures.length}`);
  }
  const allowedAt = strictFailures.findIndex(isAllowed);
  return {
    failures: strictFailures.filter((/** @type {any} */ _, /** @type {number} */ index) => index !== allowedAt),
    allowanceUsed: allowedAt !== -1,
    suggestions: report.issues.length - strictFailures.length,
  };
}
