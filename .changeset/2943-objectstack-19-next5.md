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

**Setup paths in the docs follow the regrouped Setup.** ObjectStack 19.0.0-next.4 regrouped Setup's navigation into ten groups under System Overview (objectstack#39050). The product docs and the in-app administrator manual now name the new places, in all three doc languages. FROM → TO, for example: Setup → People & Organization → Position Holders → **Setup → Access & Sharing → Position Holders**; Setup → Access Control → Queue Members → **Setup → Routing & Approvals → Queue Members**; Setup → Apps → Packages → **Setup → Apps & AI → Installed Apps**; Setup → Authentication → **Setup → Login & Security → Sign-in Methods**; Setup → Diagnostics → Audit Log → **Setup → Audit & Data → Audit Log**; Setup → Configuration → AI & Embedder → **Setup → Apps & AI → AI Model Service**; Setup → Localization → **Setup → Company Settings → Language & Region**; Setup → Mail Delivery → **Setup → Notifications → Email Channel**.

Nothing else changes for users: `os validate` and `os lint --strict` refuse nothing in HotCRM's metadata on 19.0.0-next.5.
