---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Log a Call, Log a Meeting and Schedule a Meeting refuse a duration outside 1 to 1440 minutes (#2812).** A duration of `-5`, `0`, a fraction or more than a day (1440 minutes) used to be accepted with a success message: the timeline showed "(-5 min)" while the event kept no duration, and `99999999` wrote a meeting ending in the year 2217. Now the dialog answers with an error in the person's language ("Enter the duration as a whole number of minutes from 1 to 1440.") and nothing is written. Leaving the duration empty still logs the activity with no duration, as before. A valid duration is judged once, so the event's duration, its end time and the timeline summary always agree.

Metadata-impact: maintainer — a validation tightened (the three activity actions now refuse a duration they used to accept)
