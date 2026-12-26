---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Saving a quote with many lines answers sooner, and holds up other people who save at the same time less (#3172). For each line added to a Draft quote, the app read all of the quote's lines again and updated the quote twice. It now updates it once a line, and reads the lines again only where the quote's subtotal was not their sum before. Quotes in any other status work as before. Subtotal, Discount Amount and Total Price come out the same, and a line that arrives just after its quote was accepted is still refused.
