---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Platform: HotCRM moves to ObjectStack 19.1 (#3035). Every `@objectstack/*` package moves from 19.0.0 to the 19.1 prerelease `19.1.0-next.20261229.1` (the `next` dist-tag), ahead of the 19.1.0 release, by the maintainer's order. The manifests keep `engines.protocol: '^19.0.0'`: 19.1 is still protocol 19.

- **Related lists keep their columns.** FROM: each list's columns sat on the child's link (`relatedListColumns`), which spec 19.1 removed. TO: they sit on the parent's `relatedLists` entry, on the placing field group (`tableColumns`) or on the module's list placement of the parent. Every tab and body table shows the columns it showed before, in the same order.
- **Budget lines are still edited in a grid.** The New / Edit Budget form's line grid is now declared on the budget's Budget Lines group (`inlineEdit: 'grid'`), not on the line's link. The total under each line grid now adds up the lines' total: Total Price on quote and deal lines, Total (Tax Incl.) on invoice and invoice request lines, Amount on budget lines (`amountField`). FROM: 19.0 guessed the column, and on quote, deal, invoice request and budget lines it summed the unit price or unit cost. TO: 19.1 needs it named, and it names the line total.
- **A rejected expense report, travel request, timesheet, project or budget top-up shows Rejected again** (#3040, ruling A): their approval steps declare `restorePriorValues: false`, so the platform no longer puts Draft back before the flow writes Rejected, which the record's status rules refused.
- **A rejected or recalled contract, or a deal sent back from approval, keeps what it was submitted with** (#3040 ruling A, extended): the contract and deal approval steps also declare `restorePriorValues: false`, so 19.1 does not put the values from before the submitting save back. The contract goes to Draft by the flow's own write, as on 19.0.
- **Deleting a user, contact, deal or quote is not refused by an order's contract check.** The order's same-account rule reads the contract's account only when it can (19.1 judges a delete's reference clear with no related record).
- **A sales manager can undo a billing run** (ruling A on #3035). FROM: on 19.0 a sales manager's delete of a payment plan step that Prepare Billing created was refused (403), because clearing Billed On on its time entries ran as them. TO: on 19.1 the platform clears Billed On itself when the step is deleted, so a sales manager deletes the step like any other: its time and expenses return to Not Yet Billed and the next Prepare Billing run bills them again.
- **Docs.** Setup's Access & Sharing menu is Positions, Permission Sets and Sharing Details in 19.1: the guides and in-app manuals name the position's Members tab and the set's Usage tab, where a permission set given to one person has an end date and a reason. A posted comment now shows its formatting, as its preview does.
- **Reloading the demo in Chinese.** On 19.1 a reload after switching the organization to Chinese gives the Chinese deals and quotes their line items, on the English products (the Chinese products share their SKUs and are not added); only the Chinese price book is refused. The administrator's setup guide says so.
- **Demo staffing.** `scripts/demo-staff.ts` gives the dev admin its demo permission sets for a year, with a reason, as 19.1 requires of a direct grant.
