# HotCRM Maintenance & Upgrade Playbook

> Scope: how to keep this single ObjectStack marketplace app healthy over time —
> the everyday change loop, platform (`@objectstack/*`) upgrades, seed-data
> verification, and version alignment.
>
> HotCRM is a **consumer** of the ObjectStack platform, not the platform itself.
> It therefore does **not** keep an ADR log (those live in the `framework` repo).
> Its decisions are business/domain decisions captured as metadata in `src/`,
> plus a changeset per change. See [README.md](README.md) for the doc map.

## 1. How HotCRM is managed

There is no separate "project management" system — the repo files **are** the
management surface. Know which file owns which fact:

| Concern | Source of truth |
| --- | --- |
| Conventions for humans + AI agents | [`AGENTS.md`](../AGENTS.md) |
| Customer requirements → product disposition | [`docs/requirements/`](requirements/README.md) |
| App identity (id, namespace, version) | the six package manifests — [`src/sales/index.ts`](../src/sales/index.ts) (the app, the artifact's identity) and one `src/<module>/index.ts` per module (`service`, `revenue`, `marketing`, `o2c`, `expense`), listed in [`objectstack.config.ts`](../objectstack.config.ts) — + [`objectstack.manifest.json`](../objectstack.manifest.json) |
| What metadata exists (live counts) | [`docs/STATUS.md`](STATUS.md) — regenerated from `pnpm validate` |
| How it ships | [`docs/RELEASE_STRATEGY.md`](RELEASE_STRATEGY.md) |
| What changed, per release | [`CHANGELOG.md`](../CHANGELOG.md) + `.changeset/` |
| Architecture overview | [`docs/ARCHITECTURE.md`](ARCHITECTURE.md) |
| User/admin docs | [`content/docs/`](../content/docs/) |

## 2. Everyday change loop (per PR)

1. Author metadata under the correct `src/{type}/` folder (see `AGENTS.md`).
2. Keep the locale bundles in sync — `src/sales/translations/` is the source of truth for
   which locales ship. *Supersedes the hand-copied count and locale enumeration that
   stood here — 2026-08-31 ruling, item 5.*
3. Add the matching user doc under `content/docs/` if behaviour changed.
4. Add a changeset describing the change.
5. Run the full gate and make sure it is green:

   ```bash
   pnpm verify
   ```

   `package.json` is the single source of truth for what that chain runs.
   *Supersedes the hand-copied `validate && typecheck && build && test` comment that
   stood here and named half of it — 2026-08-31 ruling, item 5.*

6. Open the PR. **Merge only after remote CI is fully green** — never `--auto`
   ahead of CI, and never edit on a shared `main` checkout (use a worktree).

## 3. Platform upgrade checklist (`@objectstack/*` bump)

This is the single riskiest routine operation, because a platform contract change
can silently invalidate existing metadata or **seed data** (see §4). Treat every
`@objectstack/*` version bump as a verification event, not a dependency tweak.

1. Bump all `@objectstack/*` deps in [`package.json`](../package.json) together —
   they are released in lockstep, so keep them on one version line.
2. Update `engines.protocol` in [`objectstack.manifest.json`](../objectstack.manifest.json)
   to the protocol the installed `@objectstack/spec` speaks — its handshake constant
   `PROTOCOL_VERSION` (`@objectstack/spec/kernel`), not the package version: spec
   19.1.0 still speaks `19.0.0`, so the range stays `^19.0.0` (the template manifest
   carries no `specVersion` since 18.4.0, ADR-0049), and the same
   range declared in all six package manifests
   ([`src/sales/index.ts`](../src/sales/index.ts),
   [`src/service/index.ts`](../src/service/index.ts),
   [`src/revenue/index.ts`](../src/revenue/index.ts),
   [`src/marketing/index.ts`](../src/marketing/index.ts),
   [`src/o2c/index.ts`](../src/o2c/index.ts),
   [`src/expense/index.ts`](../src/expense/index.ts); the list of packages is
   [`objectstack.config.ts`](../objectstack.config.ts)) and the manifest to the
   new protocol major (ADR-0087; the runtime refuses to load the app under a
   protocol major outside this range).
3. `pnpm install`.
4. `pnpm verify`. Validation failures here are usually metadata that a new
   platform contract just started enforcing — fix the metadata, do not pin back.
5. **Reset and reseed**, then smoke-test in the Console (see §4):

   ```bash
   pnpm demo:reset   # wipes .objectstack/data, rebuilds; seeds reload on first boot
   pnpm dev          # then open the Console and eyeball the seeded app
   ```

6. If `better-sqlite3` floods `NODE_MODULE_VERSION ... requires ...` on boot, the
   native binary was built for a different Node ABI — `pnpm rebuild better-sqlite3`
   and restart. This is an environment issue, not an app change.
7. Record the upgrade in the PR's **changeset**, not in `CHANGELOG.md`. The
   changeset *is* the upgrade's release-notes entry — what changed on the
   platform, what metadata was migrated and why — and it is the same entry §2
   step 4 already requires of every PR; the upgrade does not get a second one.
   ⛔ `CHANGELOG.md` is not hand-edited: `changeset version` owns it. Full rule
   in [`AGENTS.md`](../AGENTS.md), §⬆️ Platform Upgrades step 4.
8. **Check the release notes for `os migrate` steps that run against DATA, not
   metadata** — see §3.2. `pnpm verify` cannot catch these: they gate runtime
   behaviour on a deployment flag, so a fresh install is clean and an in-place
   upgrade is not.

### 3.2 Data migrations and enforcement gates (`os migrate`)

Steps 1–7 cover the app's own metadata. A major can additionally ship
migrations that rewrite or re-validate **stored rows**, gated behind a
deployment flag so the new enforcement turns on only once the data is known
clean. `demo:reset` hides these entirely — it starts from an empty database, so
a green local run says nothing about an existing deployment.

Run the metadata replay first, then each data gate as a dry run before
`--apply`:

```bash
os migrate meta --from <previous major>   # replays renames and key conversions
os migrate files-to-references            # dry run: media fields → sys_file records
os migrate files-to-references --apply    # convert, verify, record the flag
os migrate value-shapes                   # dry run: scan reference & JSON validity
os migrate value-shapes --apply           # record the gate if the scan is clean
```

For **17.0** specifically: `files-to-references` backfills the four media
fields this app declares (`crm_product.image`, `crm_product.datasheet`,
`crm_account.logo`, `crm_contact.avatar`) into `sys_file` records, and
`value-shapes` scans reference and JSON columns. Neither is needed for a fresh
install — no seed data populates a media field — but an in-place upgrade needs
both before strict validation is safe to enable.

`17.0.0-rc.5` adds a third, `os migrate summary-nulls`, which recomputes
roll-up `count` / `sum` columns left `NULL` on rows saved before the column
existed or before the create-time fix. **It applies to HotCRM**: the app
declares platform roll-up fields (`Field.summary(`) over child objects in
the sales, revenue, Order to Cash and Expenses packages, and
`master_detail` relationships beside them — `git grep -n "Field.summary(" -- src`
lists the roll-ups, `git grep -n "Field.masterDetail(" -- src` the relationships.
The platform computes a roll-up when a child row is written, so a roll-up
field that a release adds is empty on every parent saved before the upgrade
until this command fills it.

Run it — `os migrate summary-nulls` for the dry run, then with `--apply` —
once after an in-place upgrade to any release whose upgrade notes name it
(6.7.0 does: step 1 of its upgrade list in [`CHANGELOG.md`](../CHANGELOG.md)
fills Order Amount and the order count on the contracts saved before it), and
whenever a change of yours adds a `Field.summary(` to an object that already
has rows. A fresh install does not need it. Some aggregates are still not
platform roll-ups: `crm_opportunity.amount`, the `crm_quote` totals and the
campaign metrics are ordinary number fields written by the hooks in
`src/*/objects/*.hook.ts`, and this command neither seeds nor recomputes them.
The quote's Line Items Total and the deal's Pre-Discount Amount are roll-ups
(§3.7).

**A field that becomes optional needs `os migrate apply` on a self-run
database.** When HotCRM relaxes a field that used to be NOT NULL, it declares
`storage: { notNull: false }` on it (`crm_contact.email`, hotcrm#2683; the
`first_name` and `last_name` of `crm_contact` and `crm_lead`, #2684). A managed install or upgrade of the package relaxes the column by
itself; a self-run server does not at boot — it logs one
`[schema-drift] … declares \`storage: { notNull: false }\`` line per column,
and a save that leaves the field empty is refused as *required* until the
column is relaxed. Run `os migrate plan`, which lists each column under
*Needs confirmation* as `relax_not_null`, then `os migrate apply` (`--yes`
when unattended) with the server stopped. Relaxing a column loses no data. A
fresh install needs nothing.

**A field that turns from a formula into a stored value needs
`os migrate stored-expressions` on a self-run database.** HotCRM stores a value
computed from other fields with `Field.text({ readonly: true, expression })`
(`crm_contact.full_name`; `crm_lead.full_name` since hotcrm#2703, a formula
before). A managed install or upgrade of the package fills the existing rows by
itself (objectstack#35390; its answer names the field under
`stored-expression-filled`, and each filled lead gets one Activity entry
"Full Name: ∅ → …" and one audit row, with no actor). A self-run server adds
the column at boot and leaves every existing row NULL until that row is next
saved (a converted lead included: its Description and Notes stay editable).
The boot log names the field in one
`[stored-expression] stored computed field(s) hold NULL` line; `os migrate plan`
and `os migrate apply` do not list or fill it (the column itself is in sync).
Until the command below runs, an operator sees, on every lead not saved since
the upgrade (measured on 19.0.0):

- the lead lists show the name as "—"; the dash still opens the lead;
- the Lead Pipeline and Lead Cards cards fall back to the record title
  (name and company);
- sorting a list by Full Name treats those leads as blank;
- search still finds every lead by its name (it reads the record title too);
- Add to Campaign on a lead that opted out of email answers with no name
  (" has opted out of email, …");
- Convert Lead's first screen names the new contact by the last name alone.

With the server stopped (or before the first boot of the new version: the
command adds the column itself), run the dry run, then `--apply` (`--yes` when
unattended: without it, a non-interactive `--apply` exits 1 and writes nothing):

```bash
os migrate stored-expressions --object crm_lead --field full_name                # dry run: counts the rows
os migrate stored-expressions --object crm_lead --field full_name --apply --yes  # fills them
```

It writes only rows that still hold NULL, leaves `updated_at` alone, writes no
Activity or audit entry, and can be rerun. A fresh install needs nothing.

If a scan reports rows it cannot convert, the escape hatches downgrade the new
enforcement to warnings while you fix the data. They are temporary, not a
destination:

| Variable | Effect |
| --- | --- |
| `OS_ALLOW_LAX_MEDIA_VALUES=1` | File-value verification warns instead of failing |
| `OS_ALLOW_LAX_VALUE_SHAPES=1` | Reference/JSON validation warns instead of failing |
| `OS_ALLOW_LAX_ACTION_PARAMS=1` | Action-param shape enforcement warns instead of failing |
| `OS_DATA_VALUE_SHAPE_STRICT_ENABLED=1` | Opt into strict value shapes immediately, without the gate |

### 3.1 Destructive schema drift — database-only columns after an upgrade

`os migrate plan` diffs the live database schema against the current metadata.
After a platform upgrade it can report columns that exist in the database but
are not described by any metadata the planner can see. Some are genuine orphans
— companion columns an older platform version provisioned automatically and the
new version no longer does. A genuine orphan is harmless (nothing reads or
writes it), so cleaning it up is **deferred by design**: schedule it for a
maintenance window instead of bundling it into the upgrade itself. Others are
not orphans at all, only invisible to the planner, and dropping them causes an
outage — so the first job is always to tell the two apart.

> [!WARNING]
> **Not every "orphan" the planner reports is really an orphan.** `os migrate
> plan` describes the schema as the *migrate CLI* understands it, which is not
> always what the *running server* provisioned. A column the runtime creates and
> actively uses can show up as database-only, and dropping it breaks the feature
> that depends on it. Confirm what a column is for before you let anything drop
> it — see the `__search` case below for a live example of this exact trap.

**Known false positive — `__search` companion columns
([#528](https://github.com/objectstack-ai/hotcrm/issues/528)).** After the 17.0
upgrade, `os migrate plan` reports 9 database-only `__search` columns
(`crm_competitor`, `crm_opportunity_line_item`, `crm_quote_line_item`,
`crm_task`, `sys_metadata`). **They are not orphans — do not drop them.**
Column-level comparison on two freshly created databases from the same artifact
showed the split clearly: the database created by `objectstack dev` has 34
columns on `crm_task` *including* `__search`, while the one created by
`os migrate plan --database-url <new file>` has 33 *without* it — and migrate
reports 0 destructive changes against the database it built itself. The
`__search` columns are live pinyin search-companion columns that the dev runtime
provisions and reads; the report is a **schema-view mismatch between the migrate
CLI and the dev runtime**, filed upstream as
[objectstack#3955](https://github.com/objectstack-ai/objectstack/issues/3955).
Dropping them removes working search columns, and the next dev boot may simply
recreate them. **Take no cleanup action on this class until #3955 is fixed.**

Cleanup procedure — for columns you have *positively identified* as genuine
orphans (the `__search` class above is excluded until #3955 lands):

1. **Stop the service first.** Applying destructive schema changes under live
   traffic is unsafe — see ObjectStack platform issue #526.
2. Back up the database (for a local dev database, copy `.objectstack/data`).
3. Run `os migrate plan` and read the whole plan. Clear **every** destructive
   entry against two questions, not one:
   - *Does it back a field you still declare?* If yes, stop and fix the metadata
     drift instead of dropping the column.
   - *Is it a runtime-provisioned companion column* (search/index/derived
     helpers such as `__search`)? These belong to the running server, not to
     your metadata, so the planner cannot vouch for them. If you cannot prove a
     column is dead, treat it as live and stop.

   A useful proof: point `os migrate plan --database-url` at a **freshly
   created** database from the same artifact and compare column lists. Anything
   present in both is being provisioned on purpose, whatever the plan calls it.
4. Run `os migrate apply --allow-destructive`.
5. Restart the service and smoke-test: `os migrate plan` should now be clean,
   and global search in the Console should still return records.

`--allow-destructive` drops columns irreversibly — never run it without the
backup from step 2, and never against a database whose plan you have not read.

### 3.3 Backfilling a hook-derived column

Some HotCRM columns are **derived**: no one authors them, a lifecycle hook
computes them from another field on every write. Two of them are match keys the
lead-conversion flow reads (#626):

| Column | Derived from | Writer |
| --- | --- | --- |
| `crm_account.name_normalized` | `crm_account.name` | `account_protection` |
| `crm_lead.company_normalized` | `crm_lead.company` | `lead_duplicate_check` |

A **fresh install needs nothing here.** Seed writes run lifecycle hooks
(`skipTriggers` suppresses record-change automation, not hooks — measured in
#617), so every seeded and every subsequently created row gets its key stamped
on insert.

An **in-place upgrade does**. A row written before the column existed holds
`NULL`, and the two objects then fail in two different ways — both measured, and
worth knowing apart when triaging:

- **An account with no key is invisible to the match.** The conversion finds
  nothing and creates a *second* account for a company that already has one —
  silently. This is the failure that makes the backfill non-optional: it is
  more duplicates than the behaviour the change replaced.
- **A lead with no key is refused at conversion.** **Convert** opens a
  "Conversion refused" dialog before the conversion form, and nothing is
  written. (Before hotcrm#2017 a `NULL` key silently matched an unrelated
  key-less account, and an absent key failed the run in `get_record`.) Re-save
  that lead's `company` and convert again.

> [!NOTE]
> **This section is a contingency, not a step in any current upgrade.** HotCRM's
> deployment shape today is **fresh installs only**, which is the whole reason
> the procedure below is documented rather than automated, and the reason
> `name_normalized` carries no unique index (see `src/sales/objects/account.object.ts`).
> Both conclusions are conditional on that premise. If HotCRM ever acquires
> long-lived installs that upgrade in place, re-read this section and the index
> decision together — neither is a universal judgement.

The backfill is a **re-save**: write a row's own `name` / `company` back to it
and the hook derives the key. Nothing else about the row changes, and re-saving
a row that already has a key is a no-op — so the pass is idempotent and safe to
repeat or to run over every row rather than hunting for the empty ones.

1. **Take a database backup.** This rewrites every account and lead row.
2. **Read the rows.** Any path you already use is fine — a Console export, a
   `GET` against the record API, or a direct read replica query. You need only
   `id` plus the source field (`name` for accounts, `company` for leads).
3. **Write each row back to itself**, one `PATCH` per record, against the
   record endpoint `PATCH {basePath}/data/:object/:id` (`basePath` is
   `/api/v1`):

   ```bash
   curl -s -X PATCH "$HOTCRM/api/v1/data/crm_account/$ID" \
     -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
     -d '{"name": "Acme Corp"}'          # the row's OWN current name
   ```

   Do **not** send `name_normalized` itself: it is `readonly`, so an incoming
   value is stripped, and the hook would overwrite it anyway. Repeat for
   `crm_lead` with `{"company": "…"}`; converted leads can be skipped
   (`is_converted = true`) — nothing converts them again.
4. **Verify.** No row should be left with an empty key, and the end-to-end
   check is the one that matters: convert a lead whose company differs from an
   existing account only in case or spacing, and confirm it **reuses** that
   account instead of creating a second one.

### 3.4 Backfilling the stored record titles (#2230)

Four objects title their records with a stored field the engine computes from
the row's own columns (`display_title`; `full_name` on `crm_contact`): contact,
lead, forecast and case. Nine did until #2369 row 10 moved five of them to their
name (§3.5). They were formulas before #2230, computed on read and stored
nowhere, so the import could not match a lookup cell against them
(objectstack#24981 ruling A).

A **fresh install needs nothing**: every insert stores the title, the seed's
included.

An **in-place upgrade does**. The migration adds the column, and every row
written before it holds `NULL` until it is next updated by id. Until then its
record header, lookup chip and search hit fall back to the record id, and a
lookup cell naming it by title does not import. Measured on a dev database
created on the formula titles and served on the stored ones: all 134 seeded
rows came up untitled.

`scripts/backfill-record-titles.ts` is the writer. It is report-only without
`--apply`, touches only rows with no title, and is rerunnable. For each such
row it re-sends one of the row's own fields unchanged, so the update recomputes
the title; the field it re-sends per object is its `TITLES` table. On that
database it titled 134 of 134 rows with exactly the value the formula had
answered, including an accepted and an expired quote (their freeze then let the
engine's own title through, `quote.hook.ts`; the converted-lead freeze in
`lead.hook.ts` does the same). The re-save is an ordinary update, so the
script's header names the one automation that can act on it.

**A forecast's owner name (#2435).** A forecast's title names its owner from
`owner_name`, a copy of the owner's name the row stores, which the
`forecast_owner_rename` flow rewrites when the user is renamed. A database
upgraded to #2435 holds no copy on older rows: their stored title still reads
the name it was written with, so nothing looks wrong, but a later rename of
that user leaves them behind. Each such row heals at its next save; the same
script heals them all at once, since it also counts a forecast with an owner
and no `owner_name` as stale and re-sends its `period_label`.

### 3.5 Titles that became the name (#2369 row 10)

Account, product, quote, campaign and knowledge article are titled by their
name alone (`title` on the article); the stored `display_title` field is gone
from all five. Their title needs no backfill: every row already stores its name.

**The old column stays in the database.** Measured on ObjectStack 18.3.0, a
database created before this change and served after it: boot is not refused,
and the boot log names each of the five `display_title` columns as
`[schema-drift] … column exists in the database but not in metadata
(orphaned)`. Reads no longer return it and writes no longer touch it. Dropping
it is an operator's choice, never automatic:
`os migrate apply --allow-destructive`.

**Line items catch up on their own.** Each opportunity and quote line stores a
copy of its product's title (`product_title`). On the same database the lines
still held the old `PRD-0001 - Name` copies after boot; the first reads of the
line lists re-sent each product's name and the mirror re-stamped every line to
the name (`line_item_product_title_backfill`, `src/revenue/objects/product.hook.ts`).
To finish them in one go instead, run `scripts/backfill-line-product-title.ts`,
which now compares each line against the product's name.

### 3.6 Naming the contracts saved before Contract Name (#2746)

A contract is titled by its **Contract Name** (`crm_contract.name`, required).
A **fresh install needs nothing**: the demo contracts are seeded with names and
every new contract must have one.

An **in-place upgrade does**. The migration adds the column, nullable on
purpose: on ObjectStack 18.6.0 adding a NOT NULL column to the existing
contract table fails the contract's whole schema sync (measured on SQLite:
`Cannot add a NOT NULL column with default value NULL`), which would leave
contracts unwritable. So `required` holds every new write, and the rows written
before it hold `NULL` until they are named. Until then their record header,
lookup chips, approvals and notices fall back to the record id (a notice names
the contract by its number alone), and they still save any edit that does not
touch the name.

`scripts/backfill-contract-names.ts` is the writer. It is report-only without
`--apply`, touches only rows with no name, and is rerunnable. Each contract
gets its source quote's name — the quote of an order that names the contract,
else the one accepted quote of its opportunity — otherwise the account's name
and its start date (`Acme Corporation 2026-11-24`). It writes `name` alone, so
the status and every other field stay as they are; a contract whose stored
term and dates already disagree is refused by `contract_validation` and is
listed for a person to fix.

### 3.7 Line amounts and their totals (#2952)

A line's **Total** (`total_price`) on the opportunity line, the quote line and
the order line is a stored computed field: the engine computes quantity ×
sales price less the line discount on every insert and update. Before #2952 it
was a formula, computed on read and stored nowhere. The quote's **Line Items
Total** (`crm_quote.line_items_total`) and the deal's **Pre-Discount Amount**
(`crm_opportunity.pre_discount_amount`) are platform roll-ups that sum it; they
are what gives each line table its totals row (objectstack#39800).

A **fresh install needs nothing**: every seeded and every new line stores its
total, and the roll-ups follow.

An **in-place upgrade does**, and **both commands run before anyone works in
the upgraded app**. The migration adds the columns, and every line written
before it holds no Total until it is next saved; the two roll-ups hold nothing
until a line under them is written. Until the commands have run, a line's Total
is empty everywhere it is read: the line tables and their totals row, the
printed quote (Print Quote's line Total column), and the billing hand-off,
whose payload sends each line's `total_price` (`LINE_ITEM_FIELDS`,
`src/sales/flows/_billing-endpoint.ts`): a deal won in that window hands billing
lines with no total. Run the two platform commands, in this order, each first
as a dry run:

```bash
os migrate stored-expressions --object crm_opportunity_line_item --object crm_quote_line_item --object crm_sales_order_line
os migrate stored-expressions --object crm_opportunity_line_item --object crm_quote_line_item --object crm_sales_order_line --apply
os migrate summary-nulls --object crm_quote --object crm_opportunity
os migrate summary-nulls --object crm_quote --object crm_opportunity --apply
```

The first fills each line's Total. It writes each line through the engine's
ordinary update, so the write runs the line's hooks and the platform's roll-ups
as any line edit does: the two roll-ups of a parent whose lines it writes are
recomputed there and then, and the parent's own hook-kept figures are recomputed
too. An open deal's **Amount** (`opportunity_amount_rollup`), the **Subtotal**
of a quote that is not Accepted or Expired and, from it, its **Discount
Amount** and **Total Price** (`quote_total_rollup`, `quote_workflow`), and a
Draft order's **Subtotal** (`sales_order_total_rollup`) are written again from the same lines, each line
to the cent, so they keep their value unless a line's product carries a
fraction of a cent, where the figure moves by the cent the line now rounds to.
A closed deal and an accepted or expired quote are left alone by those hooks,
as always, and so is a Confirmed, Completed or Cancelled order (#2960). The second fills the roll-ups the first did not reach: a parent with
no lines, and any parent whose lines were already complete. Both are
idempotent: a re-run with nothing listed is the verification.
`test/line-amount-rollup.test.ts` runs the same two passes against a database
whose lines and parents were emptied, and reads back the card's figures.

A roll-up recomputes on every line write, whatever the parent's stage or
status (measured on 19.0.0-next.5). Only a system write can still change a
closed deal's or a settled quote's lines, and then Pre-Discount Amount and Line
Items Total follow the lines while Amount, Subtotal and Total Price stay what
was closed or accepted.

### 3.8 Won deals take their accepted quote's net amount (#2945)

From #2945, accepting a quote close-wins its deal at the quote's **net
amount**, subtotal less discount amount, tax and shipping excluded
(`quote_on_accepted`). A deal won before it kept the pre-discount line total, so
every won figure that reads `crm_opportunity.amount` overstates a discounted
deal. The maintainer's ruling (2026-12-06) is to move those deals once.

A **fresh install needs nothing**: the seed's one accepted quote carries no
discount.

An **in-place upgrade does**, after §3.7 (the deal's Pre-Discount Amount keeps
the line total, so nothing is lost). The writer is the packaged flow **Won Deals
Take Their Accepted Quote's Net Amount** (`won_net_amount_backfill`), shipped
switched off:

1. Scheduled work must be on for the deployment (the default since
   ObjectStack 19.1.0: `OS_AUTOMATION_SCHEDULED_WORK_ENABLED` unset or
   `true`/`1`/`on`/`yes`, not `false`/`0`/`off`/`no`; see
   `content/docs/(operate)/administration/automation.mdx`).
2. Switch the flow on (Administration › Automation, *Switching a packaged
   flow*). It runs on the hour.
3. After one run, read it in **App Studio → Developer → Flow Runs**, and switch
   it off.

**Which deals it writes.** A deal its quote's acceptance closed is told apart
by its **Win Reason**, *Quote Accepted* (`quote_accepted`): the value
`quote_on_accepted` writes when it closes a deal nobody had given a reason. It
writes such a Closed Won deal when the deal has exactly one Accepted quote with
a subtotal above 0, in the deal's own organization, and only when its Amount is
not already that quote's net. It leaves alone:

- a deal closed by hand, whatever its reason;
- a deal whose rep had recorded a win reason before the quote was accepted:
  nothing stored tells it from a hand close. To find these, list the Closed Won
  opportunities whose Win Reason is not *Quote Accepted* and that have an
  Accepted quote, and compare each Amount with that quote's Subtotal less its
  Discount Amount;
- a deal with two Accepted quotes, since which one it was won at is recorded
  nowhere;
- an open or lost deal.

A second run reads the same deals and writes none of them.

**No silent cut-off.** One run reads at most 20,000 such deals
(`WON_NET_SWEEP_LIMIT`). A run that reads that many may not have seen them all:
it ends *refused* in the run history and says so, instead of ending as if it
had. Running it again does not reach the rest (#2960): the read has no order,
and a deal already at its net still matches it, so every run reads the same
first 20,000. The read cannot leave those deals out or page past them, since a
flow's record read neither compares two figures nor sorts. The way through is
narrower copies, the same Studio path as the isolated tenancy below: copy the
flow, add a **Close Date** range to its `find_won_deals` filter (for example
`close_date: { $gte: '2025-01-01', $lt: '2025-07-01' }`) so that one range
holds fewer than 20,000 such deals, switch the copy on for one run, then off,
and repeat with the next range until every Close Date is covered. Delete the
copies afterwards. A copy that still ends *refused* covers too wide a range:
halve it.

**Isolated tenancy.** Under the `isolated` posture a scheduled flow that names
no organization is not armed, so the shipped flow never runs there. The path is
one copy per organization: in Studio, copy the flow, set its start node's
`organization` (the schedule's acting organization, `SCHEDULE_ORGANIZATION_KEY`
in `@objectstack/spec/automation`) to that organization's id, switch the copy
on for one run, then off and delete it. Each copy reads only its own
organization's deals.

Why a flow and not a script over the API: a won deal's Amount is frozen against
every person's write, an administrator's included (`opportunity_lifecycle`).
A scheduled run carries no user, so its write is the system's, as a seed's is.

What it does not change: a past period's forecast snapshot, which copied the
old amount (the current period recomputes on its own run).

### 3.9 Billing records without an owner (#3069)

Payment plan steps, invoice requests, invoices and payments belong to the owner
of their order, else of their contract, else of their account. A row stored
without an owner, such as the plan step 7.2 or earlier wrote for a confirmed
order, gets that owner from the packaged flow **Fill In Missing Owners on
Billing Records** (`billing_owner_fill`), every hour and switched on. Nothing
is to be done by hand where scheduled work runs (§3.8, step 1).

It writes `owner_id`, on rows whose owner is empty. An invoice without a due
date also gets the one its payment terms give: `invoice_figures` fills it on any
save. Nothing else changes, and reverting leaves both. A row none of whose
documents has an owner is not read until one has. A row that breaks a
rule of today keeps no owner, and the run history names it and the rule.

**A group of companies.** When neither the order nor the contract of a record
has an owner, the record goes to the account's owner, who may be of another
company and then sees it: give such orders an owner **before** the update.

**No silent cut-off.** One run reads at most 5,000 rows of each object
(`OWNER_FILL_LIMIT`) and ends *refused* when it read that many of one. Filled
rows are not read again, so the next run goes on with the rest. Only 5,000 or
more rows of one object that are refused every time could hold the others back:
correct those the run names first.

**Where it does not run.** On a Free hosted environment scheduled flows are not
armed: use **Change Owner** on the order, to a colleague and back, which its
records follow. Under the `isolated` tenancy, as in §3.8, a scheduled flow that
names no organization is not armed either: do the same, or copy the flow once
per organization, set its start node's `organization`, and leave the copies
on.

## 4. Seed-data staleness — the #1 HotCRM pitfall

Stale seed data is the most common cause of "Studio shows a red
'metadata is invalid' banner" or "the home page lists pending issues." It is
**almost always the seed, not a designer bug**: a platform contract changed
(a validation rule was retired, a dashboard now requires a `dataset` + values),
and the fixtures in `src/*/data/` were never updated to match.

After any platform upgrade, or whenever Studio shows validation banners:

1. `pnpm validate` — confirm the **metadata** itself is clean.
2. `pnpm demo:reset && pnpm dev` — reseed from a clean DB.
3. Open the Console and visually verify the seeded records, dashboards, and
   views render. For dashboards, **wait for the lazy-loaded chart bundle** before
   judging an empty card (see `AGENTS.md` → "Verifying UI in the browser").
4. If a banner persists, fix the offending fixture in `src/*/data/`, not the
   designer or the platform.

### 4.1 Staffing the demo org (`pnpm demo:staff`)

A reseeded org has records but no PEOPLE. On a fresh install exactly one user
exists (the dev admin), the platform hands every seeded record to them when
the seed settles (its seed-ownership claim; no HotCRM flow is involved), and `sys_user_position` is empty — so every position-based sharing rule this app
ships grants nobody anything, and `opportunity_approval`'s `manager_review` node
opens with an empty approver slate while `lockRecord` holds the record ([#640]).

```bash
pnpm dev          # terminal 1 — leave running
pnpm demo:staff   # terminal 2 — once, after the server is up
```

It can be started as soon as the server answers: a fresh database keeps loading
its seed for a while after that, and the script waits for the seed to finish
(up to 180 s, `--seed-wait SECONDS`) before it hands anything over ([#2206]).

That creates the non-admin demo users the table declares (`na.rep@` /
`eu.rep@` / `sales.manager@` / `service.agent@` / `service.manager@` /
`finance.controller@` / `ar.accountant@` / `consultant@objectos.ai`, all `demo1234`), assigns
their positions and the two reps' manager, hands them the demo book by
re-stamping `owner_id` on the routed objects (each seeded case goes to the
service manager when it is escalated or critical, to the service agent otherwise;
each quote, contract and order to the owner of its deal), and re-evaluates every sharing
rule so the already-seeded accounts materialise grants. It is idempotent,
self-verifying (non-zero exit if the layers do not connect) and prints both what
each user can see and what each user owns:

```
north_america_territory  matched=  6  holders=1  granted=6
europe_territory         matched=  2  holders=1  granted=2
na.rep@objectos.ai sees 6 account(s) · countries: [CA, US]
eu.rep@objectos.ai sees 2 account(s) · countries: [DE, UK]

── Ownership census (rows each identity owns = the agent-visible floor) ──
   object               total          na.rep          eu.rep   sales.manager
   crm_opportunity         23              16               5               2
```

The two finance users (Finance Controller, Accounts Receivable) are there to
show the Order to Cash screens as finance: each reads every invoice and payment
and the account's Order to Cash figures, and the script checks, signed in as
each, that invoices and payments answer them with rows. Neither owns any seeded
record — finance does not own the routed book ([#2821]).

The consultant (Project Team Member) and the project staffing ([#3023], [#3028])
left with Project Delivery (hotcrm#3214); they are kept in `parked/project-delivery/`.

The two reps have the sales manager as their manager ([#3036], D2 a), so she
approves what they submit; nobody else has one. The script sets it through
`POST /api/v1/auth/admin/set-user-manager`, the door Setup's *Set Manager* uses:
the data API refuses `sys_user.manager_id`. A manager somebody set by hand stays.

The Expenses app cannot be seeded either, so the script files its rows as the
people themselves ([#3038]): expenses, itinerary lines and travel requests
written signed in as their owner, sent with the app's submit actions, decided
by the sales manager, the dev admin (the project's manager) or finance through
the approvals door, and one report marked paid by the finance controller. It
never writes a status. The story is a table in
[`scripts/lib/demo-expenses.ts`](../scripts/lib/demo-expenses.ts). It is filed
once, dated from the day it is filed, and a later run leaves it alone; it is in
English, as a local boot's sample data is. The large report is sized from
`EXPENSE_FINANCE_REVIEW_AMOUNT`, and the rejected dinner is over the sample
client entertainment standard on purpose. The script then reads each person's
lists signed in as them and exits non-zero if one is empty. That includes a
list somebody emptied by using the demo: `pnpm demo:reset` gives a fresh set.

A vote on a knowledge article names its reader, so it cannot be seeded either
([#3039]). The two reps, the service agent and the service manager vote on five
published articles with the article's own Helpful and Not Helpful actions, and
the app recounts each article from its votes. The votes are a table in
[`scripts/lib/demo-article-votes.ts`](../scripts/lib/demo-article-votes.ts).
A person who already has a vote on an article keeps it, a changed one included,
so a second run adds none and a stopped run is finished by running it again; a
vote somebody withdrew comes back. The script exits non-zero when the app
refuses a vote or an article's counts are not its votes.

Leads go to the rep whose territory holds the account the lead's company
matches. The rest are dealt in seeded-email order to the rep with fewer leads,
and every third stays with the sales manager. The deal is made once: a database
staffed by an earlier version keeps its old owners until `pnpm demo:reset`.

Quotes, contracts and orders go to the owner of the deal they name; one that
names no deal goes to the rep whose territory holds its account ([#3069]). The
account's own owner does not count: that is the dev admin, on purpose (below).
The script does not write plan steps, invoice requests, invoices or payments:
the app gives them the owner of their order, else of their contract, so they
move with it. A payment on an account alone stays with the account's owner.
Every quote, contract and order in the sample data is on a North American
account, so the North America rep has them all and the Europe rep has none; the
sample data has no invoice request. A second run hands over what is still on the
dev admin, so a database staffed by an earlier version gets these too.

What is locked: a document waiting for approval stays where it is, and the run
says so; decide or recall the approval and run the script again. An activated
contract, a completed order or an accepted quote goes over, because their locks
hold the terms and not the owner. A row the server refuses for any other reason
keeps its owner, the rest goes over, and the script exits non-zero naming the
row and the reason.

Who exists and which positions they hold is a table —
[`src/sales/sharing/demo-staffing.ts`](../src/sales/sharing/demo-staffing.ts). Adding a
person is adding a row.

Three things worth knowing before changing any of it:

- **It is a script, not metadata, on purpose.** A real deployment must install
  none of these accounts, so nothing in the published artifact may be able to
  create a user. `test/demo-staffing.test.ts` fails if a seed dataset or a flow
  node ever writes `sys_user` / `sys_member` / `sys_user_position`.
- **Re-evaluating the rules is not optional.** `plugin-sharing` materialises
  grants from a record-write hook that returns early on `isSystem` writes, and
  every seeded row is written with `isSystem: true`. Staffing alone therefore
  leaves `sys_record_share` empty until a rule is re-evaluated (a server restart
  does it too, via the boot backfill).
- **The reps must not own the ACCOUNTS — but they must own their pipeline.**
  `crm_account` is `private`, so the OWD baseline already admits a record's
  owner: a share to the owner demonstrates nothing, and account ownership
  therefore stays with the dev admin the platform's claim gave it to. The script still exits
  non-zero if a demo user turns out to own a seeded account.
  Every OTHER routed object is the opposite case ([#1759]). The platform's
  seed-ownership claim gives them all to the dev admin, which an API key never notices — it runs as
  the human, so `viewAllRecords` applies — while an agent connecting over OAuth
  sees only what its user owns or holds a share on (the ceiling in
  [objectstack#16549], which `viewAllRecords` deliberately does not lift). So a
  demo salesperson asking their agent about the pipeline got **0** opportunities
  and **0** tasks. The routes in `src/sales/sharing/demo-staffing.ts` fix that by
  ownership alone — no profile, permission set or sharing rule is touched — and
  they hand each identity a SUBSET (NA rows to the NA rep, EMEA to the EU rep,
  everything with no resolvable territory to the manager), because putting the
  whole book on one demo user would replace "sees 0" with "sees all" and lose
  the demonstration that row-level security is on at all.

[#640]: https://github.com/objectstack-ai/hotcrm/issues/640
[#1759]: https://github.com/objectstack-ai/hotcrm/issues/1759
[#2206]: https://github.com/objectstack-ai/hotcrm/issues/2206
[#2821]: https://github.com/objectstack-ai/hotcrm/issues/2821
[#3023]: https://github.com/objectstack-ai/hotcrm/issues/3023
[#3028]: https://github.com/objectstack-ai/hotcrm/issues/3028
[#3036]: https://github.com/objectstack-ai/hotcrm/issues/3036
[#3038]: https://github.com/objectstack-ai/hotcrm/issues/3038
[#3039]: https://github.com/objectstack-ai/hotcrm/issues/3039
[#3069]: https://github.com/objectstack-ai/hotcrm/issues/3069
[objectstack#16549]: https://github.com/objectstack-ai/objectstack/issues/16549

## 5. Releasing

HotCRM ships as **one** release artifact (`hotcrm` / `app.objectstack.hotcrm`)
carrying six packages: the app package and five modules. `changeset version` writes
`package.json` and `CHANGELOG.md`; the six package manifests' `version`
(`src/sales/index.ts`, `src/service/index.ts`, `src/revenue/index.ts`,
`src/marketing/index.ts`, `src/o2c/index.ts`, `src/expense/index.ts`)
and the marketplace publish note
are matched to it by hand, and `pnpm verify` fails if a manifest drifts from
`package.json`.

Which file each of those is, and the full procedure (cut the version, build the
artifact, dry-run, publish), live in [`RELEASE_STRATEGY.md`](RELEASE_STRATEGY.md)
§Version Sources and §Release Checklist. Do not duplicate them here — this list
was a fourth copy of that one, and it is what let `CHANGELOG.md` go on reading as
a file a releaser aligns by hand.

> **Keep `STATUS.md` honest.** It is a snapshot, not live — regenerate its counts
> and version from `pnpm validate` whenever they drift from `package.json`.

## 6. When HotCRM actually needs a design doc

Rarely. HotCRM does not use the platform's ADR-NNNN system. Reach for a short
design note (placed in `docs/`, archived to `docs/archive/` when superseded) only
when a decision is **cross-cutting and hard to reverse** and a future maintainer
would need the "why" — e.g. the explicit `crm_` prefix convention already
recorded in `AGENTS.md`. Routine "added an object / view / flow" work needs a
changeset, not a design doc.
