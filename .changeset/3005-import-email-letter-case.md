---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Importing contacts or leads with the saved mappings **Contact Import (CSV)** and **Lead Import (CSV)**: letter case in the Email column no longer matters (#3005).

FROM: HotCRM stores an address in lower case but matched the file's address as typed. Where the contact held `ada@example.com`, a row with `Ada@Example.com` failed as a duplicate and the contact kept its old values. For a lead, the row created a second lead with the same address.

TO: the row updates the contact or lead that holds the address.

Three cases to know before you import:

- **Two leads already hold the address.** The row is refused until one of them is removed or given another address.
- **Two rows of one file whose addresses differ only in letter case.** Both are refused: keep one.
- **A record still stored with capitals**, from before HotCRM lower-cased addresses, is no longer matched, and the row creates a second record. Before the import, type its address again in lower case and save it. Saving a change to another field does not convert the address.

A second lead that an earlier import created this way stays. HotCRM marked it **Suspected**: review it in the **Suspected Duplicates** tab on **Leads**. An import whose columns you map yourself does not use these two mappings, and still matches the address as typed.
