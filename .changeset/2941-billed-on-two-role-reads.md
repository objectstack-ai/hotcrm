---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Project Delivery: a project manager, finance controller or system administrator who is also staffed as a project member reads **Billed On** on time entries and expenses again (#2941).

- FROM: since Billed On was hidden from project members (#2621), a person who holds the **Project Member** permission set beside **Project Manager**, **Finance Controller** or **System Administrator** could not read which payment plan step an entry's hours or an expense were billed on, though they read the project's Billed total.
- TO: those three permission sets each carry a read row for the two Billed On fields, as they do for the project's billing figures (#2622), so the field shows for such a person. A person who holds only **Project Member** still does not see it. The field stays read-only for everyone; only Prepare Billing fills it. Other pairs with Project Member (AR Accountant, Sales Manager, Sales Leadership) are unchanged and remain under #2844.
- Also changed, for anyone holding one of those three sets (alone or not): a save that carries Billed On, even empty, is now refused as a whole ("You do not have permission to edit “Billed On”"), and an import row whose file carries the Billed On column fails with that reason. Before, such a save on an open record was saved with the Billed On value dropped, and a project manager's save on an approved timesheet's entry was refused by the timesheet lock ("This timesheet has been submitted, so its hours cannot change"). A save or an import that leaves Billed On out is unchanged. The project's seven billing figures (#2622) already behave this way.
