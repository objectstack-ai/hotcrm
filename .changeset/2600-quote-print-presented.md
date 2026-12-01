---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Printing a quote moves it to Presented again. Since `@objectstack/*` 19.0.0-next.3 the print service names a quote's PDF after the quote (`<quote name>.pdf`) instead of `quote_print_page-<id>.pdf`, so the `quote_print_presented` flow, which recognised a print by the old name, stopped firing: a printed Draft or In Review quote stayed where it was. The flow now recognises a print by the quote's name plus `.pdf` (the old name is still accepted, as the platform's fallback), and still moves only Draft and In Review quotes.

This is an interim match on the file name until the platform marks a print's attachment as one (objectstack-ai/objectstack#38894). A quote whose name the platform changes when it names the file (a character file names cannot carry such as `/` or `:`, a name longer than 100 characters, surrounding spaces, or a name ending in `.pdf`) is printed and filed but keeps its status; set it to Presented by hand. The user guide and the in-app quotes page say so.
