---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Group of companies: a sales manager, finance, and every other role that reads its colleagues' records now does so for the company the position is held in, and no longer for the whole organization (#3069). With one company, or none, everybody reaches what they reached before, except for the three points at the end.

FROM: Sales Manager, Sales Leadership, Finance Controller, Accounts Receivable, Marketing User, Service Agent and Service Director held **View All** or **Modify All**, which know no company.

TO: the record scope **Own company** on leads, accounts, opportunities, tasks, events, cases, forecasts, campaigns, expenses, expense reports and travel requests. Contacts, change orders and the other records that follow one of these come with it. What Modify All gave a manager besides (delete, Change Owner, sharing, the recycle bin) is granted by name.

- **Head office.** Hold the position at the group's top unit, and it covers every company. Held in a head-office department that is in no company, it covers none. No extra permission set.
- **Unchanged:** View All on the shared catalogues (products, price books, expense standards, knowledge articles), and on quotes, orders, contracts, invoices, payments, invoice requests and payment plans, which still follow the customer. System Administrator is unchanged.
- **Records without an owner.** One that had an owner keeps its company, and the sales managers of that company and of the top unit work it. A new lead that arrives without an owner (the web form, an integration) has no company, also after a rep takes it: the reps work it in the queue, and of the sales managers only those at the top unit reach it.
- **Still across companies:** the sharing rules that name a position (active customers, forecasts, large deals, critical cases, territories), campaigns, the recycle bin, and a record that waits for the approval of somebody in the head office. The companies are not walled off from each other.

What changes with one company:

- **A record without an owner.** A sales manager could change and delete one through Modify All; the scope changes only records that have an owner. Five sharing rules, **Leads / Accounts / Opportunities / Tasks / Events Without an Owner — Sales Manager Edit**, let a sales manager go on editing one, take it or give it to a rep. What changes: it is deleted only once it has an owner.
- **The owner of an invoice line or of billing info** can no longer be changed by Accounts Receivable through the API. No screen offered it.
- **The account of a contract, sent as an object** (`{ id, name }` in place of the id) is refused to a sales manager, as it already was to a sales rep. An integration that signs in as a sales manager sends the id.

Upgrading: nothing to run with one company. An organization that already has several companies runs `os migrate owning-companies` first, if it has not, and gives each position it assigned a unit: a record without a company is reached only from the top unit and by its owner. A permission set of your own keeps what it grants. A clone of one of these sets still holds View All or Modify All: change it by hand if it should follow the company.
