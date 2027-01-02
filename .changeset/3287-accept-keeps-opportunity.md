---
"hotcrm": minor
---

Clause-②: no (narrowing)
Metadata-protocol: none

The save that accepts a quote can no longer change or empty its opportunity (#3287).

FROM: one save, through the API or an import, could set a quote to Accepted and empty its Opportunity. The opportunity the quote had before was closed as won and its amount overwritten, although it no longer had the quote, and it could then take a second accepted quote and a second order.

TO: a person's save that makes a quote Accepted and names another opportunity, or empties it, is refused. The quote, the opportunity and its amount stay as they were, and no order is created. Save the opportunity first, then accept the quote.

- Unchanged: the Accept Quote button; accepting without touching the opportunity, or sending the same one again; a quote whose opportunity was emptied earlier.
- An import runs as the person who imports, so its rows follow the same rule. System writes may still do both in one save: the opportunity as saved is then the one closed as won, and a quote saved without one closes none.

Upgrading: nothing to run. An integration that signs in as a person and sends both in one request sends two.
