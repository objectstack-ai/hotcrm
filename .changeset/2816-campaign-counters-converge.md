---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Campaign counters stay right after a bulk enrolment (#2816).** After Enroll Members added many people at once, a campaign could show fewer in Number Sent and Number of Leads than its Campaign Members list held (13 members, Number Sent 12), and stayed wrong until the next membership change. The refreshes that one membership change each starts overlap, and one that counted before the last member landed could save its numbers last. Each refresh now counts again after it saves, and saves again until the count holds still, so the campaign's metric block ends equal to its members, deals and converted leads. The same fix covers the refreshes that run when a deal or a lead changes, or when the campaign's status moves.
