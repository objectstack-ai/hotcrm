---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Platform: HotCRM moves from the ObjectStack 19.1.0 release to the 19.2 prerelease `19.2.0-next.20270101.1`, the `next` dist-tag. Every `@objectstack/*` package moves together. The manifests keep `engines.protocol: '^19.0.0'`, because the prerelease still speaks protocol 19.0.0.

A host on ObjectStack 19.1.0 still reads this build: its package parser accepts all six packages of the artifact. No HotCRM metadata changes with the move.

What people may notice on the new platform:

- A chart grouped by a field of a related record shows rows that have no related record in the empty group, sorted last, instead of under `(restricted)`, for a reader whom no read rule restricts on the related object.
- Approvers, fallback approvers, delegates and reassign targets given by email are found whatever the letter case of the address.
- A dashboard query whose date filter or date-macro range is the wrong way round is refused with `ANALYTICS_DATE_RANGE_UNRECOGNIZED` instead of answering an empty period.
- People who chose a language the app does not declare read the platform's own menus and system fields in that language.
