---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Generate Quote** saves the opportunity's product lines in one step, so a quote with many lines takes about as long as one with a few (#3240). For a sales representative, a 10-line opportunity asks the database 76% fewer times than before, and a 50-line one 95% fewer. The quote is the same as before: its lines, their order and numbers, the prices and the totals.

A line the quote refuses is still left out alone, and the last screen still says how many are missing. That holds for a line over the discount ceiling, a product without a price, and a product that no longer exists or that you may not see; the other lines are numbered without a gap. Only a product without a price brings no time saving: the other lines are then saved one by one, which takes about as long as before.

If saving breaks off half way, for example because the database fails, the quote stays as a draft with the lines saved up to then, and the rest are counted as missing instead of being tried again one by one. Add them on the quote.
