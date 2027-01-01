---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Approval notices are shown in your own language (#3225). FROM: when Confirm Order sent an order under a framework agreement for approval, the notice "Order … needs approval, so it was submitted for approval instead of being confirmed …" was in the organization's language, so a Chinese, Japanese or Spanish user of an English-language organization read it in English; the quote's "submitted for approval" and "needs no approval" notices did the same. TO: these three notices follow the language of the person who saved (ObjectStack 19.1 `locale: 'caller'`), falling back to the organization's. Text the app stores on records, such as task titles, still follows the organization's language.
