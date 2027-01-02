---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Importing contacts or leads with the saved mappings **Contact Import (CSV)** and **Lead Import (CSV)**: letter case in the Email column no longer matters (#3005).

FROM: HotCRM stores an address in lower case but matched the file's address as typed. Where the contact held `ada@example.com`, a row with `Ada@Example.com` failed as a duplicate and the contact kept its old values. For a lead, the row created a second lead with the same address.

TO: the row updates the contact or lead that holds the address. Nothing else about the match changes.

A second lead that an earlier import created this way stays. HotCRM marked it **Suspected**: review it in the **Suspected Duplicates** tab on **Leads**. An import whose columns you map yourself does not use these two mappings, and still matches the address as typed.
