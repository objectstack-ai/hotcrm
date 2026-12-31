---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Contracts: an Activated or Expired contract no longer offers Delete (#3226).

- **FROM → TO.** FROM: the ⋯ menu of an Activated contract offered **Delete**; it asked to confirm deleting the contract and its payment plan, and only then refused. TO: an Activated or Expired contract offers no **Delete**, on the record or in a list row. It can be terminated, as before.
- **The refusal names the contract.** A delete that still reaches the server (an import, an integration, the REST API) is refused as before, and the message now quotes the contract's name, in English, Chinese, Spanish and Japanese: *Contract "…" is Activated, so it cannot be deleted. Terminate it first.*
- **Unchanged.** Who may delete a contract is the same: a Draft, In Approval, Pending Signature or Terminated contract still offers Delete, and the server still refuses a sales rep or sales manager anything but a Draft never submitted for approval.
