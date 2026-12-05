---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: pin bump 19.0.0-next.3 → 19.0.0-next.5

HotCRM moves to ObjectStack 19.0.0-next.5 (#2943). Every `@objectstack/*` package moves from 19.0.0-next.3 to 19.0.0-next.5 together, and the published ObjectStack skills are re-synced from it. The declared protocol range stays `^19.0.0-next.2`, so a host that loads HotCRM 7.1.0 still loads this release.

**Print Quote and Print Contract download the PDF.** ObjectStack 19.0.0-next.4 changed the print door (objectstack#39076): a print answers the PDF itself and stores nothing on the record.

- FROM: **Print Quote** and **Print Contract** filed the PDF under the record's **Attachments**, said "Quote PDF attached to the quote." / "Contract PDF attached to the contract.", and printing a *Draft* or *In Review* quote moved it to *Presented*.
- TO: the browser downloads the PDF, named after the record, nothing is filed, and the buttons say "Quote PDF downloaded." / "Contract PDF downloaded." (in all four languages). Printing no longer presents a quote: send the PDF, then click **Mark Presented** (a *Draft* goes through **Submit for Review** first), or upload the downloaded PDF to the quote's **Attachments** under its own name, which still moves a *Draft* or *In Review* quote to *Presented*.

Who sees the buttons is unchanged: whoever may edit the record and attach files to it, although the print door itself now needs only read access.

Nothing else changes for users: `os validate` and `os lint --strict` refuse nothing in HotCRM's metadata on 19.0.0-next.5.
