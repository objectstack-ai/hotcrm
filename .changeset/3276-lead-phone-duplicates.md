---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

A new lead is also checked for duplicates by phone number, not only by email (#3276).

- **What matches.** The email decides first, as before. When it matches nothing, **Phone** and **Mobile** of the new lead are compared with both on contacts, then on open leads. A mainland China mobile number matches by itself: `+86 138 0000 1234` and `13800001234` are one number. Any other number, such as a switchboard, matches only when the person's name is the same too. `010-12345678` and `+86 10 1234 5678` are one number, and an extension is left out. Write one number per field, with its area code.
- **Other countries.** A number with its country code, such as `+1 310 555 1234`, is never taken for a mainland one. Without the `+1`, HotCRM cannot tell the two apart.
- **What you see.** The lead is saved as before, with **Duplicate Status** Suspected and a link to the oldest match. The new **Matched By** says whether the email address or the phone number is the same, on the lead, in **Suspected Duplicates** and on the conversion screen. Nothing is refused, and a status a person set is not changed. As with email, the link can name a record the reader cannot open: they learn that it exists and what matched, not whose it is. A web visitor is told nothing.
- **Importing.** A row still finds the lead it updates by Email only. A row that creates a lead is checked by phone like any other.

**Older records are compared after an hourly fill.** Contacts and open leads saved before this release are not found by phone at first. The new flow **Prepare Older Phone Numbers for the Duplicate Check** is switched on and makes them ready, at most 5,000 of each kind an hour: with 20,000 contacts, allow four hours or more after the update. It changes no phone number and nobody gets a notice, but the **Updated At** of those records moves and each gets up to two new entries in its history, one for **Phone** and one for **Mobile**. Leads that already exist are not marked afterwards. The fill never runs under the `isolated` tenancy posture, nor where scheduled work is off, on a Free hosted environment for example. There, an older record is compared once its number is saved again.

**Upgrading.** A managed install needs nothing. On a self-run server, stop the server, run `os migrate plan`, then `os migrate apply --yes`: it adds four hidden columns, **Matched By** and four indexes. No record is lost.
