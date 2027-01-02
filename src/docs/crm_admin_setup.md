---
title: Go-Live Checklist — Setting HotCRM Up
description: The order to take HotCRM live in — demo data, people, positions, permission sets, scheduled work and your own data — and what each step changes.
order: 0
# sources: the setup surface this doc walks through. Build ignores unknown
# frontmatter keys.
sources:
  - position:crm_positions
  - permission_set:crm_user
  - permission_set:system_admin
---

# Go-Live Checklist — Setting HotCRM Up

For the administrator taking HotCRM live. Work through the steps in order: each
one relies on the one before it. The rules behind each step (who sees what,
where each threshold lives) are on the other pages of this manual; this page is
the order to apply them in.

## 1. Decide about the demo data

A new HotCRM organization is filled with a demo company on its first start:
accounts, contacts, leads, deals, cases, quotes and the rest, so the dashboards
have something to show. The demo records belong to the platform administrator,
the first account. The organization's owner and admins do not see the demo
accounts, leads, deals and cases unless a HotCRM permission set such as
**System Administrator** shows them, so the platform administrator clears the
demo out or reloads it. There is no switch in Setup for the demo; the
build decides:

- the standard build seeds the demo company into the organization;
- the multi-organization build gives each new organization the product
  catalogue and nothing else.

The demo comes in one language. An organization installing HotCRM gets it in
Simplified Chinese when its language is Simplified Chinese (the organization's
language setting, or, when it has none, the language of the person installing),
and in English otherwise. The two are the same story in other words: the same
records, statuses, amounts and dates, so every dashboard reads the same. A
self-hosted single-organization install starts with the English demo.

The language is chosen once, by the first load, so choose it first. For a
Simplified Chinese demo from the marketplace, set the organization's
**Default language** under **Setup → Company Settings → Language & Region** to 简体中文 before
HotCRM is installed with its sample data. The platform administrator installs it. Changing the language afterwards does not
swap the demo:

- **Re-seed sample data** after the change, which only the platform
  administrator can run, keeps every English record and adds the Chinese
  records beside them, so lists show both. The Chinese price book is refused,
  because there is only one Standard price book. The Chinese products are not
  added: they share their SKUs with the English ones, so the Chinese deals and
  quotes get their line items on the English products, under their English
  names.
