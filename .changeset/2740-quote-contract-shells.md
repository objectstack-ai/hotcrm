---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Quotes and contracts open on the standard record page with no page of their own; Print Quote and Print Contract are unchanged (#2740).**

FROM → TO:

- **Quote and contract.** FROM two empty pages, **Quote Detail** and **Contract Detail**, that HotCRM declared as each object's default record page. They drew the standard layout and existed only so that a quote or a contract would not open on its print document. TO no page of their own, like leads, accounts, opportunities, cases and projects: ObjectStack 19 never opens a print document as an object's record page, so the standard page opens without them. What you see on a quote or a contract (title, key facts, status path, Details, Related and Attachments tabs, discussion) is the same as before.
- **Print Quote and Print Contract.** Unchanged: they print the **Quote Document** and the **Contract Document** and file the PDF in the record's **Attachments**.
- A bookmark of the old address of either empty page (`…/record/ID/page/` followed by the page name) no longer opens it. The record's own address opens the standard page as before.

Nothing in the data or the permissions changes, and no setup is needed. With this change, HotCRM's only authored pages are the two print documents.
