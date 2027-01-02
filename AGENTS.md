# AGENTS.md — HotCRM

Single source of truth for every AI coding agent working on **HotCRM**. Tool-specific files (`CLAUDE.md`, `.github/copilot-instructions.md`) only point here and restate nothing.

## 🚫 Scope — a pure metadata application

Maintainer rulings, verbatim and kept untranslated (2026-09-09, then 2026-08-31):

> 「首先要明确 hotcrm 是元数据应用，平台功能应该在 objectstack中开发。」

> 「基于以上决裁，对于hotcrm 元数据项目，需要补充哪些 agents.md ，比如纯元数据应用应该简化，只开发业务功能，平台能力全部在平台开发。」

**HotCRM is a metadata application. Platform capability is developed in objectstack.** This chapter governs every other chapter of this file; the ruling corpus behind the four rules is objectstack#13848.

### 1. What HotCRM is

Business capability authored as metadata under the platform spec, guided by the platform's published skills, checked for legality by
the `os` commands (`pnpm validate`, `pnpm lint`). **Build business features here; build platform capability on the platform.** A gap
you find in the platform — infrastructure, a service, dev tooling, a builder — is filed upstream: ⛔ never compensated for or re-invented here.

### 2. A platform defect means you WAIT for the platform fix

⛔ Do not route around it — no defensive coding, no shape tolerance, no hand-written predicate re-implementing a platform rule, no
landing "the half we can land now". File the blocked card with a `Blocked-by:` line to the platform card; when the fix lands, resume the
**original** ruling after confirming the pinned `@objectstack/*` version carries it (**merged is not available in the pin**) and
re-running the defect card's own fixture. Red means stop. (#549)

### 3. ⛔ Do not build platform-level tooling here

Lint, validation, gates and diagnostics belong to the platform, uniformly; a drift-class or validation-class gap goes upstream. Tests
here pin **this repo's own business facts** only — a seed-row pin, a "doc wording equals the language-pack label" guard. ⛔ No gate farm. (#806)

### 4. A bad platform default is fixed at the default

