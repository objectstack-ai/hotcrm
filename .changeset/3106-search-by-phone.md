---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Search finds a contact, a lead or an account by phone number (#3106).

- FROM: typing a phone number into the search box, a list search or a lookup picker found nothing, because the numbers were not among the fields search reads. TO: a contact and a lead are found by **Phone** or **Mobile**, and an account by **Phone**. Search by name, email and company answers as before.
- The number is matched as it is saved on the record. The last four digits, or the digits in groups separated by spaces, are the easiest to type. Digits in one run find only a number saved in one run. The user manual (*Finding a record*) and the Search & Navigation page say which spellings work.
- Search still shows only the records a person can already open.
