---
title: Importing Data — Order, Matching & Refusals
description: The order to import accounts, contacts and leads in, how a row is matched to a record that already exists, and the refusals an import can meet.
order: 3
# sources: the import mappings and integrity rules this doc describes. Build
# ignores unknown frontmatter keys.
sources:
  - mapping:crm_account_import
  - mapping:crm_contact_import
  - mapping:crm_lead_import
  - object:crm_account
  - object:crm_contact
  - object:crm_lead
---

# Importing Data — Order, Matching & Refusals

For the administrator loading an existing customer base into HotCRM. This page
covers what HotCRM does with your rows; the file templates and the step-by-step
import screens are in the product documentation's import guide.

## Import in this order

1. **Accounts** first.
2. **Contacts** next: every contact names its account, and the account must
   already exist.
3. **Leads** last.

Open **Import** on the **Accounts**, **Contacts** or **Leads** list and upload
your file. When its columns are the ones HotCRM's template uses, the wizard
picks the saved mapping HotCRM ships for that object, such as
**Account Import (CSV)**: it knows the column headings and translates the
values other systems use, so there is nothing to map by hand. On the last step,
**Validate data** checks every row and writes nothing; import only once it is
clean.

An import can be undone from **History** in the same dialog. Undo in the
reverse order (leads, then contacts, then accounts), so no contact is left
pointing at an account that is gone.

## A row updates the record it matches

Each saved mapping matches a row to an existing record by a business key:

| Object | Matched on | What that means |
|---|---|---|
| **Account** | **Account Name** | A row naming an account that already exists updates it. Account names are unique within your organization. |
| **Contact** | **Email** | A row whose email already belongs to a contact updates that contact, including the account it sits under. One email address belongs to one contact in your organization. Email is optional: a row without one is matched to nothing and always creates a contact. |
| **Lead** | **Email** | A row whose email already belongs to a lead updates that lead. |
| **Invoice** | **ERP Reference** | A row carrying an invoice's ERP reference updates that invoice, so a nightly file from the ERP never doubles an invoice. With several companies, the reference is one per company: see below. Imported from **Invoices** (Order to Cash). |
| **Payment** | **ERP Reference** | The same, for a payment. Imported from **Payments** (Order to Cash). |

So re-running a corrected file updates rather than duplicates. A row updates
only a record you, the person running the import, can see. When the match is
one you cannot see, an account or contact row is refused, and a lead row
creates a second lead marked **Suspected**. The organization's owner and admins
see only their own accounts, contacts and leads until a HotCRM permission set
shows them more.

A row can also meet a record you did not mean: while the demo company is still in
place, a real account that shares a demo account's name updates the demo
account when you can see it, and is refused with "A record with this Account
Name already exists" when you cannot. Have the platform administrator clear the
demo records first; see the
[Go-Live Checklist](./crm_admin_setup.md).

## In a group with several companies

This section is for an organization with several business units of the kind
**Company**. With one company, or none, nothing here applies.

**A document belongs to the company of the document it is made from**, not to
the company of its customer, because a customer may be shared by the whole
group. The first of these that is filled and has a company decides, once, when
the record is created:

| Record | Takes the company of its |
|---|---|
| **Quote** | opportunity |
| **Order** | quote, contract, opportunity |
| **Contract** | order, opportunity |
| **Payment Plan** and **Invoice Request** | order, contract |
| **Invoice** | invoice request, order, contract |
| **Payment** | invoice, payment plan, order, contract |
| **Project** | order, contract, opportunity |

With none of them it belongs to the company of its owner, as accounts, leads
and opportunities always do. An invoice or a payment with none belongs to the
company of the person who enters or imports it. A contact, billing info and the lines of a document
belong to the company of the record they stand under. The company is recorded
on the document; it does not by itself change who can see it, which permission
sets and sharing decide as before.

**Numbers from an ERP are one per company:** the **ERP Reference** of an
invoice and of a payment, and the **External Reference** of an order. An import
matches inside the company of the row. Account names and contact emails stay
unique in the whole organization, so two companies do not enter the same
customer twice.

**Records entered before the organization had a company, or before HotCRM
recorded one, name no company**, and an import of a company does not find them.
Before the next import, whoever runs the server first marks them with
`os migrate owning-companies --apply`, then lets a second company use the same
numbers with `os migrate apply`.

## Leads that repeat someone you know

A lead is never refused for repeating an email address. An import row whose
email matches an existing lead you can see updates that lead, as above. When a
new lead's email belongs to a contact instead (or to an older lead, for a lead
created by hand or by a web form, or imported by someone who cannot see the
older one), the lead is still created, and HotCRM sets its
**Duplicate Status** to **Suspected** and links it to that record: a contact
wins over a lead, and the oldest lead over newer ones. Review them in the **Suspected Duplicates** tab on **Leads**. A person
sets **Confirmed** after checking that the two are the same; nothing is merged
or deleted on its own.

## Owners

Each file can carry an owner column holding a user's email address.

- An address that matches a user makes that user the owner.
- An address that matches no user fails the row. Nothing is guessed: invite
  the user first, or clear the cell.
- A blank owner makes **you**, the person running the import, the owner. This
  holds for leads too: imported leads are not spread across the sales reps the
  way a web-form lead is. Reassign them after the import if they should be.
- **Invoices, payments, invoice requests and payment plans take no owner from
  the file.** Each belongs to the owner of its order, else of its contract,
  else of its account, whoever imports it.

Naming anyone but yourself as the owner, in the file or afterwards, needs a
HotCRM permission set that can change owners, such as **Sales Manager** or
**System Administrator**. Being the organization's owner or admin is not
enough: such a row is refused. Assign yourself **Sales Manager** first, or
leave the column out. The set also shows you everyone's records, and you can
take it off again after the import.

## Common refusals

A refused row names its row number and the field, so you can fix the file
and run it again. The ones you will meet most:

- **A required value is missing** — for example a contact with neither a
  first name nor a last name, or without its account.
- **A value is not one of the options** — picklists take HotCRM's own labels or
  codes, in any letter case, plus the common words other systems use. Anything
  still unknown fails the row rather than being dropped.
- **A reference matches nothing** — an account name on a contact, or an owner
  email, that names no existing record. A reference also matches nothing when
  it names a record you, the person running the import, cannot open: a row
  links only to records its importer can see.
- **A reference matches more than one record** — a lookup cell names a record
  by its name, and product, quote, campaign and knowledge-article names may
  repeat. When two records share the name in the cell, the row is refused
  rather than guessed. Name such a record by its number instead (**Product
  Code**, **Quote Number**, **Campaign Code**, **Article Number**) or by its
  record ID. Account names are unique, so an account name always names one
  account.
- **A website is not a full address** — write it with `https://`.

Business rules run during an import exactly as they do on a save: a new lead
gets its follow-up deadline, and a row that breaks a rule the app enforces is
refused with that rule's own message.

Two lead statuses need a second cell on the same row. An **Unqualified** lead
needs its **Disqualification Reason**, and a row without one is refused rather
than given a reason. A **Qualified** lead needs its **Need Type** and
**Estimated Amount**. A lead disqualified as a duplicate, and a **Converted**
lead, cannot come in through a file: import the lead under another status, then
mark the duplicate or convert it in the app.
