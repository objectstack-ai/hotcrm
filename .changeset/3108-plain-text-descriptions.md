---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Leads and cases: **Description** is plain multi-line text (#3108).

- **The public forms show a plain text box.** FROM: a visitor on Contact Us (`/forms/contact-us`) and Contact Support (`/forms/support`) saw a formatting toolbar and a Visual / Source switch above the message. TO: a plain box.
- **Staff read what was typed.** Line breaks, a line that starts with `#` or `-`, and pasted HTML or log text show exactly as written on the lead and the case.
- **Description is no longer a tab.** FROM: the first tab, which a phone opened on. TO: on a lead, the first field of the Qualification section; on a case, in Case Information. Both sections are open from the start.
  - On a computer, a lead's Description stands below the name, company and contact details, so a lead with many of them filled in, or a small window, needs a scroll to reach it.
  - On a phone, a lead opens on Notes and a case on Internal Notes, even when those are empty. Tap **Details** to read the Description; on a lead, then scroll down.
- **Formatting is gone from these two fields.** Staff can no longer make text bold or add lists, tables or code blocks in the Description of a lead or a case. Notes on a lead, and Internal Notes and Resolution on a case, keep their editor.
- **Stored text is not changed.** A Description written with formatting before this release now shows its marks, such as `**bold**`, and an earlier form submission can show backslashes. Edit the text to remove them.
- The two demo cases whose descriptions used bold marks are plain text in a new installation. An installed demo keeps its rows.
