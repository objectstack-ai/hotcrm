---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

A lead no longer needs an email: an email, a phone or a mobile is enough (#3275).

- **Saving.** Fill in one of Email, Phone and Mobile. Without an email, the phone or the mobile needs at least 7 digits, so "n/a" is not enough. Otherwise the lead is refused, with one message that names the three, on the form, the public web form, an import and the API. An edit cannot empty the last one.
- **The public web form** has a new Mobile field, and its Email is no longer required.
- **Converting** a lead without an email always creates a new contact, without an email too, and the conversion screen says so. An existing contact without an email is never picked up.
- **Importing.** Leads are still matched by Email. A row without one creates a new lead every time, so importing the same file twice creates it twice. Keep the Email column in the file even when it is empty.
- **What a lead without an email does not get:** the score's star for a company email address, and the suspected-duplicate check, which compares email addresses. **Enroll Members** on a campaign skips it and counts it; **Add to Campaign** adds it.
- **Integrations** that read leads must accept an empty `email`. A lead sent with none of the three is still refused with 400 `VALIDATION_FAILED`, but the answer no longer names the field `email`. FROM: an entry in `fields` with `"field": "email"` and `"code": "required"`. TO: a rule on the whole record, `"field": "_record"` and `"code": "rule_violation"`.

**Upgrading.** A managed install needs nothing. On a self-run server, stop the server, run `os migrate plan`, then `os migrate apply --yes`: until then the database still refuses a lead without an email. No lead is changed or lost.
