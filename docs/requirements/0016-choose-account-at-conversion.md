# REQ-0016: Choose the account when converting a lead

- **Status**: Triaged
- **Source**: Maintainer (internal). The task list handed over on 2027-01-01, and the roadmap hotlong approved on 2027-01-02.
- **Raised**: 2027-01-01
- **Disposition**: **B standard-enhancement**
- **Traceability**: card hotcrm#3277

## Raw requirement (verbatim)

> 转化时自己选客户：系统推荐一家，销售改选另一家，联系人建在后者下面

## Standard product analysis

`lead_conversion` joins the account whose normalized name equals the lead's company, or makes a new one. The rep is told and cannot change it. An existing account gets none of the lead's facts.

## Disposition & rationale

**B, standard.** A company name typed on a form rarely equals the name in the system. Dynamics 365 and Salesforce both let the seller choose.

## Product response

The screen offers the match as a recommendation in an Account lookup. Empty makes a new account. Only blank fields of an existing account are filled, and only when the rep may edit it. The card holds the full design and its acceptance.

## Acceptance

The system recommends A, the rep picks B, and contact and deal are under B.
