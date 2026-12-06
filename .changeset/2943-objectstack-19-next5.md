---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: pin bump 19.0.0-next.3 → 19.0.0-next.5

HotCRM moves to ObjectStack 19.0.0-next.5 (#2943). Every `@objectstack/*` package moves from 19.0.0-next.3 to 19.0.0-next.5 together, and the published ObjectStack skills are re-synced from it.

**Upgrade the host first: this release needs ObjectStack 19.0.0-next.5 or later.** Every package manifest now declares the protocol range FROM `^19.0.0-next.2` TO `^19.0.0-next.5`. A host on an earlier ObjectStack refuses the release and loads none of its apps, so move the host to 19.0.0-next.5 or later before you install it.

**Print Quote and Print Contract download the PDF.** ObjectStack 19.0.0-next.4 changed the print door (objectstack#39076): a print answers the PDF itself and stores nothing on the record.

- FROM: **Print Quote** and **Print Contract** filed the PDF under the record's **Attachments** and said "Quote PDF attached to the quote." / "Contract PDF attached to the contract.".
- TO: the browser downloads the PDF, named after the record, nothing is filed, and the buttons say "Quote PDF downloaded." / "Contract PDF downloaded." (in all four languages).

**Printing no longer marks a quote Presented: click Mark Presented.**

- FROM: printing a *Draft* or *In Review* quote moved it to *Presented* (the *Quote Printed → Presented* automation), and an uploaded PDF named like the print did the same.
- TO: printing changes nothing on the quote. Once the quote has been sent, click **Mark Presented** on the *In Review* quote; a *Draft* goes through **Submit for Review** first. The *Quote Printed → Presented* automation is removed, and a *Draft* moved straight to *Presented* by an edit now shows the quote's usual-path warning.

**Anyone who can read a quote or a contract can print it.**

- FROM: the print buttons were offered only to people who could edit the record and attach files to it, for example not to Sales Leadership's read-only holders.
- TO: they are offered to anyone who can open the record, a read-only user included; someone who cannot read the record still cannot print it.

**Self-hosting: `OS_PRINT_CONSOLE_URL` names the console with its `/_console` base**, for example `http://localhost:4001/_console`. Without the base every print times out with a 504. The docs now say so.

**Setup paths in the docs follow the regrouped Setup.** ObjectStack 19.0.0-next.4 regrouped Setup's navigation into ten groups under System Overview (objectstack#39050). The product docs and the in-app administrator manual now name the new places, in all three doc languages. FROM → TO, for example: Setup → People & Organization → Position Holders → **Setup → Access & Sharing → Position Holders**; Setup → Access Control → Queue Members → **Setup → Routing & Approvals → Queue Members**; Setup → Apps → Packages → **Setup → Apps & AI → Installed Apps**; Setup → Authentication → **Setup → Login & Security → Sign-in Methods**; Setup → Diagnostics → Audit Log → **Setup → Audit & Data → Audit Log**; Setup → Configuration → AI & Embedder → **Setup → Apps & AI → AI Model Service**; Setup → Localization → **Setup → Company Settings → Language & Region**; Setup → Mail Delivery → **Setup → Notifications → Email Channel**.

Nothing else changes for users: `os validate` and `os lint --strict` refuse nothing in HotCRM's metadata on 19.0.0-next.5.
