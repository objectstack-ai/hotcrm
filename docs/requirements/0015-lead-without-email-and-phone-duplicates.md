# REQ-0015: Leads without an email, and duplicates found by phone

- **Status**: Triaged
- **Source**: Maintainer (internal). The task list handed over on 2027-01-01, and the roadmap hotlong approved on 2027-01-02.
- **Raised**: 2027-01-01
- **Disposition**: **B standard-enhancement**
- **Traceability**: cards hotcrm#3275, hotcrm#3276

## Raw requirement (verbatim)

> 线索不再必须填邮箱：只填手机能保存；邮箱、电话、手机都空被拒绝
>
> 按电话查重复线索：+86 138 0000 1234 和 13800001234 提示重复

## Standard product analysis

A lead requires an email (`crm_lead.email`, rule `email_required`), and the intake duplicate check compares the email only. A rep who has a mobile number and nothing else types a false address, and two leads for one phone number are never linked.

## Disposition & rationale

**B, standard.** In China the mobile number is the contact detail most leads arrive with. Every customer who sells by phone or at fairs needs it.

## Product response

At least one of Email, Phone and Mobile is required. Phone and Mobile get a normalized match key on leads and contacts. A mobile number matches by itself, a landline only with the same name, because a switchboard is shared. A match is a suspicion, never a refusal. The card holds the full design and its acceptance.

## Acceptance

Only a mobile saves; all three empty is refused. +86 138 0000 1234 and 13800001234 are flagged.
