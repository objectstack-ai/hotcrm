---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

A quote, an order and a contract belong to their own owner, not to whoever can open the customer (#3069). Two companies of a group that share a customer keep their quotes, orders and contracts to themselves.

FROM: everyone who could open an account opened all its quotes, orders and contracts, and whoever could edit the account could edit them. A manager, finance and sales leadership read those of every company.

TO:
- **Sales reps** read and edit the quotes, orders and contracts they own. A colleague's document on their account is no longer theirs to open. So an account's owner can no longer delete a colleague's draft contract on it that was never submitted for approval, nor add a payment plan step to a colleague's order on it.
- **Creating.** Whoever can read an account can create a quote, an order or a contract on it. Before, it took the right to edit the account.
- **Sharing an account** opens its contacts, invoice requests, payment plan, invoices and payments, as before. It no longer opens its quotes, orders and contracts. Share the document itself: its owner or a Sales Manager can now share a single quote, order or contract, which was not possible before.
- **Sales Managers** read and change all quotes, orders and contracts of their own company, and those without an owner. To delete one without an owner, give it an owner first. **Sales Director**, **Executive**, **Finance Controller** and **Accounts Receivable** read those of their own company, finance without quotes as before. Administrators are unchanged.
- **Lines** and a contract's **change orders** still follow their document. Invoices, payments, invoice requests and payment plan steps still follow the account.
- **Change Owner** on an account offers its quotes, orders and contracts under **Also move related records**, not ticked. Ticked, the previous owner's documents move with the account, and their invoices and payments take the new owner too. Not ticked, they stay with the previous owner, and the new account owner does not see them; move them later with **Change Owner** in each list. A document waiting for approval stays with its owner even when ticked: have the approval decided or recall it first, then move it.
- **A framework agreement** can be named on an order, an invoice request or a payment step only by someone who can open it. To let a colleague order under yours, share the contract.
- **Accepting a quote** takes the right to edit its opportunity, because accepting closes it as won. A person who only reads the opportunity, or cannot open it, is refused: the quote stays Presented and no order is created. Before, the quote was accepted and its order created while the opportunity stayed open. Ask the opportunity's owner or a Sales Manager to accept the quote, or to share the opportunity for editing.
- **A quote whose opportunity you cannot open** is judged, when you change or submit it, as if the opportunity had no approved amount, as before. It happens more often now that a quote has its own owner: a large quote then needs its own approval, and **Print Quote** may be hidden until it has it.
- **Deleting a contact** is still refused while an open opportunity, an open quote or an activated contract uses it, also when you cannot see that record; the message gives the number.

With one company: managers, finance and sales leadership open everything they open today. What changes is the above for reps, and for anyone who received an account through sharing. Before you update, look for accounts whose quotes, orders or contracts belong to somebody else than the account's owner, and change the owner of the documents the account owner should keep working on.

To do after the update: nothing is rewritten. A quote, order or contract without an owner is seen by Sales Managers and administrators; give it an owner. A permission set or sharing rule you added that relied on the account opening these documents needs its own grant on **Quote**, **Order** or **Contract**.
