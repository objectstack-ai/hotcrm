---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Saving a quote with many lines answers sooner, and people who save at the same time wait for each other less (#3175). The app now looks up the products, the prices and the quote once for all lines of a save, instead of once for each line, and a quote with ten lines asks the database no more often than one with five. List prices, product titles, line numbers, totals and every refusal stay as they were. Opportunity line items follow the same rules for prices and numbers as before.
