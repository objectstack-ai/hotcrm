---
"hotcrm": minor
---

Clause-②: no (narrowing)
Metadata-protocol: none

Accepting a quote takes the right to edit its opportunity, because accepting closes the opportunity as won (#3286).

FROM: whoever could edit the customer could accept a colleague's quote on it. When they could not edit the colleague's opportunity, the quote was accepted and its order created, while the opportunity stayed open and the forecast still counted it. Nobody was told.

TO: the acceptance is refused. The quote stays Presented, no order is created, and the message says what to do: ask the opportunity's owner or a sales manager to accept the quote, or to share the opportunity for editing. A person who cannot open the opportunity at all gets the same message whatever its state.

- A sales manager accepts as before where they can edit the opportunity. They cannot edit a colleague's **Private** one, also when it is shared with them: there its owner or an administrator accepts.
- Unchanged: who can see and edit a quote or an opportunity; the opportunity's owner accepts as before; an opportunity you can open that was already closed as won takes its first accepted quote; a quote without an opportunity; system writes. A quote imported as Accepted is judged as the person who imports it.

Upgrading: nothing to run, and nothing is rewritten. To find what the old behavior left behind, look for accepted quotes whose opportunity is still open, and close those opportunities as won.
