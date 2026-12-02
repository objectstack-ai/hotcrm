---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Docs: how a Chinese user gets Chinese demo data, as measured (#2824).** The README, the Developers page and the in-app Go-Live Checklist now say that a local first start always loads the English demo data, whatever the language, until the platform can be told which language to seed (objectstack#39021). They also say what was measured on 19.0.0-next.3. Changing the organization's language and restarting loads nothing new. Reloading the sample data over the English demo adds the Chinese records beside the English ones and refuses the Chinese product catalogue, so Chinese deals and quotes come without line items. The clean path is to set the organization's Default language to Simplified Chinese before the first load. No metadata changes.
