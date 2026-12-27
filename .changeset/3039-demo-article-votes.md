---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Local demo: `pnpm demo:staff` has demo people vote on knowledge articles (#3039).

FROM: Helpful and Not Helpful read 0 on every sample article, so the **Published** knowledge list, sorted by Helpful, had nothing to order by.

TO: the two sales reps, the service agent and the service manager cast ten votes on five published articles with the articles' own Helpful and Not Helpful buttons. Four articles show Helpful votes, up to three, and three show a Not Helpful one. Nobody votes twice on an article. A later run keeps the votes it finds, changed ones included, and casts only the missing ones, so a run that stopped can be finished by running it again.

Nothing changes in the published app: no vote is installed anywhere, and the script runs only against a local demo server.