Writing an `emptyState` on every tile, or hand-tuning tile placement to dodge a platform render defect, pays the same tax on every tile. Change the default upstream. (#1212 → objectui#7063)

## 🎯 Product, priorities and the development process

Project kind: product

HotCRM is a **product** (maintainer, 2026-11-18: 「hotcrm 早期是样板，实际已经是产品。」): a card is judged by what it does for the
people who use the five apps. [`docs/PRIORITIES.md`](docs/PRIORITIES.md) is the one home for the four `area:*` areas, their core
features, the grades, the five-answer first touch and which document is written at which stage — ⛔ not restated here.

- **Tests pin this repo's business facts** (a discount ceiling, an approval route, an invoice amount), through `@objectstack/verify`
  where it can reach them. Whether the metadata is self-consistent (references, coverage, translation parity, view rosters) is the
  platform's to check: a new check of that kind is filed upstream, not written here (Scope, rule 3).
- **User docs ride with the change.** A PR that changes what users see updates `content/docs/` and `src/docs/` in the same PR.
- **Runs on the community edition.** HotCRM metadata depends only on community capability; on the enterprise edition it gains
  enterprise features as enhancements, ⛔ never as hard dependencies. A card that would break a community-edition run is the wrong scope.
- **This repository's rules live here.** The fleet's seat file for hotcrm (objectstack `.claude/skills/pm-dispatch`) is only a
  pointer to the seat section of `docs/PRIORITIES.md` and copies nothing (maintainer, 2026-11-18: 「包括 hotcrm 每个仓库的规则都在自己仓库」).

## 🧊 Expenses are frozen here

Maintainer, 2027-01-01: 「你先复制代码。hotcrm 中的报销先不删除但是锁定不继续开发。」 Expenses are developed in
[HotHR](https://github.com/objectstack-ai/hothr), copied from `src/expense/` at `c45cf93`. The module here stays packaged, installed and working.

- **Allowed**: a bug fix, a security fix, and what a platform upgrade needs to keep the module working, in `src/expense/`, its grants
  (`src/sales/profiles/_expense-grants.ts`), its `test/expense-*.test.ts` and its docs. A bug HotHR has too is filed there as well.
- ⛔ **Not allowed**: a new object, field, view, flow, action, skill, report or menu entry for expenses, and any change to what a person can do. File it at hothr.
- ⛔ **Nothing is removed or renamed**: customers' expenses are in these objects. Taking the module out needs his own word.

## 🗣️ 沟通语言 / Communication Language

**始终使用中文与用户沟通。** 所有面向用户的回复、解释、总结、提问都用中文；代码、标识符、提交信息、PR 标题/正文、代码注释保持英文不变。
**Always communicate with the user in Chinese (中文)**; code, identifiers, commit messages, PR titles/bodies and code comments stay in English.

## 🏗️ Project Architecture

HotCRM is **one ObjectStack release artifact carrying six packages** (ADR-0130 D4): `app.objectstack.hotcrm`, the `type: app` package
(`src/sales/index.ts`), and five `type: module` packages — `app.objectstack.hotcrm.service`, `.revenue`, `.marketing`, `.o2c`
and `.expense` (`src/<dir>/index.ts`) — one `defineStack` each, composed by `objectstack.config.ts` with `composeStacks(…, { manifest: 'preserve' })`.
One `package.json`, one `tsconfig.json`, one build — on the `@objectstack/runtime` dependency, ⛔ never built, patched or
worked around here.

**A directory under `src/` IS a package.** There is no `packages/` level and no `shared/`; the top-level directories under `src/` are
exactly the packages, plus `docs/` (see the note below the tree).

```
hotcrm/
├── objectstack.config.ts      # composeStacks() over the six package stacks — the artifact, nothing else
├── objectstack.composition.ts # The six package stacks built; the composition knob
├── src/
│   ├── sales/              # The `type: app` package — account, contact, contract, lead, opportunity, forecast, task, event, event_attendee, sales_order, sales_order_line
│   ├── service/            # The service module — case, knowledge_article, article_feedback
│   ├── revenue/            # The revenue module — product, price_book, price_book_entry, opportunity_line_item, quote, quote_line_item
│   ├── marketing/          # The marketing module — campaign, campaign_member
│   ├── o2c/                # The Order to Cash module — billing_milestone, invoice, payment
│   ├── expense/            # The expense module — expense, expense_report, expense_request, expense_request_line, expense_standard
│   └── docs/               # In-product package docs (ADR-0046) — see the note below
├── content/docs/           # Product documentation site (Fumadocs): en, zh-Hans, zh-Hant
├── parked/project-delivery/ # Project Delivery, not packaged (hotcrm#3214): kept code, outside build, lint, typecheck and tests; its README lists what to re-wire
└── docs/                   # Internal maintainer documentation (docs/README.md is the full map)
```

Inside each package, the metadata-type subdirectories it uses, each with its own explicit file-by-file barrel:

```
src/sales/
├── objects/       # *.object.ts schemas AND the *.hook.ts beside each one, plus hooks.ts (the package's hook barrel)
├── views/ pages/  # List views (*.view.ts) and page layouts (*.page.ts)
├── flows/         # Automation (*.flow.ts)
├── actions/       # UI actions + AI-callable tools (*.actions.ts)
├── dashboards/ reports/ datasets/   # Analytics metadata
├── skills/        # AI skills (*.skill.ts) — the app's only AI surface
├── profiles/ sharing/  # Permission sets (*.profile.ts) and sharing rules (*.sharing.ts)
├── translations/  # Locale packs: en · zh-CN · es-ES · ja-JP
├── apps/          # The app and its navigation
├── mappings/ interfaces/
└── data/          # Seed data (defineDataset)
```

`src/` itself is the roster of what this app authors — open it rather than trust a list. The six packages, and which objects each owns,
are recorded in `docs/architecture/module-split-plan.md`; ⛔ do not restate that table in prose.

A package of the artifact has one `index.ts` that calls `defineStack` with its manifest. Two seams cross between packages, both
platform rules rather than conventions: a module's navigation reaches the app ONLY through its manifest's `navigationContributions`,
aimed at a group the app declares (an app's own `navigation` may not name another package's object, and a contributed item lands
after the group's own children); and the app package's permission sets, whole by the ADR-0130 2026-09-02 addendum, grant on module
objects because the app stack is told the artifact's other objects (`artifactObjects`), which `composeStacks` verifies.

**Three rules the layout exists to hold.**

1. **A `*.hook.ts` sits beside the `*.object.ts` it names.** A hook may not attach to another package's object (ADR-0130 R4), and
   co-location is what enforces that — you cannot write the file in the wrong place without it being obvious. Registration is
   `<pkg>/objects/hooks.ts`.
2. **Imports follow the dependency edges, and nothing else.** A file may import from **its own directory** or from **`src/sales/`** —
   ⛔ never sideways between modules, ⛔ never upward. Sales is the app package every module depends on, so a source more than one
   package needs has one deterministic home: the lowest package all its consumers depend on, which is `src/sales/`. ⛔ Never copy such
   a file into a second package; one copy, imported along the edge.
3. **An item lives with the object it is authored against** — view, page, action, dataset, report, sharing rule, seed rows, import
   mapping, skill, hook, and a flow by its trigger object. Items with no single object (the app, `home` / `app_launcher` /
   `utility_bar`, the cross-domain dashboards and skills, every permission set, the positions, the locale packs) are the app package's.

⛔ Do NOT create `packages/<x>/src/` paths: that was the per-package-`package.json` monorepo, retired and archived under
`docs/archive/`. This is not that — one `package.json`, one build — and the prohibition is about the retired shape, not about packages.

**`src/docs/` is the platform's path, not a package's.** `objectstack build` compiles `<config dir>/src/docs/*.md` into the artifact's
top-level `docs[]` (ADR-0046), registered under the artifact's own id. A per-package `src/<dir>/docs/` reaches a package's body only
when `<dir>` is that package's id or the id's last dot-separated segment: `src/sales/` answers to neither (`app.objectstack.hotcrm`
ends in `hotcrm`), so these four files stay at the top of `src/` rather than moving under `src/sales/`. Moving them there keeps the
build at exit 0 behind one `docs/uncollected-directory` warning, and the artifact simply loses its `docs`. A boot logs a
`[MetadataPlugin]` WARN that these four items are claimed by no package body: the platform's own builder put them there, the owner
it reports is the app package, and ⛔ it is not an instruction to move them — it is reported upstream from #1907.

## 💻 Tech Stack & Protocol

1. **Metadata-first, TypeScript only.** Every business object is a `*.object.ts` built with `ObjectSchema.create()` from
   `@objectstack/spec/data`. ⛔ Never YAML or JSON metadata; ⛔ never raw SQL.
2. **The `crm_` prefix is written out, everywhere.** Business object names are `snake_case` with an explicit `crm_` prefix
   (`crm_account`); the runtime injects nothing, so the name in source = at runtime = in the DB = in the REST URL = in the docs, and
   every reference — lookup / master-detail targets, cube `sql`, view, hook, action, navigation, dashboard and translation keys — uses
   it. Platform objects keep `sys_*`; the file stays unprefixed (`src/sales/objects/contract.object.ts` declares `name: 'crm_contract'`); the
   roster is `src/*/objects/*.object.ts`, ⛔ never restated in prose. **Positions carry `crm_` too**: since 18.4.0 a position is one
   slot per name in the environment (ADR-0150 D7), so `os lint` warns on an unprefixed one and `--strict` fails; a new position is
   named `crm_<role>`, and its translation keys, `current_user.positions` checks and staffing spell the same name (#2437). On the
   other non-object items the platform resolves by package (flows, actions, permission sets, …) the `naming/namespace-prefix`
   warning is advisory (ADR-0048): ⛔ do not mass-rename to chase it.
3. **Data access is ObjectQL through `ctx.api`** — there is no `broker`. Shape:
   `ctx.api.object('crm_opportunity').find({ where: { amount: { $gt: 50000 } } })`; a `*.hook.ts` casts once
   (`const api = ctx.api as HookApi | undefined`, from `src/sales/objects/_hook-api.ts` — every package's hooks import it along their edge into sales), an action body calls it directly.
   - **The predicate key is `where`.** `filter` is a live alias the engine folds to `where`, so the hazard is not silent loss but
     **mixing**: a query carrying both keys throws `Conflicting options … 'where', 'filter'`, and an empty `where: {}` is a different
     value. `HookQuery` omits `filter` so the mix is a compile error; the engine's behaviour per method is recorded in `_hook-api.ts`.
   - **The method contract is the `_hook-api.ts` types**, ⛔ not memory of another stack: `count` takes `where` only, a read is capped
     with `top`, and `update` is `(doc carrying its id, { where })` — each wrong spelling is a compile error there.
   - **A hook handler and a `script` action body run body-only in a QuickJS sandbox, with no module scope.** Every constant, table and
     helper a body reads is declared **inside** it (type-only imports are erased and fine) — a module-scope reference type-checks and
     then fails the lowering, which `pnpm lint` (`os lint --strict`) refuses as `hook-body/not-lowerable`. An action body reaches data only under
     the `capabilities` it declares (`api.read`, `api.write`). `ctx.user` is **absent** on system and seed writes — that absence is this
     repo's system-write signal.
   - **Other surfaces spell their own key, and their own schema decides.** A `*.flow.ts` node `config` takes `filter:`; a page component's
     `filter` is its `ComponentPropsMap` entry (`@objectstack/spec/ui`) — `record:related_list` takes rule **objects** `[{ field, operator, value }]`; the AST array and `op:` are rejected by `objectstack build` and the list renders unfiltered (#1248).
4. **AI-native.** AI-callable tools are `*.actions.ts`. The AI surface is skills-only — `src/*/skills/*.skill.ts` via `defineSkill()`,
   attached to a platform agent by `surface`. ⛔ Never author a `*.agent.ts` (#512, ADR-0063 §2).

## 🔒 Schema Validation Requirements

Every metadata file under `src/` is validated — ⛔ **not by a `parse()` call you write in the file**; no file under `src/` makes one.
The authoring form is yours to get right; the enforcement point is fixed.

**Author the file the way its neighbours are authored.** The form is **not uniform across metadata types**: open the file next to the
one you are creating and copy its shape — the directory is the template. ⛔ Do not generalise from one directory to its neighbour; the
`define*` names are the trap (`defineView()` / `defineSkill()` are the form for their directories; `defineFlow()`, exactly
`FlowSchema.parse()`, is ⛔ not the form for a `flows/` directory). Three forms exist:

1. **A validating constructor, called in the file.** `src/*/objects/*.object.ts` uses `ObjectSchema.create({ … })` (`@objectstack/spec/data`),
   `src/*/views/*.view.ts` uses `defineView({ … })`, `src/*/skills/*.skill.ts` uses `defineSkill({ … })`. These reject at author time and
   name the unknown key back (`unknown key(s) — workflows`).
2. **A typed object literal, no runtime call in the file.** `src/*/pages/*.page.ts` annotate with `Page`, `src/*/dashboards/*.dashboard.ts`
   with `Dashboard` (both `@objectstack/spec/ui`), `src/*/flows/*.flow.ts` with `Automation.Flow` (`import type * as Automation from '@objectstack/spec/automation'`).
3. **A plain object literal with no schema import.** `src/sales/profiles/*.profile.ts` — this app's **permission sets**; ⛔ not
   `*.permission.ts`, authored nowhere — and `src/*/sharing/*.sharing.ts`.

**Where the validation actually happens.** Each package's `defineStack()` (`src/<dir>/index.ts`) validates every
collection it registers against its `@objectstack/spec` schema, and `composeStacks` in `objectstack.config.ts` re-checks the references that
cross packages; `pnpm validate` and `pnpm build` run it, and the platform parses again on boot. An unknown key on a page or a permission set fails `pnpm validate` with exit 1 though the file imports nothing.

**⚠️ A file missing from its barrel is validated by nothing.** Registration is explicit, file by file: each `src/<pkg>/<type>/index.ts`
re-exports its files by name; each module's `index.ts` registers that module's items by name, `objectstack.composition.ts` merges
the app package's barrels into its stack, and `objectstack.config.ts` composes the four — no glob discovery. A valid file that
never reaches the barrel is **silently ignored**: `pnpm validate` stays at exit 0 and names it nowhere. Exporting it is part of authoring it.

**`XSchema.parse()` is a real API — for tests, not for `src/`.** `ObjectSchema`, `PageSchema`, `ViewSchema`, `FlowSchema`,
`PermissionSetSchema` and their siblings carry `.parse()`; call it in a **test** or when building metadata programmatically, ⛔ never as the authoring form of a file under `src/`.

> **There is no `workflow` metadata type** (ADR-0019/0020): `WorkflowRuleSchema` is exported by no installed `@objectstack/*` package,
> and `ObjectSchema` rejects `workflows:` / `workflow:` by name. Field updates belong in `*.hook.ts`; status flips and notifications in
> a `record_change` / `schedule` flow; approvals in an `approval` node inside a flow. A record **lifecycle** constraint is a
> `validations[]` entry with `type: 'state_machine'` on the object, ⛔ not a `StateMachineSchema` file; whether it wants an invariant or
> a transition gate at all is **Metadata semantics rule 7**.

## 🏷️ Field Type Guidance

Use the most specific `Field` type `@objectstack/spec/data` offers:

| Need | Field type |
|---|---|
| Optional association to another object | `Field.lookup('crm_x', …)` |
| Required parent-child with cascade delete | `Field.masterDetail('crm_x', …)` |
| Aggregate over child records (sum, count, min, max) | `Field.summary()` |
| Multi-select picklist | `Field.select({ multiple: true })` |
| File · image · GPS · postal address | `Field.file()` · `Field.image()` · `Field.location()` · `Field.address()` |

## 🧩 Metadata semantics — say what you mean (2026-08-31 ruling)

Which construct carries which intent (verbatim source objectstack#13848). Prose in a `description` is not a construct.

**7. Invariant, or transition gate — pick the construct by the intent.** An **invariant** ("X may never exceed Y") is a `validations[]`
script; existing violations are frozen, not bricked. A **transition gate** ("by the time the record reaches state S, X must be filled")
is `requiredWhen`, or a bound on the field; records that predate the rule pass. ⛔ Never let prose describe a gate as an invariant. (#1069)

**8. Interception stands on a person's judgement.** A machine signal (`suspected`) warns and lets the write through; only a value a person wrote down (`confirmed`) may block one. ⛔ Do not build an override escape hatch. (#1288)

**9. Elevate as little as possible.** A screen flow stays `runAs: 'user'`; a write that genuinely needs elevation is a dedicated `system` sub-flow called through a `subflow` node. ⛔ Never elevate a whole flow to make `readonly` take effect. (#1434)

**10. The organization dimension is the platform's.** Every `runAs: 'system'` scan or rollup MUST pin an organization predicate — the
#1363 guard is the acceptance criterion. `organization_id` is injected by the platform: ⛔ never declare it, or "add a tenant dimension", object by object. (#1372)

**11. A deliberate deviation is written down twice.** A choice that departs from a repo-wide convention carries a comment beside the
code **and** an entry in the roster of the guard that would otherwise flag it; without both, the next agent tidies it away. (#1328)

**Escape hatches are for extreme cases — layout is derived by default.** Maintainer ruling, 2026-08-31 (verbatim, untranslated):

> 「或者说 skills 应该说明，逃生仓是极端场景按照客户需求自定义的场景下才需要，应该尽量避免。」

Authoring `record:details` sections on a custom record page, or enumerating fields in a view's `form.sections`, is for a named,
customer-demanded customization only. The ladder: (1) `fieldGroups` on the object, each field opting in with `group: '<key>'` — the
norm, the layout is *derived*; (2) the group-reference form `{ group: '<key>' }` (objectstack#13897) when partial arrangement is genuinely
needed; (3) per-field enumeration only in the extreme case, with a comment naming the customer need and why a group reference cannot express it — rule 11 applying itself.

**Record pages and forms are consistent — the default first (2026-11-19 ruling).** The ladder above, applied to a whole page or form:

1. A new object uses the platform's default record page and form.
2. An authored page or form exists only for a business need the default cannot express, and the file states that need.
3. An existing authored piece kept because of a platform gap names the upstream card. It is deleted when the pin carries the fix. (#2665)

## ⚠️ Constraint Checklist

- **Object Naming**: `crm_` prefix on every business object, written out (Tech Stack rule 2).
- **i18n**: every new object ships in all four locale packs, `src/sales/translations/{en,zh-CN,es-ES,ja-JP}.ts` — label, pluralLabel, every field and option label, view labels, navigation labels.
- **Docs**: every new object or feature gets a user-facing page under `content/docs/` for business users and admins — business concepts,
  never a hand-copied machine roster; English first, then `.zh-Hans.mdx` and `.zh-Hant.mdx` beside it. A feature that adds a rule the
  screens do not show also updates its package's **in-app docs** in the same PR (rule 7). Both under **Documentation discipline** below.
- **Languages per surface**: UI, docs site, in-app manuals, README and marketplace listing each ship their own set — `docs/README.md` § *Languages By Surface* is the table (`test/docs-language-matrix.test.ts` reads it); a language added or dropped anywhere updates it in the same PR.
- **Validation predicates must be TOTAL**: every `record.x` read in an authored CEL predicate (`validations[].condition`, `requiredWhen`,
  `readonlyWhen`, `visibleWhen`) carries a `has(record.x)` guard.
- **Dependencies**: the `@objectstack/*` packages in `package.json` are version-locked and bumped together; keep `engines.protocol` in
  `objectstack.manifest.json` and in every package's manifest aligned with the installed `@objectstack/spec`.

### Validation predicates must be TOTAL (#630)

A rule evaluates against `{...previous, ...data}`; on update, a driver that stores only the columns a row was written with hands back
the key **absent**, not null. Strict CEL aborts the predicate with `No such key`, and since 17.0.0-rc.2 an unevaluable rule **rejects
the write** (before rc.2 it was skipped in silence). Neither is the rule you wrote, so:

| intent | write this |
| --- | --- |
| `x` holds no value | `(!has(record.x) \|\| isBlank(record.x))` |
| `x` holds a value | `has(record.x) && record.x <op> …` |

`!= null` and `coalesce(record.x, "")` are ⛔ not substitutes — both abort on an absent key. `test/object-validation-predicates.test.ts` enforces the guard and carries the measurement; read it before adding a rule.

### Documentation discipline (2026-08-31 ruling)

**5. Docs explain business concepts. ⛔ They never hand-copy a machine list.** The source of truth for a machine fact — a dataset's
dimensions, an object's fields, the roster of objects — is the metadata under `src/`; a table transcribed into prose drifts, and this
repo has measured it drifting repeatedly. The boundary is one question: **can a reader see this directly in the product UI?** A
navigation fact may be documented and guarded; a machine semantic layer may not. This rule binds this file too. (#1620)

**6. The Chinese doc surface has three rules.**

- **List view names** take the **zh-CN language-pack** wording — ⛔ never coin a fresh translation for a view the app already labels
  (#1329). Every other pack-carried UI noun — dashboard and tile titles, gauges, dataset dimensions and measures, sharing-rule names,
  the dashboard's own label — keeps its **English** spelling in every locale even though the pack carries a translation:
  `test/docs-dashboard-tiles.test.ts` resolves each `**Name** 磁贴` to an English widget title and goes red on a converted one. The
  guard's ablation is the discriminator, not pack-carriage; measures are the same class and currently unguarded (#1618).
- A Chinese heading carries an **explicit English anchor id**, and one anchor word is used across every language, so a link survives translation (#1359).
- zh-Hant conventions are stated by their **real** reason, not a style preference: the app
  ships **no Traditional locale** — `src/sales/translations/` and the `supportedLocales` in
  `src/sales/index.ts` carry none, so open them rather than trust a list — the console
  therefore falls back to Simplified, and a Traditional page labels platform navigation in
  English rather than ship mixed Simplified/Traditional script (#1368). ⇒ With no Traditional
  pack to source from, a UI noun on a zh-Hant page takes, in order: (1) the zh-CN pack wording
  written in Traditional characters, for the classes the bullet above sources from the pack at
  all (list view names); (2) otherwise the English label exactly as shipped — which is what
  that bullet already requires of every other pack-carried noun in every locale. ⛔ Never coin
  a Traditional translation. Each zh-Hant page carries one identical standing sentence saying
  so; ⛔ no guard asserts free prose (#1646 refused prose guards, #1755 measured an idle one).
  (#1767)

**7. The in-app docs carry the rules the screens do not show, and a feature updates them in the same PR.** When a feature adds
behaviour a user cannot read off the screen — an automatic assignment, a threshold, an SLA, who can see a record, what a metric
counts — the same PR updates its own package's in-app page (ADR-0046), opened from *Help*; the screens themselves are not
re-described (ADR-0051 §1). English first, `<name>.zh.md` beside it. A page files itself into its book by name prefix:

- app package: `src/docs/` (the platform's path, above) — `crm_manual` (`crm_sales_*`, `crm_analytics_*`; Getting Started is the one
  curated `pages` list) and `crm_admin_manual` (`crm_admin_*`, administrators only), both in `src/sales/books/`;
- service: `src/service/docs/` — no book of its own; `crm_manual`'s Service group claims `crm_service_*`;
- revenue: `src/revenue/docs/` — `crm_revenue_manual` (`crm_revenue_*`), `src/revenue/books/`;
- marketing: `src/marketing/docs/` — `crm_marketing_manual` (`crm_marketing_*`), `src/marketing/books/`.

A machine fact is embedded as a ```` ```metadata ```` block, ⛔ never hand-copied (rule 5). Measured on 19.0.0-next.3 (#2706, PR #2912): `type: flow` and `type: state_machine` blocks, in the app package and in module packages, pass `pnpm validate` and `pnpm build`; `docs/metadata-embed-ref` resolves the name per package and refuses a misspelt one; the console draws a flow's steps and branch conditions in the reader's language and a state machine's states localized. So the manuals carry no hand-drawn lifecycle or approval diagram, and prose names the flow that holds a configurable value instead of copying it (`test/docs-drift.test.ts`). A flow's description and a state machine's title and subtitle still render untranslated (objectstack#39074). ⛔ A page in the app's books never links to a page of a module's own book (Revenue, Marketing):
that book leaves with its module; the module's pages may link to the app's. (#2328)

## ⬆️ Platform Upgrades (ObjectStack version bumps)

1. **Read the official release notes first** — <https://docs.objectstack.ai/docs/releases> (per-major pages carry the breaking-change list and a migration checklist). ⛔ Do not reverse-engineer breaking changes from changelogs.
2. Per-package `node_modules/@objectstack/<pkg>/CHANGELOG.md` supplements the release notes, never replaces them.
3. Bump all `@objectstack/*` packages **together** (they are version-locked), update `engines.protocol` in `objectstack.manifest.json` and every package manifest, then
   run `pnpm verify` and browser-verify (see below). `@objectstack/skills` is one of them: after the bump, re-sync the published skills with
   `npx skills@1.7.2 experimental_sync --agent claude-code --copy -y` and commit the refreshed `.claude/skills/` and `skills-lock.json` in the same PR.
4. Record the upgrade in the PR's **changeset**, ⛔ not in `CHANGELOG.md`: `changeset version` owns that file and splices each release in, so a hand-written entry is published by nothing.
5. **Re-scope the claims that name the old pin — re-scope, never renumber.** Search version-agnostically, across wrapped lines and comment leaders, for the *shape* of a pin claim, over identifiers **and** human-readable labels; every hit is a candidate to classify by hand — a claim is false only when it asserts the old version **is** the current pin (re-measure it on the new pin, or re-word it to date itself), while "measured on X" is dated truth and stays. (#1681)
   A grep finds only text carrying a version token; the same stale fact stated in other words, or by a label, is found by reading — say so in the PR rather than call the sweep complete.

## ⚖️ Ruling discipline (2026-08-31 ruling)

**12. Look for an existing ruling before you escalate.** When a card already records a maintainer ruling, ⛔ do not re-escalate it and ⛔ do not re-decide it. The ledger of rulings is the director seat's pinned post (objectstack#13766, ruling B); the card's own comments are the detail notes. (#1198)

## ✅ Verifying changes

**Verify before opening a PR.** Run `pnpm verify` and make sure it is green — `package.json` is the single source of truth for what that
chain runs; `pnpm validate` inside it also enforces ADR-0021 widget binding (`xAxis` is a dataset **dimension**, `yAxis[]` a **measure**).

**Every PR carries a changeset.** A PR is not finished until it adds a `.changeset/*.md` entry — the `Changeset Check` workflow diffs
against the PR base, so files already in the directory prove nothing. Write it for the release-notes reader (what changed and why;
FROM → TO for a breaking change); it ships as `CHANGELOG.md`. The lone exception, for a PR that ships nothing to users, is the
**`skip-changeset`** label or an empty-frontmatter changeset — ⛔ never to turn a red check green.

### How a green PR lands

A seat may take a PR out of draft and arm auto-merge once every check on it has finished and none has failed, and, for a metadata
change, the review of *Who decides a change* below has passed. Arming **enqueues**:
`main`'s ruleset carries a merge queue that performs the squash merge within seconds — ⛔ never merge by hand, and do not re-derive a
wait from `min_entries_to_merge_wait_minutes`. A check that concluded `skipped` under a label, or never ran because a path filter
excluded it, is not a failure. **Governed paths — `AGENTS.md`, `CLAUDE.md`, `.claude/**`, `.github/workflows/**` — govern the whole
diff**, however small that part of it is: the PR stays a **draft** and is the maintainer's own merge; ⛔ a seat never flips it ready and never arms auto-merge on it. (#1742)
A metadata change in the **maintainer** class of *Who decides a change* stays a draft for his merge the same way; one in the **access**
class does not wait for him.
The workflows hold the production publish secret and the release job, so they are governed like the instruction files (#2690). A
third-party action in the publish and release workflows is pinned to a commit SHA, with its version in a trailing comment;
Dependabot's monthly action bumps then move the SHA and the comment together, and as governed-path PRs they wait for his merge too.

### Who decides a change (2026-11-19 ruling)

The maintainer approved on 2026-11-19 a split of who decides what across the three repositories, with a version for metadata
projects. Everything he decides is reviewed first by an independent reviewer (a fresh session or subagent, read-only, that took no
part in the change and has not read the author's conclusion), and he reads that reviewer's four-line Chinese conclusion: what changes
(for a workflow change this line always answers whether anyone could reach the production publish secret or the publish right) · why
and who asked · the worst case and whether it can be undone · what the review did not verify, or 「无」. Metadata changes are sorted by
whether they can hurt people already using the app, not by directory:

| Class | Examples | Who decides |
|---|---|---|
| **maintainer** | an existing object or field is deleted or renamed (its data is still there); a platform major-version bump | the reviewer's conclusion says, for a delete or rename, **what happens to existing data**; the PR stays a **draft** for his merge, like a governed path |
| **access** | any change to a permission set or a sharing rule; any other change to who can see or change what | an independent **Fable** review of the final head; once it passes, the seat lands it the ordinary way (below) |
| **reviewer** | new objects, fields, pages, reports; text and translations; a flow change that does not change who sees what | lands the ordinary way once the review passes |

**The access class** (maintainer, 2027-01-02: 「为什么需要我合并？你没有把握可以用Fables审核。」, and 「可以」 to the question whether permission
changes land directly once Fable has reviewed them). The reviewer is a fresh subagent on the Fable model, independent as above. Its record
on the PR names the head it read, says **which roles gain or lose what**, and ends in merge or hold; a new commit, other than taking `main`
in without touching the change, needs a new review. On hold the PR does not land; what the seat cannot settle goes to the maintainer. After
the merge the seat tells him in one sentence who gained or lost which right. ⛔ A PR that is also in the maintainer class, or touches a
governed path, stays his merge. ⛔ This covers landing on `main` only: a release stays his approval.

A PR that changes metadata under `src/` declares the class in its body on a line starting `Metadata-impact:` (`maintainer — <which
kind>`, `access — <who gains or loses what>` or `reviewer`); the reviewer verifies it in the review record, and a declaration the reviewer rejects goes to the maintainer. A
missing line, or a change that fits no row (a field made required, a picklist value removed, a validation rule tightened, a
report deleted, a hook changed, seed data changed), is the maintainer class until the reviewer says otherwise; when such a
change alters who can see or change what, only the Fable reviewer of the access class may say so. A PR that only writes
down a ruling he already gave carries a `Ruling-ref:` line (his words, source and time); the reviewer checks the diff against it line
by line, and anything beyond the quoted words is split into another PR and reviewed the ordinary way. Review effort for the
maintainer and access classes and for governed paths follows the fleet's one home for effort, objectstack
`.claude/skills/pm-dispatch/references/execution-duties.md` § 定档 — ⛔ not restated here.

**CI here is free** (a public repository): no minutes budget. Every job in `.github/workflows/` declares `timeout-minutes`, sized from
measured run times, and a new job arrives with one.

### Verifying UI in the browser

Dashboard charts and other heavy widgets are **`React.lazy`-loaded** and hydrate a beat after navigation — an empty chart card right after navigating is the normal state, ⛔ never a verdict:

1. After navigating, wait ~1–2 s (or poll) for the lazy bundle to hydrate.
2. Confirm the chart drew with a DOM probe, not a picture — e.g.
   `document.querySelectorAll('.recharts-pie-sector, .recharts-rectangle, .recharts-funnel-trapezoid, .recharts-area-area, .recharts-line-curve').length > 0`.
3. Cross-check the data path: `POST /api/v1/analytics/dataset/query` returning `200` with rows means data and metadata are fine; an empty
   visual is then hydration timing or a renderer issue, ⛔ never a metadata bug. `gauge` renders as a single number by ADR-0021 design.

Gotchas, same workflow: a `NODE_MODULE_VERSION … requires …` flood on boot is `better-sqlite3` built for another Node ABI —
`pnpm rebuild better-sqlite3`, restart the dev server, unrelated to any app change · the Console dashboard route is
`/_console/apps/<manifest.id>/dashboard/<dashboardName>` (`app.objectstack.hotcrm`), ⛔ not `/_console/a/<appName>`, which bounces to
`/_console/home` · dev admin, seeded on an empty DB (dev only): `admin@objectos.ai` / `admin123`.
