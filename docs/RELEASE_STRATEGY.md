# HotCRM Release Strategy

> Current release model for the single ObjectStack marketplace app.

## Release Unit

HotCRM releases as one ObjectStack release artifact, identified by its app package and
carrying its six modules beside it — service, revenue, marketing, Order to Cash, Expenses and Project Delivery
(seven packages, listed in `objectstack.config.ts`; ADR-0130 D4; one artifact, one version — D6):

| Field | Value |
| --- | --- |
| npm package name | `hotcrm` |
| ObjectStack manifest id | `app.objectstack.hotcrm` |
| Packages in the artifact | `app.objectstack.hotcrm` (`type: app`), `app.objectstack.hotcrm.service`, `app.objectstack.hotcrm.revenue`, `app.objectstack.hotcrm.marketing`, `app.objectstack.hotcrm.o2c`, `app.objectstack.hotcrm.expense`, `app.objectstack.hotcrm.psa` (`type: module`) |
| Namespace | `crm` |
| Current version | `7.1.0` |
| Publish artifact | output from `pnpm build` |

The active repository is not released as separate scoped npm packages.

## Version Sources

`changeset version` writes the first two from the changesets a release has
accumulated:

- `package.json` `version` — ⛔ never hand-edited
- `CHANGELOG.md` — the new release section is spliced in under the `# Changelog`
  title, and everything already below it is kept byte-for-byte. The release PR
  may rewrite that new section for the marketplace listing (Release Checklist,
  step 4), and nothing else: ⛔ never hand-edit the version number, an older
  section, or add an entry with no changeset behind it

The rest are matched by hand to the version it just wrote:

- the package manifests' `version` — the app package's in `src/sales/index.ts`, and
  each module's `version` and its `dependencies` ranges in
  `src/service/index.ts`, `src/revenue/index.ts`, `src/marketing/index.ts`,
  `src/o2c/index.ts`, `src/expense/index.ts` and `src/psa/index.ts` (Project Delivery's
  two: the app and the expense module);
  `pnpm verify` fails if any of them drifts from `package.json`
- marketplace publish note

## Release Checklist

1. Update source metadata and docs.
2. Run:

   ```bash
   pnpm verify
   ```

3. Cut the version. This one command writes `CHANGELOG.md` and bumps
   `package.json` — ⛔ do not hand-write the version, an older section or an
   entry with no changeset; the new section's rewrite is step 4:

   ```bash
   pnpm changeset:version   # changeset version
   ```

   Then set the package manifests' `version` to the version it just wrote — the
   app package's in `src/sales/index.ts`, each module's `version` and
   `dependencies` range in `src/service/index.ts`, `src/revenue/index.ts`,
   `src/marketing/index.ts`, `src/o2c/index.ts`, `src/expense/index.ts` and `src/psa/index.ts`.
   `changeset version` does not
   touch those files, and
   `pnpm verify` is what catches the drift.

4. Rewrite the new section for the listing, when the check below refuses it.
   The marketplace listing and the GitHub Release both read the new section
   through `scripts/lib/marketplace-release-notes.mjs`, which caps the text at
   **8,000 characters** (`RELEASE_NOTES_CAP`), counted after it strips the
   changeset gate lines, commit prefixes and card references. Over the cap it
   drops whole entries from the end; 6.7.0's generated section would have shown
   3 of its 27 entries, and two of the five upgrade steps were among those cut.
   The rewrite:

   - opens with what an administrator must know first: the platform version
     required, then the upgrade steps, numbered in the order they are run;
   - then the changes, grouped by area, one line each, each keeping its card
     number in parentheses (the listing strips it; a card number left in
     running prose is named in the dry-run log, for the PR to reword);
   - keeps the `First published release since X.Y.Z:` line as the section's
     first line when the section had one;
   - comes from the consumed changesets only. Their full text stays in git
     history: the `.changeset/*.md` files of the release PR's base commit.

   **A major release.** A section that has `### Major Changes` publishes that
   subsection alone: its opening paragraph and every other `###` subsection
   (`### Minor Changes`, `### Patch Changes`) are dropped. 7.0.0's listing lost
   its "Requires ObjectStack 19" paragraph and 9 Minor and Patch entries that
   way, with no notice. So a major release's section carries everything a
   reader needs under `### Major Changes`, requirement and upgrade steps first,
   grouped with `####` headings rather than `###` ones; the span line above
   is the one thing that stays before it.

   **The check.** `releaseNotesProblems()` refuses the version being released
   when its notes are over the cap or its `### Major Changes` section has
   reader text outside it. It runs in `pnpm test`
   (`test/release-notes-current-version.test.ts`), so the release PR's CI is
   red until the section is fixed, and in `pnpm publish:marketplace:dry-run`
   (step 6), which exits with `refusing to publish:` and the reason. Read the
   dry run's `release notes:` line: it names the size and the sections carried,
   and says `truncated` if anything was dropped. A generated section that
   passes the check ships as generated.

