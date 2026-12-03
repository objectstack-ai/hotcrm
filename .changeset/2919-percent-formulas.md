---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Marketing and Sales: Response Rate %, ROI % and Attainment % now read as percentages (#2919).** A campaign's Response Rate % and ROI %, and a forecast's Attainment %, used to show a bare number (`41.67`, `400.00`, `106.07`); they now show it with a percent sign (`41.67%`, `400.00%`, `106.07%`), like a project's Budget Used % and Gross Margin %. The number itself does not change: the API, an export and a filter still read `41.67`, in percentage points. Response Rate % and ROI % are drawn as plain rates; Attainment % keeps its progress bar toward the quota. No setup is needed.
