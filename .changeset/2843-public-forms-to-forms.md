---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**The public Web-to-Lead and Web-to-Case forms are `form` items now (#2843, ADR-0159).** Nothing changes for a visitor or an administrator: both forms keep their names (`crm_lead.web_to_lead`, `crm_case.web_to_case`), their public addresses (`/forms/contact-us`, `/forms/support`), their fields and their headings in all four languages, so a share link already handed out keeps working, and both stay in Setup's list of public forms with their on/off switch. What moved is where they are authored: they were `formViews` entries on the lead and case views, a shape ObjectStack 19 final refuses, and are now `defineForm` items registered under `forms:` (`src/sales/forms/lead.form.ts`, `src/service/forms/case.form.ts`). Their headings are translated under `forms.<name>.title` instead of the views' `_views.<key>.title`; their section copy stays on each object's `_sections`. `engines.protocol` stays `^19.0.0-next.2`: staging and production run framework `8a7e65b4`, which serves `form` items.

Metadata-impact: reviewer
