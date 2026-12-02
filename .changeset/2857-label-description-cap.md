---
---

Clause-②: no
Metadata-protocol: none

Repository upkeep, nothing ships to customers: the `docs-en-only` label description in `.github/labels.yml` is shortened to fit GitHub's 100-character cap so `Label Sync` on `main` can apply the manifest again, the live `tooling` and `tracking` labels are declared, and `test/label-manifest.test.ts` refuses any manifest description over 100 characters in PR CI.
