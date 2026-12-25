---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Contracts: a change to an activated contract goes through a Change Order, approved before it takes effect (#2809).

- **New object: Change Order** (合同变更单 · Orden de cambio · 契約変更書), under the contract, with its own **Change Orders** tab on the contract. The contract's owner, a sales manager or an administrator makes one on an Activated contract, with a reason and a new value, end date or payment terms. An order contract takes its order's amount with **Take Order Amount**; a typed value is refused. One open change order per contract at a time.
- **Before and after.** The change order records the contract's value, end date and payment terms before the change beside the new ones, and the **Value After Change** the approval decides on (shown in the Inbox).
- **Two-level approval**, the contract approval's: a Sales Manager, and the Sales Director too when the value after the change is over 500,000 (exactly 500,000 does not count) or a framework agreement is set to 0. No finance level. While it is decided the contract keeps its old values; the submitter can recall it.
- **Approve first, then sign.** Approved, the submitter is told to upload the supplementary agreement signed by both sides on the change order; that upload applies the change to the contract and tells Accounts Receivable. Rejected (the submitter is told why), recalled, or voided once approved (by the submitter or a sales manager): the contract is unchanged and the change order stays on record.
- **Versions.** The contract shows its **Version**: 1 as signed, plus one for each change order that took effect. Existing contracts read version 1; nothing to backfill.
- **A framework agreement's floor** still holds: a new value below invoiced plus requested, or below received, is refused when the change order is made and again when its agreement is uploaded (`400`, naming the amounts).
- **Permissions.** Sales reps and sales managers create, read and edit change orders (no delete); sales leadership, Accounts Receivable and the Finance Controller read them; administrators create, read and edit. The **Change** action on the contract is unchanged in this release's step; it is replaced by the change order in #3093.
- The contract docs and the in-app Contracts manual are updated in all languages.
