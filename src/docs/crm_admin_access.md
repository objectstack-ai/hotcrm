---
title: Access — Positions, Sharing & Permission Sets
description: Who can see whose records — positions, the sharing rules that widen ownership, and the permission sets behind them.
order: 1
# sources: the sharing/position metadata this doc documents. Build ignores
# unknown frontmatter keys.
sources:
  - sharing_rule:account_team_sharing
  - sharing_rule:opportunity_sales_sharing
  - sharing_rule:opportunity_executive_sharing
  - sharing_rule:case_escalation_sharing
  - sharing_rule:case_director_sharing
  - sharing_rule:case_escalated_from_sharing
  - sharing_rule:lead_unowned_manager_sharing
  - sharing_rule:campaign_leadership_manager
  - sharing_rule:campaign_leadership_director
  - position:crm_positions
---

# Access — Positions, Sharing & Permission Sets

For administrators and implementers. This covers the part of HotCRM that isn't
visible by clicking around: **who can see whose data**, and why.

## Positions

Positions are the groups that distribute record access. **Setup → Access & Sharing → Positions** lists them, with who holds each on a position's **Members** tab: a director, a manager and a front-line rung for each of sales,
service and marketing, an **Executive** position, and two territory
groupings (**NA Sales Team** and **EU Sales Team**).

They are **flat** — nothing rolls up. A Sales Director does not inherit a Sales
Manager's access; each rung that needs a record is named by its own sharing
rule, which is why the leadership rules below come in pairs.

These same names back the approval and escalation automation: large deals route
to **Sales Manager** / **Sales Director**; an escalated case is handed to the
**Service Manager** holding the fewest open cases. Note what the flatness means
there: the hand-off targets the *position*, not "the owner's manager" — there is
no reporting line to walk — and with nobody holding it the case keeps its
owner.

## Record visibility (sharing rules)

Ownership-based access is widened by these rules:

| Rule | Object | Access | Purpose |
|---|---|---|---|
| Account Team | Account | **Edit** | Sales Managers edit active customer accounts. Criteria-based despite the name — there is no account-team roster object. |
| Territory — North America / Europe | Account | **Edit** | Regional teams edit accounts in their territory. |
| Sales Sharing | Opportunity | **Read** | Sales Director sees large open deals. |
| Large Open Deals — Executive | Opportunity | **Read** | The same deals at the Executive rung. |
| Case Escalation | Case | **Edit** | Escalated cases become editable by the escalation handler. |
| Escalated Cases — Service Director | Case | **Read** | Service Director sees what the manager is paged about. |
| Escalated Cases — Previous Owner | Case | **Read** | The agent an escalation took the case from keeps sight of it until it is closed. |
| Live Campaigns — Marketing Manager / Director | Campaign | **Edit** | Marketing leadership works any live campaign. |
| Leads / Accounts / Opportunities / Quotes / Orders / Contracts / Tasks / Events Without an Owner — Sales Manager Edit | Lead, Account, Opportunity, Quote, Order, Contract, Task, Event | **Edit** | Sales Managers edit a record nobody owns, take it or give it to a rep. It ends when the record has an owner; before that they cannot delete it. With several companies: the managers of the record's company and those at the top unit. |
| Forecasts — Sales Manager Edit | Forecast | **Edit** | Sales Managers adjust any rep's forecast. An edit share never grants delete, so forecasts stay undeletable for them. |

## Queues — records nobody owns yet

A new case or lead that arrives with no owner goes to a queue.
HotCRM ships two: **Support Intake** (`case_intake`, members: everyone
holding *Service Agent*) and **Lead Intake** (`lead_intake`, members: everyone
holding *Sales Rep*). An assignment rule hands each new ownerless record to the
member with the least open work. When the queue has no members, the record
waits there with no owner. A member of the queue can open it and click
**Claim** to become its owner, and nothing else on the record changes. The
organization's owner and admins are not members of the queue: they see a
waiting record only with a HotCRM permission set that shows it, such as
**System Administrator**.

