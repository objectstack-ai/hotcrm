---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

A lead no longer needs an email: an email, a phone or a mobile is enough (#3275).

- **Saving.** Fill in one of Email, Phone and Mobile. With all three empty the lead is refused, with one sentence that names the three, on the form, the public web form, an import and the API. An edit cannot empty the last one.
- **The public web form** has a new Mobile field, and its Email is no longer required.
- **Converting** a lead without an email always creates a new contact, without an email too, and the conversion screen says so. An existing contact without an email is never picked up.
- **Importing.** Leads are still matched by Email. A row without one creates a new lead every time, so importing the same file twice creates it twice. Keep the Email column in the file even when it is empty.
- **What a lead without an email does not get:** the score's star for a company email address, and the suspected-duplicate check, which compares email addresses. **Enroll Members** on a campaign skips it and counts it; **Add to Campaign** adds it.
- **Integrations** that read leads must accept an empty `email`. A lead sent with none of the three is still refused with 400 `VALIDATION_FAILED`, now with the new sentence.

**Upgrading.** A managed install needs nothing. On a self-run server, stop the server, run `os migrate plan`, then `os migrate apply --yes`: until then the database still refuses a lead without an email. No lead is changed or lost.
