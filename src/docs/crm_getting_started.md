---
title: Getting Started — Your First Day
description: Where HotCRM opens for you, your tasks and calendar, where approvals wait, and where help and the assistant live.
order: 2
# sources: the navigation this doc describes. Build ignores unknown
# frontmatter keys.
sources:
  - app:crm_enterprise
  - app:crm_service
  - app:crm_marketing
---

# Getting Started — Your First Day

For everyone opening HotCRM for the first time. The [Overview](./crm_overview.md)
explains what the four areas are for; this page is about the screens: where the
app opens, where your own work waits for you, and where to look when you are
stuck.

## Where HotCRM opens

HotCRM is three apps, one per line of work: the Sales app, the Service app and
the Marketing app (while the marketing module is enabled). Your launcher offers
the ones your job uses. The first time you sign in, HotCRM opens on the home
page, which lists them; after that it opens in the app you used last. To change
apps, click the app's name at the top of the sidebar. Each app opens on the
first entry your sidebar shows, unless it names a landing for your role:

| You are | Your launcher offers | The app opens on |
|---|---|---|
| A sales rep | the Sales app | **Opportunities** — the open deals you own, under **Sales** |
| A service agent or service manager | the Service app | **Service Overview** — the case dashboard, the app's first entry |
| A marketer | the Sales app and the Marketing app | **Home** (the **Executive Overview** dashboard) in Sales, **Campaigns** in Marketing |
| A sales manager or an administrator | all three | **Home** in Sales, **Service Overview** in Service, **Campaigns** in Marketing |

The sidebar only shows what you are allowed to read and what your job uses: a
sales rep sees no cases; a
service agent sees no pipeline dashboards and no deal lists. The launcher is
about what your job uses, not what you may open: an app it leaves out still
opens from its address, and a link to a record opens it in the app you are in.
If you expected an entry and it is not there, your access is the reason, not a
fault — ask your administrator.

## Your own work

In the Sales app, the **Sales** group holds the records you work on and, at its
end, what is yours to do:

- **Opportunities** — for a sales rep it opens on the open deals the rep owns;
  for everyone else on all open deals. Your own leads are the **My Leads** view
  of the **Leads** list, which has no sidebar entry of its own.
- **My Tasks** — your open tasks, the next thing to do first. Tasks the system
  creates for you (a follow-up on a stalled deal, an escalation) land here too;
  see [Activities](./crm_sales_activities.md).
- **My Calendar** — your meetings and calls.

**Sales** is the one group that opens by itself. The others are closed, one
click away: **Invoicing and Collection** (payment plans and invoice requests),
**Analytics** (dashboards, forecasts and **All Reports**) and **More** (this
manual and the products).

The Service app holds **My Cases**, **Inbox**, **My Tasks** and
**My Calendar** under **My Work**; the Marketing app holds **Inbox** and
**My Tasks** there.

Each of these opens a list. Click the view's name above the list for other views
of the same records, such as all tasks or the pipeline board. A different view
is in that menu, not another sidebar entry.

## Approvals

Some records stop and wait for a person: a large deal, a new account, a lead
conversion that needs sign-off. When one waits on **you**, it appears on the
home page, under **Approvals**; open it there to approve or reject. To get to
the home page, click the app's name at the top of the sidebar. The record's owner
is notified of the outcome. While a request is pending, the record it is about
is locked against edits, except an account, which stays editable under review.
What triggers each approval is on the page
for that record, for example [Opportunities](./crm_sales_opportunities.md).

A rejected account is sent back with **Resubmit for Approval** on the account,
once you have corrected what the approver rejected. It is offered only on a
rejected account, to someone who can edit accounts. Saving the account does
not send it back by itself. The sales managers get a new request, and the
rejection stays in the account's approval history.

## Notifications

The bell at the top right holds the alerts HotCRM sends you: a new lead
assigned to you, an urgent task, a won deal, a reminder that is due. Many of
them also arrive by email. Each one links to the record it is about.

## Finding a record

The search box at the top (**Ctrl+K**, or **⌘K** on a Mac) finds records,
lists, dashboards and reports by name, and lists the records you opened
recently.

It also finds a person or a company by phone number: a contact or a lead by
**Phone** or **Mobile**, an account by **Phone**. The number is matched as it is
saved on the record, so how you type it matters:

- **The last four digits** are the quickest: *0101* finds *+1-415-555-0101*.
- **Groups separated by spaces** also work: *415 555 0101* finds
  *+1-415-555-0101* and *(415) 555-0101*. You may leave out the country code.
  Do not add one that the record does not have.
- **Dashes and brackets** must be the same as on the record.
- **All digits in one run** finds only a number saved that way: *4155550101* does
  not find *+1-415-555-0101*.

## Asking the assistant

Where your deployment runs the platform's assistant (ObjectOS Cloud and
Enterprise), you can ask it about your CRM in plain language: "which of my
deals are at risk?", "give me the full picture of Acme", "qualify this lead".
It reads only what you can read, and the few changes it can make go through
the same buttons you would press. What it can do here, and which buttons, is in
[Using the assistant](./crm_ai_skills.md).
A self-hosted open-source install ships without the assistant, so the panel is
not there.

## Help

The help button at the top right opens every manual: **This app's docs** opens
this one, **All documentation** lists the others, such as the Revenue Manual and
the Order to Cash Manual. In the Sales app, this manual is also under **More**,
and administrators find the **Admin Manual** there. Which guide to read for your
job is in the [Overview](./crm_overview.md).
