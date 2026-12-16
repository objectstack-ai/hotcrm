---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

Campaign members: the "already a member" refusal writes a lead's name the way the rest of the app does (#3008).

- FROM: adding a lead to a campaign it is already on was refused with the lead's name composed as given name, space, family name, so a lead 姓「张」名「伟」 read "伟 张 is already a member of …" (「伟 张 已是 … 的成员。」).
- TO: the refusal reads the lead's stored full name (姓名), as the contact's refusal already did: "张伟 is already a member of …" in every UI language; a lead named Mira Costa still reads Mira Costa, and a lead with one name part reads that part. A lead saved before the upgrade whose full name is not yet filled reads its name parts in the same order, a Chinese, Japanese or Korean family name first with no space.
