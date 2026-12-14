---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Contacts: Email is optional (#2683). Leads and contacts: First Name (名字) and Last Name (姓氏) are both optional, and at least one is required (#2684).

- **A contact saves without an email address.** FROM: New Contact refused to save until Email was filled ("Email is required" · 「邮箱不能为空」). TO: a contact saves with a name and an account, and any number of contacts can have no email. An address you do enter is still unique within your organization (a second contact with it is refused as before), and a blank address is stored as no value (NULL), never as an empty string.
- **Send Email says when there is no address.** FROM: on a contact without an email, Send Email failed with the mail service's own technical message. TO: it answers "This contact has no email address, so nothing was sent. Add an email address to the contact, then send the email." in the user's language (en, zh-CN, es-ES, ja-JP), and nothing is queued or logged.
- **Import.** A contact row with a blank *Email* is created; it is matched to no existing contact, so running the same file again creates it again.
- **Either name field can hold the whole name.** FROM: a lead and a contact each required both First Name and Last Name ("First Name is required"), so a Chinese name had to be split into 姓 and 名. TO: both are optional and one of them is required, like an iPhone contact: 姓氏 「张伟」 alone, or 名字 「张伟」 alone, saves, and the name (姓名), the lead's title, the conversion's contact and the notifications all read 「张伟」. A record with both empty is refused with "Enter a first name or a last name. Either one can hold the whole name." in the user's language (「请填写姓氏或名字，至少填一项。完整姓名填在任意一项里都可以。」 in zh-CN; es-ES and ja-JP too). A lead still requires Company and a contact still requires Account. The public web-to-lead form (/forms/contact-us) follows the same rule, and the import guide and the import manual say so.

**Upgrade note — self-run servers.** `crm_contact.email`, and `first_name` and `last_name` on `crm_contact` and `crm_lead`, now declare `storage: { notNull: false }` (an explicit `false`: the platform's managed upgrade relaxes a column only on that value; with the key simply dropped, only `os migrate apply` would). A managed install or upgrade of the package relaxes the existing NOT NULL columns itself. A self-run server does not relax them at boot: it logs one `[schema-drift] …: the column is NOT NULL but the metadata declares storage: { notNull: false }` line per column and keeps refusing a contact without an email, or a lead or contact with one name part, as *required*, until the operator runs, with the server stopped, `os migrate plan` (it lists the five columns, `~ crm_contact.email [relax_not_null]` and the four name columns, under *Needs confirmation*) and then `os migrate apply --yes`. Relaxing loses no data; `docs/MAINTENANCE.md` §3.2 has the step. Measured on ObjectStack 19.0.0 with SQLite. A fresh install needs nothing.
