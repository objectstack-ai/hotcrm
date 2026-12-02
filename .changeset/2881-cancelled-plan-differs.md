---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Orders: a cancelled order no longer shows Payment Plan Differs (#2881).** Cancelling an order trims its payment plan to what was received (#2829), so an order that collected part of a step before it was cancelled ended with a plan below its total and kept showing **Payment Plan Differs**, though the difference was on purpose. The notice now never shows on a **Cancelled** order; on every other order it shows as before. The in-app Collection Plan page (en, zh) and the Order to Cash collection-plan product pages (en, zh-Hans, zh-Hant) say so.

Metadata-impact: maintainer — an existing formula field's expression and visibility change (ruling hotcrm#2881 comment 7332144621)
