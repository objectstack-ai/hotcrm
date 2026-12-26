---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

A line that can no longer change stops offering **Edit** and **Delete** (#3162). FROM: the lines of a *Closed Won* or *Closed Lost* deal, of an *Accepted*, *Rejected* or *Expired* quote, and of an order past *Draft* still had both in their row menu, and the save or the delete was refused. TO: the two are not in the menu there, and **Edit** is not on the line's own page; **Delete** for several chosen lines skips them and says so. Lines that can still change keep both. What can be saved or deleted has not changed.

Each line object has one new field that the menu reads: *Opportunity Stage*, *Quote Status* or *Order Status*, the value on the deal, quote or order itself. It is hidden and stored nowhere: no page, form, list, filter or import offers it. An API read of a line returns it (`opportunity_stage`, `quote_status`, `order_status`); it cannot be written, filtered by or sorted by.

On such a line the other ways to change it are still shown, and still refused: typing in a cell, **Edit** for several chosen lines, the line table in the deal's or quote's **Edit** form, and **Add** in the table opened large.
