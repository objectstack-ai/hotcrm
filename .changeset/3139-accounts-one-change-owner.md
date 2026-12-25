---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Accounts: the bar for ticked rows has one way to change the owner (#3139).

- FROM: with several accounts ticked on **All Accounts**, everybody was offered **Transfer Owner**. For anybody without the right to transfer, a sales rep included, it was refused on every account that has an owner, with a message written for developers. A sales manager or an administrator saw it next to the platform's **Change Owner**. TO: Transfer Owner is gone. **Change Owner** stays in the same bar, and only people who may transfer accounts see it: sales managers and administrators.
- No permission changes. Change Owner moves the same accounts under the same right, and the records under an account keep their owners, as before. It can also hand accounts to a queue and notify the new owner. It has no Undo button: change the owner again to go back.
- One thing Transfer Owner could do for a sales rep goes with it: ticking several accounts of their own territory that have **no owner and are in no queue**, and taking them. A sales manager now assigns such accounts with Change Owner. An administrator can also set up a queue for them.
