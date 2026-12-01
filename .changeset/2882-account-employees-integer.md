---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Accounts: Number of Employees takes a whole number only (#2882).** An account's **Employees** could be saved as `1.5` from the data API while the lead it converts from already refuses a fraction. A save from the dialog, an import or the data API now refuses a fraction with the field's own message in the user's language, and `250` is still accepted. Accounts stored before this release keep their value until their next save of that field.
