---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Quotes and opportunities: the line-item tables are placed by the parent's layout, so the package publishes to a marketplace running a newer ObjectStack (#3020).

- **Publishing.** FROM: the quote line's and the opportunity product line's link to their parent wrote `relatedList: 'primary'`, a value ObjectStack retired after 19.0.0; a marketplace on a newer framework refused the HotCRM artifact (422 `INVALID_ARTIFACT_PACKAGE_ENTRY`), and the next ObjectStack release refuses the build. TO: neither link writes it, and the built artifact carries no `relatedList: 'primary'` or `true`.
- **Nothing changes on screen on 19.0.0.** The quote and the opportunity still show their line items as a full-width table right under their basic information: each parent's *Quote Line Items* / *Opportunity Line Items* field group names its lines, and that group is what places the table.
