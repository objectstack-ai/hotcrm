---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Platform: HotCRM moves from the ObjectStack 19.1.0 release to the 19.2 prerelease `19.2.0-next.20270101.1`, the `next` dist-tag. Every `@objectstack/*` package moves together. The manifests keep `engines.protocol: '^19.0.0'`, because the prerelease still speaks protocol 19.0.0.

A host on ObjectStack 19.1.0 still reads this build: its package parser accepts all six packages of the artifact. No HotCRM metadata changes with the move.

What people may notice on the new platform:

- Claim on a lead or case queue no longer takes a record that a colleague claimed a moment earlier, even for a person who may change owners.
- On a record that is closed, or held by an approval that locks it, Change Owner, Move to Another Company and Claim are shown disabled.
- On a parent record the reader may read but not edit, a child list that follows its parent's access offers no New, Import, Add, Edit or Delete. A child list's authored columns are always shown, even when they are empty.
- A tab or wizard step whose every field is closed to the reader is hidden.
- A phone search finds a number whatever way its digits are written.
- A chart grouped by a field of a related record shows rows that have no related record in the empty group, sorted last, instead of under `(restricted)`, for a reader whom no read rule restricts on the related object. In HotCRM this is only the Account Industry grouping of opportunities on the executive dashboard, and an opportunity's account is required and stored not-null, so the case cannot arise for a stored opportunity.
- Approvers, fallback approvers, delegates and reassign targets given by email are found whatever the letter case of the address.
- A dashboard query whose date filter or date-macro range is the wrong way round is refused with `ANALYTICS_DATE_RANGE_UNRECOGNIZED` instead of answering an empty period.
- People who chose a language the app does not declare read the platform's own menus and system fields in that language.
