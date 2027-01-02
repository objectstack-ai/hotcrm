# REQ-0018: End a contract with a reason, and an active one with an approval

- **Status**: Triaged
- **Source**: Maintainer (internal). The task list handed over on 2027-01-01, and the roadmap hotlong approved on 2027-01-02.
- **Raised**: 2027-01-01
- **Disposition**: **B standard-enhancement**
- **Traceability**: card hotcrm#3279

## Raw requirement (verbatim)

> 终止合同写原因，生效中的走合同变更单审批：不填原因被拒绝；批准后才终止，驳回后仍生效

## Standard product analysis

Terminate is one click on a Draft, Pending Signature or Activated contract, for a rep too. Changing an active contract's amount goes through a change order with one or two approvals.

## Disposition & rationale

**B, standard.** Ending a contract weighs more than changing its amount, so the weaker control was on the stronger act.

## Product response

A reason is always required. On an active contract Terminate makes a change order of the kind Termination, decided by the same levels; its approval ends the contract. The card holds the full design and its acceptance.

## Acceptance

Approved: Terminated. Rejected: still Activated.
