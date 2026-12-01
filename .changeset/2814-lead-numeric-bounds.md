---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Leads: amounts, head counts and scores that cannot exist are refused (#2814).** A lead's **Estimated Amount**, **Annual Revenue** and **Number of Employees** can no longer be saved below zero, **Number of Employees** takes a whole number only, and **Lead Score** stays inside its 0 to 5 scale. Before, the edit dialog answered "Updated" to `-100`, `-5` or `-1.5`, the data API stored a Lead Score of `-1`, and the record page showed it as "-1 / 5"; the wrong figures then flowed into the pipeline board's revenue sums and were only refused at conversion. Now a save from the dialog or the data API refuses such a value with the field's own message in the user's language, the same floor the account already holds for its Annual Revenue and Employees. Automatic lead scoring is unchanged: it always scores 1 to 5. Leads stored before this release keep their values until their next save of that field.
