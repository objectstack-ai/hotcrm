---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Seven lists open in an order you can read, instead of the order of an internal id (#3103).

- FROM: these lists sorted by their project, budget or account through its internal id, so the rows looked shuffled and the sort button read "Sorted by Project (by ID)".
- TO, grouped under a heading per parent, in the order of its name, with the groups open:
  - **All Budget Versions**: by project, latest version first.
  - **All Budget Lines**: by budget version, then by month and description.
  - **All Project Tasks**: by project, in planned start order.
  - **All Project Members**: by project, then by the person's name.
- TO, one flat list, because each parent has one row in it:
  - **Baselines** and **Open Versions**: by the budget's name, which starts with the project's name unless someone typed another.
  - **Primary Contacts**: by full name.
- A project's record page lists its budget versions latest first, as before. Columns, filters and who sees what are unchanged.
