---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Converting a lead proposes the opportunity name in your own language. The name is still "company – need type", but the need type was always the English label, so a deal converted in a Chinese organization was named "… – New Implementation". It now reads "… – 新建实施", and follows Japanese and Spanish the same way: your own language when the app is set to one, else the organization's Language setting. A lead with no need type still gets the conversion date, and a name you type is kept (#3043).

New field on `crm_lead`: `need_type_label`, a hidden formula that reads Need Type as its label in the reader's language. It stores nothing, and forms, record pages, lists and the import template do not show it.
