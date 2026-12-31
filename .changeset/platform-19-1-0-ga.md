---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Platform: HotCRM runs on the ObjectStack 19.1.0 release. Every `@objectstack/*` package moves from the prerelease `19.1.0-next.20261229.1` to `19.1.0`, the `latest` dist-tag. The manifests keep `engines.protocol: '^19.0.0'`.

**ObjectStack 19.1.0 or later is required.** A host still on ObjectStack 19.0 refuses this release with `INVALID_ARTIFACT_PACKAGE_ENTRY`: its metadata places related-list columns in the 19.1 `relatedLists` form, which 19.0 cannot read, so none of HotCRM's packages install and HotCRM is missing from the menu. Upgrade the host to 19.1.0 first, following the platform's 19.1.0 upgrade notes, then install HotCRM.
