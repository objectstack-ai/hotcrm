---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Product lines keep their order from the opportunity to the quote and from the quote to the order (#3129). Before, **Generate Quote** and accepting a quote numbered the copied lines in a random order, so line 1 of the opportunity could be line 3 of the order, and the printed quote listed the lines in that order too.

- Copied lines are numbered from 1. Where the source has a gap in its numbers, or a line could not be copied, the lines after it move up. Two source lines with the same number are copied in the order their own list shows them, and the same goes for a line without a number.
- The two billing hand-off messages, for a deal won and for a contract activated, list `line_items` by `line_number`. What each item carries is unchanged. A hand-off customized in App Studio, which is how its address is entered, keeps sending the lines in the old order until you restore the package original and enter the address and the secret again.
- Nothing to run when you upgrade. Quotes and orders made before this version keep the line numbers they have; they are not renumbered. An order made now from an older quote follows the order of that quote's lines as they are.
