---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Sales (#3206): a large opportunity is sent for approval with a **Submit for Approval** button, and is not locked while it waits.

- FROM: saving an open opportunity of 100,000 or more sent it to the Large Deal Approval at once, and both approval steps locked it, so a rep adding products could no longer edit it. TO: reaching the line sends nothing. The opportunity's page shows **Submit for Approval** (with a sentence saying approval is needed before its quote is submitted), the rep presses it at any open stage and confirms the amount, and the deal stays editable while the request is pending. Saving never sends it, after a rejection or a recall as well.
- What is approved is the amount at submission: the deal records it as **Approval Amount** and the person as **Submitted By**, and on approval **Approved Amount** is that amount, whatever the deal was changed to while pending. The tiers are judged on it (Sales Manager; above 500,000 the Sales Director as well). A Sales Manager's own deal goes to their direct manager first, and the director step is skipped when a Sales Director approved the first level. Nobody approves their own request.
- Until it is approved, a deal of 100,000 or more cannot move to Proposal or Negotiation (a deal already there keeps its stage) or be Closed Won, and its quotes stay drafts: Generate Quote no longer moves the stage, and a quote cannot be submitted for review or marked Presented. Closing it Lost needs no approval. When it is approved and already has a quote, it moves to Proposal.
- An approved deal raised above its Approved Amount is no longer sent back automatically: it is worked as approved, and closing it won by hand is refused (a quote above the Approved Amount is approved on the quote instead, #3207), with "The opportunity's Amount is above its Approved Amount. Submit it for approval again.", until it is submitted and approved again.
- Every "save the opportunity to send it for approval" sentence is gone from the messages, in English, Simplified Chinese, Japanese and Spanish; the new messages use the card's wording in all four.
- Existing data: a request already pending when this release is installed finishes on the steps it was opened with, keeps the lock it was opened with until it is decided, and its result stands. Approved deals keep their approval and Approved Amount. A rejected deal is resubmitted with the button. A large deal already at Proposal or Negotiation and not approved keeps its stage. Who can see or change what is unchanged.
- `pnpm demo:staff` presses Submit for Approval on the two seeded large open deals, as the dev admin, after handing them over.
- The user docs and the in-app Sales manuals say so in every language.