- A self-hosted install started with `pnpm dev` loads the English demo on its
  first start whatever the language. Changing the language and restarting
  loads nothing new, and such an install offers no **Re-seed sample data**. A
  switch for the first start's demo language is requested from the platform
  (objectstack#39021); until it ships, a self-hosted demo is English.

To change the language of a demo that is already loaded, start again from an
empty database or a new environment, and set the language before the first
load.

The demo's dates are counted from the day it is seeded: its open deals close
in the coming weeks, most of its open cases are inside their SLA, and its
activity runs up to today. After that the records keep the dates they were
given, so a demo organization a month old shows a month-old story — deals past
their close date and cases past their SLA. Seeding again does not refresh it:
apart from the forecast snapshots, demo records already in place are left as
they are. To show the demo
fresh, seed a new organization (on a self-hosted install, `pnpm demo:reset`
starts the database again).

On the standard build, have the platform administrator clear out the demo
records you do not want **before** you import your own. On an install from the
marketplace, they open **Setup → Apps & AI → Browse Marketplace**, choose
HotCRM, and click **Purge sample data** under **More install options**. Then
look at what is left: the **Standard** price book stays. Until then a real
account that shares a demo account's name is not created: the row updates the
demo account when the person importing can see it, and is refused with "A record
with this Account Name already exists" when they cannot. See
[Importing Data](./crm_admin_data_import.md).

## 2. Bring people in

Invite your colleagues under **Setup → Users & Organization → Invitations**: the
organization's owner and admins can. Only the platform administrator can also
create an account directly, under **Users**; ask them for that when your server
sends no mail, because an invited person needs a verified email address to
accept. A new user holds no HotCRM access until the
next two steps give them some; until then, HotCRM sends them to the platform's
access page instead of an empty app.

## 3. Give each person a position

Positions decide most of what a person can do, and they drive the automation
too. Open **Setup → Access & Sharing → Positions**, open a
position, and add its holders on its **Members** tab. A person may hold more than one. Holding a position gives its
permission sets to the holder; a position with no permission set only widens
which records a holder can see.

Three positions are routing pools, and the automation does nothing useful
until they are staffed:

- **Sales Representative** — a new lead that arrives with no owner, such as
  one from a web form, goes to the holder with the fewest open leads. Holding
  this position is also what opens the Sales app on a rep's own open deals:
  give it to every rep, not only the *Sales Rep* permission set. A rep without
  it opens on **Home**, the Executive Overview, which shows zeros for someone
  who owns no records yet.
- **Service Agent** — new cases with no owner go to the holder with the fewest
  open cases. While nobody holds it, new cases stay unassigned.
- **Service Manager** — an escalated case goes to the holder with the fewest
  open cases.

Two more carry approvals: a **Sales Manager** approves new accounts, lead
conversions and large deals, and a **Sales Director** also signs off the
largest deals. Put your regional reps in **NA Sales Team** or **EU Sales Team**
as well, so they can edit the accounts in their territory.
What each position opens up is in [Access](./crm_admin_access.md).

Coming from a version before 6.2? The positions took the `crm_` prefix in
6.2 (`sales_rep` became `crm_sales_rep`; the labels did not change). From
6.2.1, the first time HotCRM starts after the upgrade it moves everyone who
held a position under its old name to the new one, in every organization, so
there is nothing to reassign. An environment that installs the upgrade while
running moves them at its next restart. The move covers the people who hold a
position only: a sharing rule, queue member or record share you added here
under an old position name keeps that name, so the platform administrator
re-points it to the renamed position: the organization's owner and admins do
not have those three lists in **Setup**.

Coming from 6.5 or earlier with Order to Cash switched on? Billing
milestones, invoices and payments now belong to the account, and the contract
is optional on invoices and payments. Every existing record keeps its account,
its contract and its totals. The database, though, still requires a contract
on those records until an administrator runs `os migrate apply` once against
it and confirms the three `relax_not_null` changes it lists (the contract
column of payment plans, invoices and payments); skip the account
changes it marks destructive, as nothing needs them. Until then an invoice or
payment saved without a contract is refused with "Contract is required". That
step is for an environment you run yourself. On a hosted environment you do
nothing: this version declares the three contract columns nullable, and a
managed upgrade relaxes a column its package declares nullable
(objectstack#34377).

## 4. Check the permission sets

Positions hand out the everyday sets. Two sets are worth checking by hand. Give
one to a person on its **Usage** tab under **Setup → Access & Sharing → Permission Sets** (with an end date and a reason);
the platform administrator can also read what a set grants, under
**Studio → All Metadata Types → Permission Set**:

- **System Administrator** — give it to the people who run HotCRM. It grants
  list export, which the platform's own administrator access does not. Only
  the platform administrator can give it: the organization's owner and admins
  are refused. It does not open **Setup** or this manual: those open for the
  organization's owner and admins and the platform administrator, so make the
  person an **Admin** of the organization as well.
- **CRM User** — HotCRM's floor for every member: their own leads, accounts,
  deals, tasks and events, and read access to products, campaigns and
  knowledge. Someone who holds no position needs at least this set to work in
  HotCRM. After an install from the marketplace, the platform administrator can
  give it to everyone at once, by accepting HotCRM's one-time offer with
  **Grant** on its **Marketplace** page. The organization's owner and admins
  cannot accept that offer: they assign the set person by person. It hides the
  account's Order to Cash totals (Invoiced, Received, Unpaid, Uninvoiced): a
  sales, finance, marketing, service or management set
  shows them. A permission set of your own that reads accounts shows them only
  if it names the four fields readable. View All and Modify All on accounts no
  longer show them: since ObjectStack 19 they open every record, not every
  field.

## 5. Decide on scheduled work

The daily and hourly sweeps (stalled deals, expiring quotes and contracts, SLA
breaches, renewal and task reminders) run by default: since ObjectStack 19.1.0
a deployment runs scheduled work unless it is switched off. That is a setting
on the server, not in **Setup**: whoever runs your server makes it. While it is
off nothing expires and no reminder goes out. The setting, and every schedule
it starts, is in [Automation](./crm_admin_automation.md).

## 6. Bring in your data

Import accounts first, then contacts, then leads. The order, the matching rules
and the refusals you may meet are in [Importing Data](./crm_admin_data_import.md).

## 7. Check it as your users

Check one person of each job: HotCRM opens where the
[Getting Started](./crm_getting_started.md) page says it does for them, and the
sidebar shows what they need. The platform administrator can look as that
person, by impersonating them from the row menu under
**Setup → Users & Organization → Users**. The organization's owner and admins
cannot impersonate anyone: ask the person to sign in and check with them. An entry missing for someone is almost
always a position or permission set missing from step 3 or 4.

## 8. Decide on Service and Marketing

Since HotCRM 7.3.0 the **Service** app and the **Marketing** app are on nobody's
launcher. Hidden with them: the **Cases** tab on accounts and contacts, the
**Campaign Members** tab on leads and contacts, and an opportunity's
**Campaign**. **Add to Campaign** is offered to marketing users only. Every
case, article, campaign and member is kept, nobody's rights change, and a link
to a record still opens it.

Case escalation, the hourly SLA check and the completion of ended campaigns
keep running, and do nothing while there is no open case or campaign. Switch a
flow off in [App Studio](./crm_admin_automation.md) if you do not want it.

**Decide on the support form.** The public form **Contact Support** keeps taking
cases, and with the app hidden nobody has a list of them. On each installation,
before you upgrade, count in **Service → Cases** the cases whose **Origin** is
**Web**, and the cases of the last 90 days; in **Marketing → Campaigns**, the
campaigns of the last 90 days.

- **None of them**: switch **Contact Support** off in **Setup → Integrations &
  Developer → Public Forms**. The same switch turns it on again.
- **Some**: the team still uses the app. Talk to whoever looks after HotCRM for
  you before upgrading, and bring the app back right after it.

**Bring an app back.** App Studio shows a hidden app but cannot switch it on, so
it takes a short script, run once by the platform administrator:

1. Sign in to HotCRM as the platform administrator and open any page.
2. Open the browser's developer tools (**F12**) and its **Console** tab.
3. Paste this and press **Enter**. For Marketing, write `crm_marketing` and
   `app.objectstack.hotcrm.marketing` in the last line.

```js
await (async (app, module) => {
  const api = '/api/v1';
  await fetch(`${api}/packages/${module}/ensure-customization`, { method: 'POST' });
  const { code } = await (await fetch(`${api}/meta/app/${app}/layers`)).json();
  const body = Object.fromEntries(Object.entries(code).filter(([key]) => !key.startsWith('_')));
  const answer = await fetch(`${api}/meta/app/${app}?package=app.objectstack.hotcrm.custom`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...body, active: true, overrides: { package: module, basedOn: code._packageVersion } }),
  });
  return [answer.status, await answer.json()];
})('crm_service', 'app.objectstack.hotcrm.service');
```

It answers `200` and **saved**. Reload the page: everybody whose job uses the app
has it on the launcher again, with its whole menu, and keeps it after a restart.

- The tabs and the opportunity's **Campaign** field stay hidden.
- What you brought back is a copy of the app as it is today. A menu change in a
  later HotCRM release does not reach it. To take the new menu, or to hide the
  app again, run this (for Marketing, `crm_marketing`), and the script above
  again if you want the app:

```js
await fetch('/api/v1/meta/app/crm_service?package=app.objectstack.hotcrm.custom', { method: 'DELETE' });
```
