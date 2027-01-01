---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Group of companies: a sales manager, finance, and every other role that reads its colleagues' records now does so for the company the position is held in, and no longer for the whole organization (#3069). With one company, or none, everybody reaches what they reached before, except for records without an owner (below).

FROM: Sales Manager, Sales Leadership, Finance Controller, Accounts Receivable, Marketing User, Service Agent and Service Director held **View All** or **Modify All**, which know no company.

TO: the record scope **Own company** on leads, accounts, opportunities, tasks, events, cases, forecasts, campaigns, expenses, expense reports and travel requests. Contacts, change orders and the other records that follow one of these come with it. What Modify All gave a manager besides (delete, Change Owner, sharing, the recycle bin) is granted by name.

- **Head office.** Hold the position at the group's top unit, and it covers every company. Held in a head-office department that is in no company, it covers none. No extra permission set.
- **Unchanged:** View All on the shared catalogues (products, price books, expense standards, knowledge articles), and on quotes, orders, contracts, invoices, payments, invoice requests and payment plans, which still follow the customer. System Administrator is unchanged.
- **Still across companies:** the sharing rules that name a position (active customers, forecasts, large deals, critical cases, territories), campaigns, the recycle bin, and a record that waits for the approval of somebody in the head office. The companies are not walled off from each other.

What changes with one company:

- **A record without an owner.** A sales manager could change and delete one through Modify All; the scope changes only records that have an owner. A lead in the queue stays workable: the new sharing rule **Leads Without an Owner — Sales Manager Edit** lets every sales manager edit it, take it or give it to a rep, and delete it once it has an owner. An account, opportunity, task or event without an owner is read, and an administrator gives it one; until then the manager adds no contact and no quote to such an account. Such a record comes from an integration without a user, or from a manager or an administrator who empties the Owner through the API; an import never makes one.
- **The owner of an invoice line or of billing info** can no longer be changed by Accounts Receivable through the API. No screen offered it.
- **The account of a contract, sent as an object** (`{ id, name }` in place of the id) is refused to a sales manager, as it already was to a sales rep. An integration that signs in as a sales manager sends the id.

Upgrading: nothing to run with one company. An organization that already has several companies runs `os migrate owning-companies` first, if it has not, and gives each position it assigned a unit: a record without a company is reached only from the top unit and by its owner. A permission set of your own keeps what it grants. A clone of one of these sets still holds View All or Modify All: change it by hand if it should follow the company.
