---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Contacts: Email is optional (#2683).

- **A contact saves without an email address.** FROM: New Contact refused to save until Email was filled ("Email is required" · 「邮箱不能为空」). TO: a contact saves with a name and an account, and any number of contacts can have no email. An address you do enter is still unique within your organization (a second contact with it is refused as before), and a blank address is stored as no value (NULL), never as an empty string.
- **Send Email says when there is no address.** FROM: on a contact without an email, Send Email failed with the mail service's own technical message. TO: it answers "This contact has no email address, so nothing was sent. Add an email address to the contact, then send the email." in the user's language (en, zh-CN, es-ES, ja-JP), and nothing is queued or logged.
- **Import.** A contact row with a blank *Email* is created; it is matched to no existing contact, so running the same file again creates it again.

**Upgrade note — self-run servers.** `crm_contact.email` now declares `storage: { notNull: false }` (an explicit `false`: the platform's managed upgrade relaxes a column only on that value; with the key simply dropped, only `os migrate apply` would). A managed install or upgrade of the package relaxes the existing NOT NULL column itself. A self-run server does not relax it at boot: it logs a `[schema-drift] crm_contact.email: the column is NOT NULL but the metadata declares storage: { notNull: false }` line and keeps refusing a contact without an email until the operator runs, with the server stopped, `os migrate plan` (it lists `~ crm_contact.email [relax_not_null]` under *Needs confirmation*) and then `os migrate apply --yes`. Measured on ObjectStack 19.0.0 with SQLite. A fresh install needs nothing.
