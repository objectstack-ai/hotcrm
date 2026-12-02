---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Orders: Draft Contract asks first, and its result says the contract was created (#2914).** **Draft Contract** on an order used to create the contract on one click, and the window that followed, *Contract drafted* with a **Done** button, read as if closing it would cancel. The action now asks first — *Draft a contract from order SO-0005? Its amount is taken from the order total.* — and Cancel drafts nothing. After confirming, the window is titled **Contract Created**, says the contract is saved and that closing the window does not undo it, and opens the new contract from its **Open Contract** link. The window's own button is still the platform's **Done**: a flow screen cannot rename it yet. In English, Simplified Chinese, Japanese and Spanish; the in-app Orders page says so.

Metadata-impact: reviewer
