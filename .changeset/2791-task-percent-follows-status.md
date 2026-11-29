---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Tasks: Percent Complete always agrees with the status (#2791).** A project task's **Percent Complete** and a sales task's **Progress (%)** now hold the same rule on every save: a **Completed** task reads 100 and a **Not Started** task reads 0, whichever field the save changes, and in between the figure the owner enters stands. Before, editing only the percentage of a Completed project task (dragging its bar's progress on the Gantt, or an inline edit) stored a Completed task at another figure, and the project's Percent Complete counted that figure. Such a save now goes through and the figure is put back to 100; a save of the percentage alone on a Not Started task is put back to 0, so set a task to In Progress before recording progress on it. Moving a task to Not Started sets it to 0. A sales task reopened from Completed now gives up its 100 the way a project task does (#2768): it goes back to 0 unless the same save gives a new progress, and completing a sales task always sets 100, also when the save gives another figure. The percentage never changes the status. Tasks stored before this release keep their figure until their next save. The project plan manual, the activities manual, the product pages and the field help texts in all four languages state the rule.
