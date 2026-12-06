---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Large Deal Approval: an approved deal raised above the amount it was approved for goes back for approval (#2944).

FROM: once a deal was approved, its amount could be raised to anything with no new approval. A deal approved at 260,000 by the Sales Manager alone, then taken to 1,250,000 by adding product lines, stayed Approved: no request opened, no Sales Director ever signed, and the deal could be closed won and its quote accepted.

TO: on approval the deal records a new read-only field, **Approved Amount**. When the amount rises above it, the save sends the deal for approval again on the new amount: Approval Status goes back to Pending, the deal is locked, and the tiers apply to the new amount, so above 500,000 the Sales Director signs too. Until it is approved again the deal cannot be closed won and its quotes cannot be accepted. A decrease needs no approval, and the Approved Amount stays as the ceiling, so raising the amount back up to it needs none either. Quotes already sent are not voided.

**Upgrading.** A deal approved before this release has no Approved Amount. It takes its amount as it stands the next time it is saved, which is also the save that would raise it, so the rule holds from the upgrade on; until then a bulk (multi-record) update that raises its amount is refused. The rule applies at or above the 100,000 large-deal line only: a deal under it is never sent for approval. On a self-hosted install, `pnpm exec tsx scripts/backfill-approved-amount.ts --url … --email … --password … --apply` fills it for every approved deal at once (report only without `--apply`).
