---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Opportunities: Probability (%) is shown read-only (#2815).** An opportunity's **Probability (%)** has always been set from its stage on every save, so a value a rep dragged on the Edit dialog's slider was replaced the moment the save landed, while the dialog reported success. The field is now shown on the record and offered on no console editing surface (the New and Edit dialogs, inline edit), so nobody is offered an input whose value is thrown away. To change a deal's probability, move it to the stage that fits. Stored values, expected revenue and the forecast figures are unchanged. The Opportunities and Pipeline Management pages no longer say the probability can be overridden by hand. A write through the data API that names `probability` still stores the stage's value, as before.

Metadata-impact: reviewer
