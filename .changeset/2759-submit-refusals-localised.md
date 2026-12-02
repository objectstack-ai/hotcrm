---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Expenses: Submit for Reimbursement and Submit for a Trip explain a refusal in your language (#2759).** Before, when either action refused, a Chinese, Japanese or Spanish user read every reason in English: that no expense was selected, that an expense is already on a report or already approved, that the travel request is not yours, cancelled, closed or not approved yet, that a selected expense is not yours, and that nothing was submitted. Now each reason is shown in the language you use, one per line, still naming each expense and the travel request, and the last line still says nothing was submitted. The same holds when a report is refused by its project after the click (a locked, closed or cancelled project): each refused report, how many others were submitted, and where the refused ones wait are now in your language.

English users read the same sentences as before, now one per line, with one change: when a report is refused by its project, the last line reads "A report that was not submitted stays in Draft in My Reports, with its expenses on it." For an integration reading the answer, that case is now a `409 CONFLICT` (it was `400 VALIDATION_FAILED`), because some reports were written and may have been submitted; a refusal of the selection itself, where nothing is written, stays `400 VALIDATION_FAILED`. Nothing changes about which expenses can be submitted. No setup is needed.
