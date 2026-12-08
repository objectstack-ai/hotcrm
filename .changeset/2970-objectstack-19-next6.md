---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

HotCRM moves to ObjectStack 19.0.0-next.6 (#2970). Every `@objectstack/*` package moves from 19.0.0-next.5 to 19.0.0-next.6 together, and the published ObjectStack skills are re-synced from it.

**Upgrade the host first: this release needs ObjectStack 19.0.0-next.6 or later.** Every package manifest now declares the protocol range FROM `^19.0.0-next.5` TO `^19.0.0-next.6`. A host on an earlier ObjectStack refuses the release and loads none of its apps, so move the host to 19.0.0-next.6 or later before you install it.

**Line item tables no longer total Sales Price.** ObjectStack 19.0.0-next.6 totals a currency column of a record page's line item table only when the parent record rolls that column up as a sum (objectstack#39858).

- FROM: on a quote's **Quote Line Items** and an opportunity's **Line Items**, the Total row showed a sum of the lines' **Sales Price**, a figure that means nothing, beside the sum of **Total**.
- TO: the Total row shows only the **Total** column's sum. The quote and the opportunity roll that column up as a sum, so its figure is unchanged.

Nothing else changes for users. None of next.6's fifteen breaking changes refuses HotCRM's metadata: `os validate` and `os lint --strict` pass, and the full test suite passes on 19.0.0-next.6 without a change to any object, flow, page or permission set.
