---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Local demo: `pnpm demo:staff` now fills the Expenses app with work in progress (#3038).

FROM: after `pnpm demo:staff`, every list in the Expenses app was empty for every demo person, and nobody had a manager, so the approval by a manager could not be shown.

TO: the two sales reps have the sales manager as their manager. The script files expenses, expense reports and travel requests as the demo people and sends them through the real approvals: three draft expenses, one report and one trip waiting for the sales manager, a report over the finance line waiting for the finance controller, two approved reports in **Reports to Pay** (one against an approved trip, one on the Wayne project), one report paid, and one rejected with Review Notes. A later run writes nothing it finds. The run fails when one of these lists is empty, including one emptied by using the demo: `pnpm demo:reset` gives a fresh set.

Nothing changes in the published app: no expense, report or travel request is installed anywhere, and the script runs only against a local demo server.
