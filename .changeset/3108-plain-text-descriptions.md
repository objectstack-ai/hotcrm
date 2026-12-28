---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Leads and cases: **Description** is plain multi-line text (#3108).

- **The public forms show a plain text box.** FROM: a visitor on Contact Us (`/forms/contact-us`) and Contact Support (`/forms/support`) saw a formatting toolbar and a Visual / Source switch above the message. TO: a plain box.
- **Staff read what was typed.** Line breaks, a line that starts with `#` or `-`, and pasted HTML or log text show exactly as written on the lead and the case.
- **On a lead, Description is in the Qualification section**, which is open from the start. FROM: a tab of its own. On a case it is in Case Information, also open. Both are no longer tabs.
- **Formatting is gone from these two fields.** Staff can no longer make text bold or add lists, tables or code blocks in the Description of a lead or a case. Notes on a lead, and Internal Notes and Resolution on a case, keep their editor.
- **Stored text is not changed.** A Description written with formatting before this release now shows its marks, such as `**bold**`, and an earlier form submission can show backslashes. Edit the text to remove them.
- The two demo cases whose descriptions used bold marks are plain text in a new installation. An installed demo keeps its rows.
