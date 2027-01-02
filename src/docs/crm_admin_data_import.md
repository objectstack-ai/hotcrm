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
| **Contact** | **Email** | A row whose email already belongs to a contact updates that contact, including the account it sits under. One email address belongs to one contact in your organization. Email is optional: a row without one is matched to nothing and always creates a contact. Letter case does not matter: `Ada@Example.com` in the file matches `ada@example.com`. |
| **Lead** | **Email** | A row whose email already belongs to a lead updates that lead. A row without an email needs a phone or a mobile with at least 7 digits; it is matched to nothing and always creates a lead, so importing the same file twice creates it twice. Keep the Email column in the file even when it is empty: a file without it is refused. Letter case does not matter here either. |
| **Invoice** | **ERP Reference** | A row carrying an invoice's ERP reference updates that invoice, so a nightly file from the ERP never doubles an invoice. Once the organization has a company, the reference is one per company: see below. Imported from **Invoices** (Order to Cash). |
| **Payment** | **ERP Reference** | The same, for a payment. Imported from **Payments** (Order to Cash). |

So re-running a corrected file updates rather than duplicates, except contact
and lead rows without an email. A row updates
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

## Once the organization has a company

This section applies from the first business unit of the kind **Company**.
Without one, an ERP reference is one in the whole organization, and nothing
here applies.

A record gets its company when it is created, and **Edit** does not change it.
The **ERP Reference** of an invoice and of a payment, and the **External
Reference** of an order, are unique within a company, and an import matches
inside the company of the row. **It does not find a record of no company**: a
payment is then entered a second time, and an invoice row fails, because its
**Invoice Number** is already used. The other way round is the same: the import
of someone outside the company, such as an integration's nightly file, does not
find the company's record, unless the row names a document of the company. So:

- **Mark the records you already have.** Those entered before the organization
  had a company, or before HotCRM recorded one, name none. Before the next
  import, whoever runs the server first marks them with
  `os migrate owning-companies --apply`, then replaces the old
  organization-wide rule with `os migrate apply`. A record whose company cannot
  be decided, because neither its documents nor its owner has one, stays
  unmarked, and the next import doubles it. The command counts these: put their
  owners in the company, then run it again.
- **Put everyone who imports, and every owner of documents, in the company**,
  an integration's own user too. What a person outside it creates has no
  company, unless it names a document that has one.
- **A deposit that gets its order later** can be entered twice. Imported with
  the account alone, it has the company of the person who imports it, or none
  when that person is in no company; imported again with the order of another
  company, it is a second payment. So move the first payment before the second
  import: in the **⋯** menu on its page, the accountant chooses **Move to
  Another Company** and the order's company. The row with the order then updates
  that payment. For a payment that is to stay with the first company, fill in
  **Owning Company** in both files with that company instead: the payment then
  stays there, although the order belongs to another one.
- **An invoice that gets its order later** is not doubled: the row with the
  order of another company fails, because its **Invoice Number** is already
  used. A system administrator moves the invoice to the order's company in the
  same way, then the row is imported again. The accountant cannot move an
  invoice.
- **With only one company, the menu does not show Move to Another Company.**
  There, delete a payment of no company, then import the row with its order.
  For an invoice of no company, fill in the order by hand, then run
  `os migrate owning-companies --apply`, which fills in only a company that is
  missing.

## In a group with several companies

This section is for an organization with several business units of the kind
**Company**. With one company only the table matters: what a person outside it
creates takes the company of the document it names. Without a company, nothing in
this section applies.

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

With none of them it belongs to the company of its owner, as accounts, leads
and opportunities always do. An invoice or a payment with none belongs to the
company of the person who enters or imports it. A contact, billing info and the lines of a document
belong to the company of the record they stand under. The company is recorded
on the document; it does not by itself change who can see it, which permission
sets and sharing decide as before.

**Two companies may use the same ERP number**, each for its own record: see
the section above. Account names and contact emails stay unique in the whole
organization, so two companies do not enter the same customer twice.

## Leads that repeat someone you know

A lead entered by hand or by a web form is never refused for repeating an email
address. An import row whose email matches an existing lead you can see updates
that lead, as above. It is refused when two leads you can see hold that address,
until one is removed or given another address; and rows of one file that share
an address, whatever its letter case, are all refused: keep one. When a
new lead's email belongs to a contact instead (or to an older lead, for a lead
created by hand or by a web form, or imported by someone who cannot see the
older one), the lead is still created, and HotCRM sets its
**Duplicate Status** to **Suspected** and links it to that record: a contact
wins over a lead, and the oldest lead over newer ones. Review them in the **Suspected Duplicates** tab on **Leads**. When no email matches, the phone
numbers are compared (see [Leads](./crm_sales_leads.md)). A person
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
- **Leave the owner out of a file of invoices, payments, invoice requests or
  payment plans.** Each belongs to the owner of its order, else of its contract,
  else of its account, whoever imports it. Naming someone else needs the right
  to change owners: without it the row is refused, with it the name is replaced.

Naming anyone but yourself as the owner, in the file or afterwards, needs a
HotCRM permission set that can change owners, such as **Sales Manager** or
**System Administrator**. Being the organization's owner or admin is not
enough: such a row is refused. Assign yourself **Sales Manager** first, or
leave the column out. The set also shows you everyone's records (in a group of
companies, those of your company), and you can take it off again after the
import.

## Common refusals

A refused row names its row number and the field, so you can fix the file
and run it again. The ones you will meet most:

- **A required value is missing** — for example a contact with neither a
  first name nor a last name, or without its account, or a lead with no
  email and no phone or mobile of at least 7 digits.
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
