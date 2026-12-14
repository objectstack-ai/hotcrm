---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Leads: the lead's 姓名 (Full Name) is saved with the lead, as a contact's is, so a lead list sorts by it and search matches it (#2703).

- **Sort a lead list by 姓名 (Full Name).** FROM: the lead's Full Name was a formula computed when a lead was read and saved nowhere; the Full Name column header of **All Leads** offered only *Hide column*, and a request that sorted leads by `full_name` was refused. TO: Full Name is saved on every create and every edit, computed by the same rule as before (a CJK family name first with no space, 「张伟」; any other name `first last`; one part alone reads as that part), and clicking the column header sorts the list by it, ascending and descending.
- **Search finds a lead by its whole name.** A search for the name as it reads, 「张伟」 or *Mira Costa*, finds the lead; the full name is now one of the fields lead search reads. A value a client sends for Full Name is ignored, as before.
- Nothing else changes for users: the lists, cards, record title, conversion, notifications and campaign refusals show the same name.

**Upgrade note.** Full Name is a new column on leads. A managed install or upgrade of the package fills it on every existing lead (the install answer reports `stored-expression-filled` for `crm_lead.full_name`). **A self-run server does not:** it adds the column at boot and leaves every lead saved before this release with an empty name in the lists, and no name link to open it, until the lead is next saved; the boot log names the field (`[stored-expression] stored computed field(s) hold NULL … crm_lead.full_name`). `os migrate plan` / `os migrate apply` do not fill it. With the server stopped, run:

```bash
os migrate stored-expressions --object crm_lead --field full_name            # dry run: counts the leads
os migrate stored-expressions --object crm_lead --field full_name --apply    # fills them
```

It writes only leads that still have no Full Name, does not change their *Updated At*, and can be rerun. `docs/MAINTENANCE.md` §3.2 has the step. Measured on ObjectStack 19.0.0 with SQLite. A fresh install needs nothing.
