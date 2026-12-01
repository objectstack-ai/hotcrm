---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Opportunities: Probability (%) follows the stage and cannot be set by hand (#2815).** An opportunity's **Probability (%)** has always been set from its stage on every save, so a value a rep dragged on the Edit dialog's slider was replaced the moment the save landed, while the dialog reported success, and an API write naming another value answered 200 and was overwritten the same way. The field is now shown on the record and offered on no console editing surface (the New and Edit dialogs, inline edit), and a user's write through the data API that sends a probability other than the stage's is refused with 400 `VALIDATION_FAILED` and a sentence saying to leave it out or move the stage, on update and on create. A write that sends the stage's own value, or leaves the key out, saves as before; so do Clone, Convert Lead, the sample data and an import whose Probability cell is blank. An explicit `null` is a different value and is refused like any other; so is an import row carrying another value. The field no longer declares a default of 10: a new deal takes its stage's value. To change a deal's probability, move it to the stage that fits. Stored values, expected revenue and the forecast figures are unchanged. The Opportunities, Pipeline Management and Setup pages and the in-app Opportunities guide say so; the in-app guide no longer says every new deal starts at 10%.

Metadata-impact: maintainer — a hook changed: a user write naming a probability other than the stage's is now refused
