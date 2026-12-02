---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Contracts: an Activated or Expired contract can no longer be deleted by hand, administrators included (#2875).** Until now the System Administrator could delete a contract in any status, and deleting a signed framework contract took the record of what was agreed with it and cleared **Contract** on its orders, with no change of status and no warning.

- FROM a System Administrator deleting an Activated contract TO the delete being refused: "Contract … is Activated, so it cannot be deleted. Set its Status to Terminated first."
- FROM the same for an Expired contract TO the delete being refused: "Contract … is Expired, so it cannot be deleted: an expired contract stays on record."

Both messages are in English, Chinese, Spanish and Japanese. A Draft, In Approval or Terminated contract is deleted by an administrator as before, so an activated contract set to Terminated can then be deleted. A contract deleted together with its account, and the system's own deletes, are not held by the rule. Who may delete a contract at all does not change (Sales Manager and Sales Rep still cannot), and no saved contract changes.

The Contracts manual and the Contracts page of the documentation site, in English, Simplified and Traditional Chinese, say so; the site's page also no longer says that an account with only ended contracts cannot be deleted, since such an account is deleted with its contracts.
