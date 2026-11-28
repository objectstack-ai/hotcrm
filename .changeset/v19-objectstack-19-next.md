---
"hotcrm": major
---

Clause-②: yes
Metadata-protocol: protocol 19

**HotCRM moves to ObjectStack 19 (protocol 19).** Every `@objectstack/*` package moves from 18.6.0 to `19.0.0-next.2`, a cut of the ObjectStack 19 prerelease line, and the app manifest and all seven package manifests declare `engines.protocol: '^19.0.0-next.2'` (FROM `^18.6.0`). An ObjectStack 18.x host refuses this release up front with `OS_PROTOCOL_INCOMPATIBLE`, and an ObjectStack 19 host refuses HotCRM 6.7.0 and earlier the same way: upgrade the host and HotCRM together.

What changes for people using HotCRM:

- **Lines of a record in approval are held by the platform.** While an opportunity, timesheet or travel request waits for approval, the platform refuses every change to its lines (opportunity line items, time entries, travel legs) with its own message, "This Opportunity is locked while an approval is in progress, and cannot be edited until that approval is complete", instead of HotCRM's. A travel leg's booking reference can no longer be written while the request is pending; it is still writable once the request is decided.
- **An action's selection is read as the person running it.** Submitting expenses that include one the submitter cannot see now answers that the record was not found, before HotCRM's own "not yours" check.
- **Setup → Apps → Packages** is the platform's full package list, with enable and disable; the admin docs now point there instead of the retired Setup → Installed Apps.

Every action names what it acts on in protocol 19's words (`record`, `record_page`, `record_row`, `list`), FROM the retired page-part words (`record_header`, `record_more`, `list_item`, `list_toolbar`); each button stays where it was, and Clone Opportunity stays in the record page's More menu.

The twelve status state machines now declare `initialStates`, which protocol 19 asks for. Each lists every state, so a record, an import or an integration included, can still be created in any state as on 18.6.0.

**New and Edit follow each object's field groups and field rules.** Protocol 19's console no longer reads an object's internal create and edit form (`form` on a view), so the fourteen HotCRM declared (account, contact, contract, event, event attendee, forecast, lead, opportunity, task, case, knowledge article, product, quote, campaign) are deleted, and what they said now lives on the fields. The New and Edit dialogs lay a record out by its field groups, one stacked page with no tabs.

- **Lead.** Disqualification Reason appears, and is asked for, once the status is Unqualified; the duplicate fields appear once the reason is Duplicate, and on a lead the intake check flagged. Duplicate Of offers Lead and Contact, never Erased Record. The conversion fields and Last Contacted are no longer offered to a person anywhere in the console (Convert Lead and the activity log write them), and Next Follow-up Date is not asked on New.
- **Case.** Resolution appears once the case is Resolved or Closed, or once one is written. SLA Due Date, Escalation Reason, Resolved by Article and Internal Notes are not asked on New, and First Response Date and SLA Violated are offered to no one: the app records them, and SLA Violated is no checkbox on Edit and not edited inline either.
- **Account, contact, contract, task.** Converted From Lead, Last Activity Date, Last Contacted, Change Reason, Signed Amendment and Reminder Sent are written by the app and no longer offered for typing.
- What a dialog no longer draws: three-to-a-row columns, a field's width, a wide dialog, sections that start collapsed, read-only fields shown on the form (record numbers, territory, totals), and the record owner, which the console now sets for you on create. All of them are still on the record page.
- Some fields that only the detail screen offered are now on New and Edit too, because they belong to a field group: on the account the registration number, commercial capability and the business-profile block; on the opportunity Business Line and Description; on the contact and quote Description; on the contract Contract Type; on activities Related To Type.

The public Web-to-Lead and support forms are unchanged.

**View All and Modify All no longer open fields.** On ObjectStack 18.6.0 a permission set with View All on an object read every field of it that another set hides, and Modify All read and edited every such field. On 19 both open every record and no field: a field one held set hides stays hidden unless a held set names it readable (or edits it) in its own field rows. HotCRM's own sets carry those rows now, so nobody gains or loses against 18.6.0 on what they read:

- **The account's Order to Cash totals** (Invoiced, Received, Unpaid, Uninvoiced and the halves they are summed from), which CRM User hides: Finance Controller, Project Manager, Sales Manager, System Administrator and, in the SaaS composition, Tenant Administrator read them again (they read them through View All or Modify All before).
- **The project's cost** (Approved Budget, labor, expense and total cost, cost variance, budget consumed, gross margin, the project's opportunity and order, the rate card's and the time entry's cost rate, the entry's cost amount and the timesheet's total cost), which Project Member hides: a Finance Controller or System Administrator who is also staffed on a project reads it and edits the rate card's cost rate. Both sets' rows also keep the edit of the project's opportunity and order that each set has on its own; for a controller who is also staffed on the project that edit is new (18.6.0 gave the pair read only).
- **A case's internal notes**, which Sales Rep hides: a System Administrator who also holds Sales Rep reads and edits them.
- **An account's Annual Revenue**, which Sales Rep reads only: a Sales Manager who also holds Sales Rep edits it.

Some people who hold two roles still have less than on 18.6.0, tracked for a separate decision: a sales manager or sales leader who is also staffed on a project does not read the project's cost, and a System Administrator who also holds a sales, service, marketing, leadership or receivables set does not edit some fields that set reads only (for example an account's Annual Revenue and Health Score beside Sales Rep). A permission set of your own that read hidden fields through View All or Modify All is not rewritten by the upgrade: add field rows to it, or `viewAllFields` where its holders should read every field of the object.

Metadata-impact: maintainer — a platform major-version bump; the record forms change what New and Edit offer and ask for; the permission sets gain field rows so each role reads on 19 what it read through View All and Modify All on 18.6.0
