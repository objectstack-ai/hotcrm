---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Orders: a Confirmed or Completed order can no longer be deleted by hand, administrators included (#2862).** An order's lines and amount are locked once it leaves Draft, but the whole order could still be deleted by a Sales Manager or a System Administrator, and its amount then left the account's **Unpaid** and **Uninvoiced** and a framework contract's Order Amount with no change of status and no warning.

- FROM a Sales Manager or System Administrator deleting a Confirmed order, its lines and its payment plan going with it, TO the delete being refused: "Order … is Confirmed, so it cannot be deleted. Move it back to Draft or cancel it first."
- FROM the same for a Completed order TO the delete being refused: "Order … is Completed, so it cannot be deleted: a completed order stays on record."

Both messages are in English, Chinese, Spanish and Japanese, and the rule holds the same from the order's page and from the Orders list. A Draft or Cancelled order is deleted as before, with its lines and payment plan. An order deleted together with its account, and the system's own deletes, are not held by the rule. No saved order changes. Contracts are not affected.

The Orders manual and the Orders page of the documentation site, in English, Simplified and Traditional Chinese, say so.
