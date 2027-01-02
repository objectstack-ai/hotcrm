---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Contracts (#3279): ending a contract needs a reason, and an activated contract ends only once its termination is approved.

- FROM: **Terminate** ended a Draft, Pending Signature or Activated contract with one click, no reason and no approval. TO: on a Draft or Pending Signature contract it asks for the reason and then ends it at once. On an **Activated** contract it makes a change order of the new kind **Termination**, with the reason, and the contract stays Activated until that is approved.
- The approval is the change order's own: a sales manager, and the Sales Director too when the contract's value is over 500,000 or a framework agreement has no ceiling. Nobody approves their own. Approved, the contract is Terminated at once, without waiting for a supplementary agreement; a signed one can be attached to the change order afterwards. Rejected or recalled, the contract stays Activated.
- The change order shows the approvers what is still open: **Unpaid on the Contract**, **Uninvoiced on the Contract** and, for a framework agreement, its **Confirmed Orders**. They inform and block nothing.
- The contract shows its **Termination Reason** and **Terminated On**, the day in the organization's time zone. Afterwards only an administrator can correct the reason, and a change order's **Reason** stays as it was submitted.
- **Who loses what:** a sales rep who is not the contract's owner, and a sales director who is not a sales manager, can no longer end an Activated contract; the contract's owner, a sales manager and an administrator ask for it, and the refusal says so. **An integration or import that sets an Activated contract to Terminated is now refused** (`403 FORBIDDEN`), for everyone but an administrator, and for automations. One that terminates a Draft or Pending Signature contract must send `termination_reason`. An administrator, with **Set Status** and its reason, still ends any contract that is not yet Expired.
- A contract that expires while its termination is being decided stays Expired: approving it then changes nothing, and the change order is Voided and says why.
- Accounts Receivable is not notified of a termination. A terminated contract gets no renewal task and no renewal opportunity, as before.
- Existing data: nothing is rewritten. Contracts already Terminated need no reason and can be edited as before. Change orders already made, open ones included, go on as changes of terms; their Kind is empty.
- Every new label and sentence is in English, Simplified Chinese, Japanese and Spanish. The user docs and the in-app Contracts page say so in every language.
