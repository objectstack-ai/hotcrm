---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The product lines of a deal, a quote and an order are listed in line-number order (#3130). FROM: the rows came back in a random order, so *Order Lines* could read 2, 3, 1. TO: they read 1, 2, 3, in the table on the page, in the same table opened large, and on a phone. The columns are the same.

- A line saved before 4.0.0 that never got a line number has none to sort by. On the default SQLite database such lines stand first, in no set order among themselves. `scripts/backfill-line-number.ts` numbers them.
- Opened by address, the list of all opportunity, quote or order lines is now a view of its own, *All Opportunity Line Items*, *All Quote Line Items* or *All Order Lines*, in place of the automatic *All Records*. It shows the same columns, sorted by line number, and cells can be edited in the list by whoever may already edit the line. A column hidden on *All Records* there is shown again; a view a person saved is untouched. None of the three is in the navigation.
- **View All** on a line table still opens an unsorted page: the platform gives that page no default order.