To add one person to a queue without giving them the position, go to
**Setup → Routing & Approvals → Queue Members** and add a row with the queue's name
(`case_intake` or `lead_intake`) and the person as member. Only the platform
administrator has that entry in **Setup**: the organization's owner and admins
ask them, or give the person the position. The row alone is not enough for a
case: someone who holds just **CRM User** is refused a waiting case, so assign
them **Service Agent** as well. The two queues ship
with the app, so **Setup → Routing & Approvals → Queues** does not list them.

Detail objects — opportunity line items, quote line items, campaign members and
contacts — carry **no** sharing rules by design: their record access derives
from their parent (`controlled_by_parent`, ADR-0055), so a share on the parent
is what widens them. Writing one requires edit access to that parent.

**A rule widens one object, not the records under it.** The account rules above
hand over the account and — through `controlled_by_parent` — its contacts and
its billing info. Quotes, orders, contracts, payment plans, invoice requests,
invoices, payments and tasks on that account are
`private`, each its own owner's, and opportunities only widen for the ≥ $100k
leadership rules, so those related lists stay own-only for a territory
recipient, and for the account's owner too: a colleague's quote on their
account is the colleague's. Whoever can open an account can create a quote, an
order or a contract on it.

**An account that changes hands.** **Change Owner** on an account moves the
account alone. To move the previous owner's quotes, orders and contracts with
it, tick them in the same window under **Also move related records**; they are
not ticked when it opens. Forgotten: open **Quotes**, **Orders** and
**Contracts**, filter by the account, select the previous owner's rows and use
**Change Owner** there. The documents stay with the previous owner until then,
and the Sales Managers see them. A document waiting for approval stays with its
owner even when it is ticked: have the approval decided or recall it first, then
move the document.

## Several companies in one organization

With one company in the organization this section changes nothing: the sets
below reach every record they name, whoever owns it.

A group can keep several companies in one organization, each a business unit of
kind **Company**. **Sales Manager**, **Sales Leadership**, **Finance
Controller**, **Accounts Receivable**, **Marketing User**, **Service Agent** and
**Service Director** then read, and the Sales Manager also edits, reassigns and
deletes, the records of one company: their record scope is **Own company**. Which company is decided by the unit
chosen when the person is added on the position's **Members** tab:

| Held in | Reaches |
|---|---|
| a company, or a department inside it | that company's records |
| the group's top unit | every company, and records that have none |
| a head-office department in no company | no company's records |
| no unit | the companies of the units the person is a member of |

**Staff the head office at the top unit.** The group's finance director, an
accountant who keeps the books of every company, the group's sales director:
add each to the same position as in the companies, with the top unit. They need
no permission set of their own.

The scope does not wall the companies off. Most sharing rules above name a
position and no company, so an active customer still reaches every Sales
Manager, and a forecast too. Campaigns are open to everyone. A new lead
that arrives without an owner has no company, also after a rep takes it: the reps
work it in the queue, and of the managers only those at the top unit reach it. Until it is
converted, the managers, directors, marketing and service agents of the rep's
company do not. A Sales Manager at the top unit or a system administrator gives
it a company with **Move to Another Company**, or run
`os migrate owning-companies --apply` again. The **recycle bin** shows whoever
may restore an object's records the
deleted records of every company. An approval by a position asks the holders in
the record's company, and when there are none, the company above, and last the
top unit and the head-office departments; whoever is asked reads the record
until the request ends.

A person sells only to a customer they can open: when one company sells to a
customer of another, share the account with the people who need it. Read is
enough to quote and to order. Each company's quotes, orders and contracts on
it, with their payment plans, invoice requests, invoices and payments, stay its
own. Before you
add the second company, choose the unit on every position you assigned and have
the company written on existing records; until then a record without one is
reached only from the top unit and by its owner.

## Permission sets

Permission sets ship for the standard personas: **System Administrator**,
**Sales Manager**, **Sales Representative**, **Service Agent**, **Service
Manager**, **Marketing User**, and **Guest (Public Forms)** for unauthenticated
web-to-lead capture.

