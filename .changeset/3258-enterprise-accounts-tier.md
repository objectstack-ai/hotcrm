---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Accounts: the **Enterprise Accounts** list now shows the accounts whose **Customer Tier** is **Enterprise** (#3258), with Customer Tier as its second column and the biggest annual revenue first, as before.

FROM: accounts with Annual Revenue of $10M or more, whatever their tier. An account tiered Enterprise at $5M was missing; an SMB account at $20M was listed.

TO: Customer Tier = Enterprise, whatever the revenue. An Enterprise account at $5M is in; an SMB account at $20M is out. **Strategic** is a tier of its own and is not in this list.

Upgrading: a new account starts as **SMB**, so after the upgrade this list may be empty or shorter than before. Set the Customer Tier to Enterprise on your enterprise customers (the list's **Update Tier** bulk action does several at once) and they appear here.
