---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

AI skills: the Lead Qualification and Expense Filing skills name the actions they may run by the qualified tool name (#2987).

FROM: the two skills claimed their nine action tools in the legacy spelling `action_<action>` (for example `action_convert_lead`, `action_submit_for_reimbursement`). For an action bound to an object, that spelling names every action of that name on any object, and ObjectStack ADR-0109 (amendment A11) stops resolving it in a package skill.

TO: each is claimed as `action_<object>__<action>` (for example `action_crm_lead__convert_lead`, `action_crm_expense__submit_for_reimbursement`), the one name the platform derives for that action. The assistant offers the same actions as before; nothing changes for users, and the actions' own names, buttons and flows are unchanged. The AI Copilot skills page names the two Lead Qualification tools by the new spelling.
