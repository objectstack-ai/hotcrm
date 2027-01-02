---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Demo data: the won deal **Acme Annual Renewal 2025** now carries its Large Deal Approval (**Approval Status** Approved, **Approved Amount** 220,000), so on a fresh install its Accepted quote, **Acme Annual Renewal 2025 Quote**, can be printed (#3271).

Before, that quote read Print Status "Quote Unapproved" and never showed **Print Quote**: it is over the large-deal line, its deal had never been approved, and an Accepted quote is frozen, so no later approval could reach it. The demo's two quotes on open, unapproved large deals (**Wayne Enterprise License Quote**, In Review, and **Acme Platform Upgrade Quote**, Expired) stay held on purpose, as the examples of a deal still waiting for approval.

Only new installs see this: demo data is inserted once, so an install that already has these records keeps them as they are.
