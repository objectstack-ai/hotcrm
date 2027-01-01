# Project Delivery — kept, not packaged

Project Delivery (`app.objectstack.hotcrm.psa`, the **Project Delivery** app: projects, staffing,
project plans, budgets, rate cards, timesheets and Prepare Billing) is **not in the HotCRM
package** from 7.2.0 (hotcrm#3214). This folder keeps its code so it can be restored. It is the
only page that describes the module; the product docs, manuals, README and manifest no longer
mention it.

## Why

The maintainer ruled on 2026-12-30: take it out of the package directly, with no switch to build it
back in (「直接从打包中去掉不好吗？不需要开关装回来。」). No customer uses it. The code stays in
the repository, kept together here, so the work is not lost.

## Where it last ran

- On `main`: the parent of the merge commit of hotcrm#3214, the last `main` commit with
  `src/psa/` packaged as the seventh package. At this branch's head that parent is `15b80d5f9`
  (hotcrm#3201); if more commits land on `main` before the merge, read it from the merge
  itself: `git rev-parse <the hotcrm#3214 merge>^1`.
- The tree in this folder is that parent's: hotcrm#3214 started from `e7b68f4ba` (the 19.1 pin
  branch of hotcrm#3197), and the commits that reached `main` after it are carried here too, so
  the parked files carry the hotcrm#3197, hotcrm#3212 and hotcrm#3201 hunks (the #3212 hunk is
  in `test/solo-organization-approval.test.ts`; the #3201 hunks are in
  `src/psa/objects/project.object.ts` and `test/psa-prepare-billing.test.ts`). Every file kept
  its path relative to the repository root, under `parked/project-delivery/`, so
  `git log --follow` reads its history and moving a file back restores its imports.

To see the module running: `git checkout <the hotcrm#3214 merge>^1 && pnpm install && pnpm dev`
(at this branch's head, `git checkout 15b80d5f9`).

## What is here

| Path | What |
| --- | --- |
| `src/psa/` | The module: 8 objects, the app, views, dashboards, datasets, actions, flows, hooks, sharing rules, seed data, email templates, the manual (`docs/`) and the en, zh-CN, es-ES and ja-JP packs. |
| `src/sales/profiles/` | `project_manager` and `project_member` (`project-manager.profile.ts`, `project-member.profile.ts`) and `_psa-grants.ts`, the field-row groups other sets spread. |
| `src/sales/sharing/project-positions.ts` | The four positions: `crm_project_director`, `crm_pmo` (both `project_manager` + `finance_controller`), `crm_project_manager`, `crm_project_member`. |
| `src/sales/sharing/demo-project-staffing.ts` | The demo consultant (Clara Novak) and the `DemoProjectStaffing` table. |
| `src/sales/translations/*/project-delivery-rows.ts` | The app-package rows: the `crm_psa` navigation, the four positions, the two permission sets, in zh-CN, es-ES, ja-JP (en is the source). |
| `scripts/` | `backfill-project-budget-baseline.ts`, and `demo-staff.project-staffing.ts`, the parts cut from `scripts/demo-staff.ts`. |
| `test/` | The 22 suites that test only Project Delivery, plus full copies of two mixed suites as they stood (`two-role-field-rows`, `solo-organization-approval`). |
| `content/docs/` | The product pages: `(product)/projects/*` and the project-services scenario, in three locales. |
| `assets/screenshots/hotcrm/project-plan/` | The README and homepage screenshot. |

This folder takes no part in the build, lint, typecheck or tests: `tsconfig.json` excludes
`parked/`, `vitest.config.ts` reads `test/**` only, and nothing under `src/` imports from here.
It is not kept green; expect to repair it against the platform version of the day.

## Restoring it — every place that has to be re-wired

The merge that removed it is the reference, read against its first parent (a merge's own
`git show --stat` lists nothing): `git diff --stat <the hotcrm#3214 merge>^1 <that merge>` lists
every file it touched, and `git diff <that merge>^1 <that merge> -- <path>` shows each removal.

1. **Move the code back.** `git mv parked/project-delivery/src/psa src/psa`, the three profiles to
   `src/sales/profiles/`, the tests to `test/`, the pages to `content/docs/`, the screenshot to
   `assets/screenshots/hotcrm/`, the backfill script to `scripts/`.
2. **Composition** (`objectstack.composition.ts`): import `createHotCrmPsaStack`, `psaFlows`,
   `psaHooks`, `psaSharingRules` and the seed families from `./src/psa/`; add them to `allHooks`,
   `allFlows`, `CrmSharingRules`, the English and zh-CN seed unions; restore `PsaSeedData`, the
   `psa` key of `PackageSeedData` / `seedDataFor`, `psaStack`, and `psaStack` in `moduleStacks`.
   `objectstack.config.ts` comments count the packages.
3. **Roles** (`src/sales/profiles/`): export `ProjectManagerProfile` and `ProjectMemberProfile`
   from `index.ts`. Give back the grants this change took (each is in the removal diff):
   `finance_controller` and `system_admin` (and through it `tenant_admin`) the eight Project
   Delivery objects and the `PSA_COST_FIELDS`, `PSA_BILLING_FIELDS` and `PSA_BILLED_ON_FIELDS`
   rows; `sales_leadership` and `sales_manager` `PSA_READ_ALL_OBJECTS`, and `sales_manager` the
   `crm_psa` tab; `sales_rep` `PSA_READ_OWN_OBJECTS` and `crm_psa: 'hidden'`; `crm_psa: 'hidden'`
   on `ar_accountant`, `marketing_user`, `service_agent` and `service_director`. The Finance
   Controller description named projects and their figures.
4. **Positions** (`src/sales/sharing/positions.ts`): put `ParkedProjectDeliveryPositions` back
   into `CrmPositions`.
5. **Translations** (`src/sales/translations/{zh-CN,es-ES,ja-JP}/app.ts`): merge
   `ParkedProjectDeliveryRows` back (the `apps.crm_psa` navigation, positions and permission sets),
   and the Finance Controller descriptions.
6. **Sales app** (`src/sales/index.ts`): the two `navigationContributions` into `crm_psa` and the
   `NOT_PLAIN_PROJECT_MEMBER_DEALS` visibility on them.
7. **Expenses** (`src/expense/`), each restored from the removal diff:
   - the `crm_project` extension field on the expense, the report and the travel request;
   - the report and travel-request approval flows' start condition (`crm_project` empty) beside
     Project Delivery's own project flows;
   - the Project columns in `views/expense.view.ts` and `views/expense_report.view.ts`;
   - `objects/expense.hook.ts`: the refusal of an expense's project changed while it is on a
     report (`project` reason, three packs);
   - `actions/expense.actions.ts`: Submit for Reimbursement makes one report per project;
   - the `crm_psa` navigation contributions in `index.ts` and their rows in the four packs;
   - the manual and skill wording that named projects.
8. **Demo team** (`src/sales/sharing/demo-staffing.ts`, `scripts/demo-staff.ts`,
   `scripts/lib/demo-expenses.ts`): the consultant, the project staffing step and the project
   expense report.
9. **Docs**: the pages back under `content/docs/`, their `meta.json` entries, the counts in
   `README.md`, `README.zh-CN.md`, `docs/STATUS.md`, the introduction and analytics pages; the
   `crm_psa` row in `apps/docs/lib/product/product.json` and `home-screens.mjs` (then run
   `node apps/docs/lib/product/home-screens.mjs`), the screenshot in
   `scripts/sync-docs-screenshots.mjs`; the six/seven package wording in `AGENTS.md`,
   `docs/ARCHITECTURE.md`, `docs/MAINTENANCE.md`, `docs/RELEASE_STRATEGY.md` and
   `docs/DEPLOYMENT.md` (the version bump list).
10. **Tests**: the suites under `test/` here, and the Project Delivery cases cut from mixed suites
    (the removal diff shows each: role tables, list orders, refusal counts, seed and sharing
    witnesses, registration barrels, tab orders, primary actions). One came in after the move:
    hotcrm#3067 gave the project a company inherited from its order, contract or deal
    (`owningCompany` in `src/psa/objects/project.object.ts` here); its cases in
    `test/company-documents.test.ts` and its row in the company table of the data import manual
    (`src/docs/crm_admin_data_import.md`, `.zh.md`) were cut and come back with it.
11. **Upgrade**: an install upgraded through 7.2.0 still holds the eight tables, their rows and
    the expense's `crm_project` column (`test/project-delivery-upgrade.test.ts`), so a restored
    module finds them; its people keep their position rows but hold no set until the sets are back.
