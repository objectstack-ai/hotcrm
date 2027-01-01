---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Saving a quote with many lines answers sooner, and people who save at the same time wait for each other less (#3175). The app now looks up the products, the prices and the quote once for all lines of a save, instead of once for each line, and a quote with ten lines asks the database no more often than one with five. List prices, product titles, totals and every refusal stay as they were; only a save with two different faults on different rows may now answer the price refusal before the lock refusal, where it answered the lock refusal first. Line numbers stay as they were too, except where one import adds lines to several quotes or deals, or brings some numbers of its own: each quote or deal now counts on without a gap or a repeated number. Opportunity line items follow the same rules for prices and numbers as before.
