---
title: Leads — Routing & Conversion
description: How a new lead gets its follow-up deadline and its owner, and what converting a qualified lead creates.
order: 1
# sources: flows/objects this doc documents. Thresholds here are guarded by
# test/docs-drift.test.ts; build ignores unknown frontmatter keys.
sources:
  - flow:lead_assignment
  - flow:lead_conversion
  - object:crm_lead
---

# Leads — Routing & Conversion

For sales representatives and sales managers. A lead is an enquiry that is not
yet a customer; this guide covers the rules the system applies to it
automatically, from the moment it is created to the moment it is converted.

## New leads route themselves

When a lead is created, HotCRM scores its urgency and sets a follow-up deadline
automatically, in the lead's **Next Follow-up Date**:

| Lead Score | Follow-up SLA | What happens |
|---|---|---|
| **Hot** — at or above the hot-lead score | The short, hot-lead deadline | The owner is alerted to follow up quickly. |
| Everything else | The standard, longer deadline | The owner gets a standard follow-up deadline. |

The hot-lead score, and how many days each deadline gives, are set on the
**New Lead Routing & SLA** flow, and the date the deadline lands on is shown on
the lead.

**Lead Score** is the 1–5 star field on each lead (shown as *Lead Score* in the
UI). A score at or above the hot-lead score set on that flow marks the lead
"hot" and triggers the hot-lead deadline.
Leave it blank on a new lead and HotCRM fills it from the email domain, phone,
job title, industry and company size; a score you type stands. The stars it adds:

| What the lead carries | Stars added |
|---|---|
| A company email address, not a personal mailbox such as Gmail, Yahoo, Outlook, QQ, 163 or 126 (the whole domain is compared, so techqq.com is a company) | +1 |
| A phone or a mobile number | +0.5 |
| A senior job title: chief officer (CEO, CTO, …), founder, VP, director or head of, in English, Chinese, Japanese or Spanish (总监, 总经理, 部長, directora, …) | +1.5 |
| Industry Technology, Finance or Healthcare | +1 |
| 200 employees or more | +0.5 |
| Annual revenue of 10 million or more | +0.5 |

The total is kept between 1 and 5 and rounded to a whole star, and it is worked
out once, when the lead is created.

A lead submitted through a web-to-lead form arrives with nobody behind it, so
it is **auto-assigned to the sales rep with the fewest open leads** (not
converted and not Unqualified, so disqualified leads do not count)
among the members of the **Lead Intake** queue (everyone holding the *Sales
Rep* position). Only when that queue has no members does such a lead wait in it
with no owner; any rep can then open it and click **Claim** to take it.

