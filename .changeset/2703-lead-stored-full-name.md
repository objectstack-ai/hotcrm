---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Leads: the lead's 姓名 (Full Name) is saved with the lead, as a contact's is, so a lead list can be sorted by it (#2703).

- **Sort a lead list by 姓名 (Full Name).** FROM: the lead's Full Name was a formula computed when a lead was read and saved nowhere; the Full Name column header of **All Leads** offered only *Hide column*, and a request that sorted leads by `full_name` was refused. TO: Full Name is saved on every create and every edit, computed by the same rule as before (a CJK family name first with no space, 「张伟」; any other name `first last`; one part alone reads as that part), and clicking the column header sorts the list by it, ascending and descending. The sort follows character codes, not pinyin: names in Chinese, Japanese or Korean script come after Latin names.
- **Search is unchanged.** A search for the whole name as it reads, 「张伟」 or *Mira Costa*, found the lead before this release, through the record title, and finds it the same way; Full Name is also listed among the fields lead search reads, which changes no result today. A value a client sends for Full Name is ignored, as before.
- On a fresh database, and on an upgraded one once its leads are filled (below), nothing else changes for users: the lists, cards, record title, conversion, notifications and campaign refusals show the same name as before.

**Upgrade note.** Full Name is a new column on leads. A managed install or upgrade of the package fills it on every existing lead (the install answer reports `stored-expression-filled` for `crm_lead.full_name`), and each lead it fills gets one Activity entry ("Full Name: ∅ → …") and one audit row, with no actor. **A self-run server does not fill it:** it adds the column at boot and leaves each lead saved before this release without a stored name until that lead is next saved; the boot log names the field (`[stored-expression] stored computed field(s) hold NULL … crm_lead.full_name`), and `os migrate plan` / `os migrate apply` do not fill it. What a user sees on such a lead meanwhile (a name that reads "—", an Add to Campaign refusal with no name, a conversion screen naming the last name alone, and more) is listed in `docs/MAINTENANCE.md` §3.2. With the server stopped, run the dry run, then the fill (`--yes` when unattended: without it a non-interactive `--apply` exits 1 and writes nothing):

```bash
os migrate stored-expressions --object crm_lead --field full_name                # dry run: counts the leads
os migrate stored-expressions --object crm_lead --field full_name --apply --yes  # fills them
```

It writes only leads that still have no Full Name, does not change their *Updated At*, writes no Activity or audit entry, and can be rerun. Measured on ObjectStack 19.0.0 with SQLite. A fresh install needs nothing.
