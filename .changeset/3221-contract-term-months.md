---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Sales (#3221): a contract's term in months counts its End Date as the term's last day.

- FROM: the months between Start Date and End Date dropped one whenever the end's day of month was smaller than the start's, so 2026-12-24 to 2027-12-23 counted 11 months, and a 13-month Contract Term on it was refused quoting "11 months". TO: the End Date counts in the term, so that range, and 2026-01-01 to 2026-12-31, count 12 months; when the start falls on a day the end's month does not have, that month's last day completes it (one month from 2026-01-31 ends on 2026-02-27).
- The same count is used where the save checks Contract Term against the dates and where an applied change order counts the term again from a new End Date. Both are still read on the UTC calendar (#1651). A term more than a month from its dates is still refused; only the count changed, so a few ranges a day short of a month boundary now count one month more than before. Who can see or change what is unchanged.
- Only a save that changes Contract Term, Start Date or End Date is judged against the count; a save that changes none of them (Back to Draft, Terminate, the signed copy, Set Status, an edit of another field, including the edit form's save, which sends every field again with its stored value) is not, so it never re-judges the stored term and dates. A contract already stored with a term two months short of its range's new count (10 months on 2026-12-24 to 2027-12-23) keeps saving and moving through its statuses, and its term is corrected on the next edit that changes the term or the dates, which is refused, naming the term and the counted months, until the term is within a month of the count (11 to 13 on that range). Before this change every save of a contract re-judged its stored term and dates, so without it such a contract at Pending Signature, where the term is locked, could not be saved by anyone. Inserts are judged on everything they carry, as before. Locking an activated contract's term is proposed separately (hotcrm#3230, still open); whichever of the two changes lands second reconciles how an activated contract's stored term is corrected.
- The user docs and the in-app Contracts manual say so in every language.