5. Build the artifact:

   ```bash
   pnpm build
   ```

6. Publish or dry-run publish:

   ```bash
   pnpm publish:marketplace:dry-run
   pnpm publish:marketplace
   ```

   The dry-run needs no credentials. The real publish reads `OS_CLOUD_URL` and
   `OS_CLOUD_API_KEY` from the environment and exits before doing any work if
   either is missing — see §Marketplace Publish below.

## Tag and GitHub Release

A `v<version>` tag on the merged release commit starts two workflows:
[`release.yml`](../.github/workflows/release.yml) creates the GitHub Release
from the version's `CHANGELOG.md` section, and
[`publish-staging.yml`](../.github/workflows/publish-staging.yml) publishes to
the staging marketplace. `release.yml`
refuses a tag cut with unconsumed changesets or one that differs from
`package.json`.

**A maintainer pushes the tag:**

```bash
git tag -a v7.0.0 -m "Release v7.0.0" <release commit>
git push origin v7.0.0
```

**A session that cannot push a tag dispatches `release.yml` on `main`** (an agent
session's git proxy allows pushes to its own branch only, #2865), and
`publish-staging.yml` after it, **only when the maintainer has ordered that
release** (ruling of 2026-12-02, #2838): ⛔ a session never dispatches either on
its own judgement that a release is due. Both inputs are
required: `version`, and `commit`, the full SHA of the release commit:

```bash
gh workflow run release.yml --repo objectstack-ai/hotcrm --ref main \
  -f version=7.0.0 -f commit=<full SHA of the release commit>
```

The run refuses a dispatch on any other branch, a commit not on `main`, and a
tag that already exists at another commit; then it runs the same guards and
build as the tag push, creates the annotated tag, and creates the Release.
`commit` has no default because the head of `main` is not always the release
commit: a PR merged after it without a changeset passes both guards at the same
version, and the tag would land on that PR instead.

The tag it creates is pushed as `GITHUB_TOKEN`, and GitHub starts no workflow
for that — so **the dispatch route does not publish staging**. The run's
summary says so and gives the command; unless staging already carries the
version, dispatch the staging publish on the new tag:

```bash
gh workflow run publish-staging.yml --repo objectstack-ai/hotcrm --ref v7.0.0
```

Production is promoted by hand either way (`publish-production.yml`).

## Marketplace Publish

The publish script is [`scripts/publish-marketplace.mjs`](../scripts/publish-marketplace.mjs). It is the preferred release path because it keeps marketplace package metadata in one place.

It authenticates in **service mode**: it takes both credentials from the process
environment and from nowhere else — it reads no credential file and no stored
session — and it exits before doing any work if either is missing.

| Variable | Value |
| --- | --- |
| `OS_CLOUD_URL` | Control plane for the target environment — `https://cloud.objectos.app` (staging), `https://cloud.objectos.ai` (production) |
| `OS_CLOUD_API_KEY` | Service token: a per-env, org-level secret |

⛔ `objectstack cloud login` does not satisfy this. That command authenticates the
CLI and stores its own session, which this script never reads — so it reports
success and the publish still dies with `OS_CLOUD_URL is required`.

Publish:

```bash
export OS_CLOUD_URL=https://cloud.objectos.app
export OS_CLOUD_API_KEY=…   # the service token, not a personal login
pnpm publish:marketplace
```

The same two variables are what CI sets, from the secret for the environment it
publishes to: [`publish-staging.yml`](../.github/workflows/publish-staging.yml) and
[`publish-production.yml`](../.github/workflows/publish-production.yml).

## Source Availability

This repository contains TypeScript source. Marketplace consumers install the compiled ObjectStack package artifact, not a set of separate source packages.

If source-code protection becomes a product requirement, document that as a new distribution design. Do not revive older multi-package instructions without re-validating them against the current repository.

## Compatibility Policy

Use semantic versioning for the app:

| Change type | Version impact |
| --- | --- |
| Fixes, docs, seed data corrections | Patch |
| Backward-compatible objects, fields, views, flows, actions | Minor |
| Renamed or removed objects/fields, permission changes that break users, migration-required behavior | Major |

## Release Artifacts To Check

Before announcing a release, confirm:

- `pnpm validate` reports the expected app name, version, object count, and UI count.
- screenshots in `assets/screenshots/` still represent the product.
- product docs in `content/docs/` match the behavior being released.
- internal docs in `docs/` do not reference retired multi-package paths.

## Historical Notes

Older release notes described private npm publishing for standalone domain packages. That model is archived under `docs/archive/2026-02/` and is not the current release process.
