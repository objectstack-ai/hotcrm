---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

**Contracts: a new list view, "Ended, to follow up" (#3259).** It lists the contracts that ended in the last 90 days and may need a renewal or a close-out: status Activated or Expired, End Date before today and no more than 90 days ago, the most recent first, with name, number, account, status, value, End Date, Auto Renewal and owner. Expired contracts are included because, where scheduled work runs, the nightly sweep marks an ended contract Expired, so a list of ended contracts still Activated would be empty on most installs. Terminated contracts are not listed. It is not a "handled" mark: a contract leaves the list 90 days after its End Date, or when its End Date changes.
