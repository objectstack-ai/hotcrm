---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Leads: new-lead routing and the lead score read the lead more accurately (#3257).

- **Routing.** A lead that arrives without an owner goes to the sales rep with the fewest **open** leads. FROM: every unconverted lead counted, so a rep who marked many leads Unqualified got fewer new ones. TO: a lead counts only while it is neither converted nor Unqualified.
- **Company email point.** FROM: an address ending in gmail, yahoo, hotmail, outlook, qq or 163 `.com` was personal, so 126.com and sina.cn earned the point and `someone@techqq.com` did not. TO: the whole domain after the last `@` is compared with one list of personal mailboxes, including the common Chinese ones and the country domains of Yahoo, Hotmail, Outlook, Live and GMX. Sub-domains of a listed mailbox (for example `mail.163.com`) are not on the list, so they now count as company email.

Scores already saved are not recomputed; the rule applies to leads created from this version on.
