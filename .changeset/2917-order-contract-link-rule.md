---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Orders: an order can be linked by hand only to an Activated framework contract of its own account (#2917).** An order's **Contract** picker listed every contract of the account, whatever its status or form, so an order could be placed under an Expired, Terminated or Draft contract, an *Other* contract, or another order's order contract. The picker now lists only the account's Activated framework contracts, and a save that names any other contract, through the API or an import by a person included, is refused with a message saying so (en, zh-CN, ja-JP, es-ES). An order contract is still linked only by **Draft Contract**, which keeps working. The check runs only when someone changes **Contract**: clearing it is always allowed, and an order whose contract later expires or is terminated keeps it and still saves; the system's own writes (seed data, system imports, flows) are not checked. An order whose **Order Date** falls outside the contract's **Start Date** to **End Date** now saves with a warning. Links made before this release are left as they are. The Orders manual and product pages (en, zh-Hans, zh-Hant) say so.

Metadata-impact: maintainer — a save-time rule added (a person's change of an order's Contract is refused unless the contract is an Activated framework contract), plus a warning
