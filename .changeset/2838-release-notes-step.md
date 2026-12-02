---
---

Release tooling and repository docs only, not shipped: the release procedure (`docs/RELEASE_STRATEGY.md`) now has the step every recent release took, rewriting the new `CHANGELOG.md` section for the marketplace listing's 8,000-character cap, and says what a major release's `### Major Changes` section must carry. `pnpm test` and `pnpm publish:marketplace:dry-run` refuse the version being released when its listing notes would be truncated, or when a `### Major Changes` section would drop its opening text or its Minor and Patch entries with no notice. A session dispatches `release.yml` or `publish-staging.yml` only when the maintainer has ordered that release.