Permission sets are **explicit-allow only**: an object no set names is denied to
every user, administrators included — the object-level CRUD gate refuses the
call before OWD, sharing rules or *View All Data* are consulted. Adding an
object to the app therefore always means adding a grant for it;
`test/authorization-coverage.test.ts` fails the build when one is missing.

Export is **granted, not implied**. The platform's own administrator access
carries no export, so an administrator, the account that set the deployment up
included, exports a list only once a set granting export is assigned to them:
**System Administrator** grants it on Leads, Accounts, Contacts, Opportunities
and Cases. On a local demo box, `pnpm demo:staff` assigns that set to the dev
admin.

This **Admin Manual** needs no HotCRM set. It opens for everyone who may open
**Setup**: the organization's owner and admins, and the platform administrator.
Nobody else sees it under **Help**, and **System Administrator** on its own does
not open it: that set grants HotCRM's records, not Setup.

**Changing a record's owner is a right of its own**, separate from edit:
**Change Owner** hands the record, and the access that comes with owning it,
to someone else. It reaches only records the person may already edit, and only
on objects that offer it. Who holds it:

- **System Administrator** — every object that offers Change Owner.
- **Sales Manager** — the sales book: leads, accounts, contacts, opportunities,
  quotes, contracts, orders, tasks and meetings.
- **Service Director** — cases. The open critical cases shared to the director
  are read only, so this reaches the director's own cases.
- **Marketing User** — the campaigns they may edit.
- **Service Agent** — tasks only, so an escalation can hand work to the
  account owner. A **Sales Representative** holds it nowhere.

Change Owner is offered on a meeting only while it is Planned. It is not
offered on a converted lead, on records
whose owner is the person they are about (forecasts, expenses, expense
reports, travel requests), on reference data (products, expense standards), or on lines and other parts of a parent record, which
follow their parent. Payment plans, invoice requests, invoices and payments
belong to the owner of their order, else of their contract, else of the
account, and nobody can change that on the record itself.
Elsewhere, hiding the button does not take the right away: a role that holds it
can still change **Owner** on the edit form, as a Sales Manager can on a
forecast.

Two record-level rules sit on top of the object grants:

- `crm_opportunity.is_private` — a deal flagged Private is visible only to its
  owner, including to the sets that read other people's opportunities (Sales
  Manager, Sales Leadership, Marketing User, Finance Controller). The one
  exception is the approver a pending request on the deal waits on: they read
  it until the request ends (ObjectStack 19.1), with no added write.
- Field-level security masks `crm_account.health_score` (read-only below Sales
  Manager), `crm_case.internal_notes` (service-only; hidden from Sales Rep),
  `crm_account.annual_revenue` and the computed case SLA fields.

## Turning a module off

HotCRM ships as the core app plus five modules — **HotCRM Service**,
**HotCRM Revenue**, **HotCRM Marketing**, **HotCRM Order to Cash** and
**HotCRM Expenses** — and a module you do not
use can be turned off on the **Installed Apps** page, **Setup → Apps & AI → Installed Apps**.
Only the platform administrator can do that: the organization's owner and
admins do not have the page and are refused, so they ask the platform
administrator.
HotCRM is one row there, marked with its five modules: expand the row, open the
module and choose **Disable**. **Enable** turns it back on.

While a module is off, nobody sees it, administrators included:

- Its entries leave the sidebar — the Service group and *My Cases* for
  Service, *Quotes*, *Products* and *Price Books* for Revenue, *Campaigns* for
  Marketing — and its records cannot be opened.
- The core app stops offering the buttons that lead into it: **Add to
  Campaign** on leads and contacts while Marketing is off, **Generate Quote**
  on opportunities while Revenue is off. The CRM Overview's *List Price by
  Category* tile is left out while Revenue is off.
- A field that points into the module, such as an opportunity's *Campaign* or
  the case a task is related to, keeps the value it already has on the record
  page, but its picker offers nothing new. The module's related lists read
  empty.

Turning a module off deletes nothing: its records stay in the database, and
turning the module back on brings them, its sidebar entries and its buttons
back.

---

**Related:** where every automated threshold lives — see
[Automation](./crm_admin_automation.md).
