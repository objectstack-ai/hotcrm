---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The user docs and the in-app manual now say how an import and a sales manager are treated when a quote is accepted (#3256, #3286). Only the text changed.

- An import follows the one-accepted-quote rule, an administrator's import included. The docs said an import was not affected.
- A sales manager can accept a colleague's quote only where they can edit its opportunity, which they cannot when it is marked **Private**.
- A quote on a **Closed Lost** opportunity cannot be accepted, also in the description of what acceptance does.
- On an accepted quote, restoring a deleted contact or opportunity from the recycle bin fills its field again.
- Importing data: in a group of companies, the **Sales Manager** set shows the importer their own company's records, not everyone's.
