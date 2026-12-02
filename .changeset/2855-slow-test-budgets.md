---
---

Clause-②: no
Metadata-protocol: none

Ships nothing to users: two tests that ran within a second of vitest's 5 s default, and timed out in the merge queue on loaded runners, get their own measured 15 s budgets (#2855). Their assertions are unchanged.
