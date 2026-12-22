---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Expenses: HotCRM now comes with six sample expense standards, so **Expense Standards** is no longer empty and the Expense Filing and Expense Check skills have something to compare an expense with (#3037).

- **What comes.** A hotel limit for tier-1 cities (400 per night) and one for other cities (250 per night), meals while traveling (100 per day), second-class rail as a rule in words with no limit, client entertainment (150 for each person on the receipt), and local transport (200 per trip) as a retired standard that is not active. The Simplified Chinese sample data has the same six in Chinese, with the same amounts. The amounts are in your organization's currency.
- **They are samples, not your policy.** Each one says so in its **Name** ("Sample: …" · 「示例：…」) and in its **Details**, which is also what an assistant reads. Edit them into your own rules, clear **Active**, or delete them.
- **Upgrade note.** An organization that already has data gets the samples too, once: a self-run server on its first start after the upgrade, a managed install when it is upgraded. This includes an organization that already keeps standards of its own, and one that deleted its other sample data: five of the six are active, so retire or delete the ones you do not want. A sample you changed, renamed or deleted stays that way on later starts and upgrades; only the deliberate **Re-seed sample data** brings deleted ones back. The SaaS composition ships none of them.
