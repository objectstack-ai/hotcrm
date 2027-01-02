---
"hotcrm": minor
---

Clause-②: no (narrowing)
Metadata-protocol: none

An opportunity takes one accepted quote (#3256). Before, accepting a second quote of the same opportunity made a second order.

FROM: a person could accept any presented quote, whatever the opportunity's other quotes were, and a Closed Lost opportunity kept its stage while the quote was accepted and its order created.

TO:
- Accepting a quote is refused while another quote of the same opportunity is Accepted, and the message names that quote. The quote stays Presented and no second order is made. A customer who buys more after the win, or whose first order was cancelled, is a new opportunity, and the message says so. The other quotes are counted even when the person accepting cannot open them.
- Accepting a quote is refused while its opportunity is Closed Lost: reopen the opportunity first.
- An import runs as the person who imports, so its rows follow both rules, an administrator's import included.
- Unchanged: a deal closed won by hand, with no accepted quote yet, takes its first acceptance; a quote with no opportunity; system writes.

Upgrading: nothing to run. An opportunity that already carries two accepted quotes keeps them, and their orders, as they are.
