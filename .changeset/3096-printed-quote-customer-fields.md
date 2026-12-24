---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The printed quote carries only what the customer should read, and its line table headings follow the page's language (#3096).

- **Internal pricing fields are no longer printed.** FROM: the Pricing block of **Print Quote** showed Discount Approval, Approved Discount %, Highest Line Discount %, Price Book and Line Items Total beside the customer's figures. TO: it shows Subtotal, Discount %, Discount Amount, Tax, Shipping & Handling and Total Price. The other fields stay on the quote's own page.
- **Line table headings are translated.** FROM: the headings read Product, Quantity, Sales Price, Discount % and Total in every language. TO: they are the line item fields' own labels in the language the page is shown in; the English headings are unchanged.
- **Which language the PDF is in.** **Print Quote** prints in the language you picked in the account menu's *Language*. On ObjectStack 19.0.0 a user who never picked one gets an English PDF, even in a browser set to Chinese: pick the language once and print again.
