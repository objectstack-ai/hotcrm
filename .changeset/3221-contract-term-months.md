---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Sales (#3221): a contract's term in months counts its End Date as the term's last day.

- FROM: the months between Start Date and End Date dropped one whenever the end's day of month was smaller than the start's, so 2026-12-24 to 2027-12-23 counted 11 months, and a 13-month Contract Term on it was refused quoting "11 months". TO: the End Date counts in the term, so that range, and 2026-01-01 to 2026-12-31, count 12 months; when the start falls on a day the end's month does not have, that month's last day completes it (one month from 2026-01-31 ends on 2026-02-27).
- The same count is used where the save checks Contract Term against the dates and where an applied change order counts the term again from a new End Date. Both are still read on the UTC calendar (#1651). A term more than a month from its dates is still refused; only the count changed, so a few ranges a day short of a month boundary now count one month more than before. Who can see or change what is unchanged.
- The user docs and the in-app Contracts manual say so in every language.