A lead that a person puts in keeps that person as owner: one created in the UI,
one sent through the API under their sign-in or API key, and one imported from
a file. A file import never goes to the queue — a row with a blank owner
is owned by whoever ran the import, and the leads can be reassigned afterwards
(see the administrator's [Importing Data](./crm_admin_data_import.md) page).

## When the follow-up date passes

An open lead whose **Next Follow-up Date** has passed is in the **Overdue
Follow-up** view of **Leads**, from the day after that date, the longest overdue
first. Open means not converted and not Unqualified. The view shows every such
lead you can open, not only your own. A lead leaves it once it has a new date,
is converted or is marked Unqualified. HotCRM never takes an overdue lead away
from its owner.

## Lead status

A lead usually moves forward through these statuses. The arrows are the moves
the app treats as normal; a move off them (say, a qualified lead set back to
New) still saves, and the save comes back with a warning. **Converted** is the one
status nobody sets by hand — only **Convert** sets it.

```metadata
type: state_machine
object: crm_lead
name: lead_status_progression
```

- **Contacted happens on its own.** The first call, meeting or email you log
  on a New lead moves it to Contacted. Later contacts change nothing, and a
  lead at any other status keeps it.
- **Qualified needs a reason.** Use **Qualify Lead** on the lead's page: it
  asks for the **Need Type** and the **Estimated Amount**, and both are
  required. A value the lead already has is filled in for you: keep it or
  change it. Setting Qualified any other way (the edit form, the status
  button, an import or the API) is refused while either is empty. The amount is what
  conversion offers as the opportunity's amount.
- **The status beside the title moves a lead.** Click it, choose a status and
  confirm with **Move**. The move is checked like an edit: Qualified still needs both
  values, and Converted is still set only by **Convert**. The opportunity and
  case pages work the same way.

## How a person's name is written

A lead's and a contact's name is built from its **First Name** and **Last
Name**, and that one name is what the record's header, lists, lookups, search
and notifications show. When the last name (the family name) is written in
Chinese, Japanese or Korean script, the family name comes first with no space:
last name 张 and first name 伟 read **张伟**. Any other name reads first name,
space, last name — *Ada Lovelace*. The rule follows the name, not the language
you use the app in, so everyone sees the same name. It is also the name
conversion compares: a contact and a lead with the same
email address and the same full name are the same person, however the name was
split between the two fields — last name 欧阳 and first name 娜娜 is the same
name as last name 欧 and first name 阳娜娜, so conversion does not ask you to
confirm joining them.

First Name and Last Name are both optional, but one of them is required, on a
lead and on a contact. Either one can hold the whole name: last name 张伟
alone, or first name 张伟 alone, reads **张伟**. A record with both empty is
not saved.

A lead's full name is saved with the lead, as a contact's is, and a lead
list can be sorted by **Full Name**. The sort follows character codes, not
pinyin: names in Chinese, Japanese or Korean script come after Latin names. A
search for the whole name as it reads, such as **张伟** or *Mira Costa*, finds
the lead.

## How to reach the person

A lead needs at least one of **Email**, **Phone** and **Mobile**. Without an email,
the phone or the mobile needs at least 7 digits. Otherwise the lead is not saved: not from the form, the web form, an import or the API. An
edit cannot empty the last one either.

A lead without an email works like any other, with these differences:

- The score gives no star for a company email address.
- The check for duplicates compares its phone numbers only.
- **Enroll Members** on a campaign leaves it out and counts it as skipped.
  **Add to Campaign** still adds it.

## When somebody is already in the system

A new lead is compared with the contacts and then with the open leads, yours and
your colleagues'. When one matches, the lead is saved with **Duplicate Status**
Suspected, a link to the oldest match, and **Matched By**, which says whether the
email address or the phone number is the same. Nothing is refused, and a status
a person set is never changed.

- **The email decides first.** The phone numbers are compared when it matches nothing.
- **A mobile number of mainland China matches by itself.** +86 138 0000 1234 and
  13800001234 are one number. **Phone** and **Mobile** are both compared with both.
- **Any other number needs the same name too**, because a switchboard is shared.
  010-12345678 and +86 10 1234 5678 are one number; an extension is left out.
- **A number of another country** is compared with its country code. Write the code
  with its +: without it, a US number can look like a mainland mobile.
- **Fewer than 7 digits** are not compared.
- **Write one number per field, with its area code**: 010-12345678, not 12345678, and
  not two numbers in one field.

The link can name a record you cannot open. You then see that there is one and what
matched, not whose it is.

Contacts and leads saved before HotCRM compared phone numbers are made ready by an
hourly flow. Until it has run, a new lead is not compared with them by phone. The flow
never runs under the `isolated` tenancy posture or where scheduled work is off; there,
a record is compared once its number is saved again. A lead that exists already is not marked afterwards.

## Converting a qualified lead

Use **Convert** on a qualified lead. A short screen asks whether to create an
opportunity (and for its name and amount). On confirm, the system creates:

- an **Account** from the lead's company,
- a **Contact** from the lead's name and details, and
- optionally an **Opportunity** with the name/amount you entered. If the lead
  responded to a campaign, the opportunity's **Campaign** is the one it responded
  to most recently, so the campaign's results count the deal.

You don't re-key anything — company and contact details carry over from the lead.

A lead without an email address always becomes a new contact, and the screen
says so. An existing contact without an email address is never picked up.

A contact's email address is unique, so when a contact you can see already has
the lead's email address, the lead joins that contact instead of creating a new
one, and the screen names it. Conversion then fills only the contact's empty
**Phone**, **Mobile** and **Title**; it changes nothing else. When that contact
has another name than the lead, a second screen asks you to tick **Convert this
lead into this contact**; leave it unticked and nothing is converted. If they
are different people, change the lead's email address first.

A converted lead is locked: its page shows no **Edit**, and its fields cannot be
changed inline. Its **Conversion** section links to the account, contact and
opportunity it became; keep working there.
What happens to the deal next is in [Opportunities](./crm_sales_opportunities.md).
