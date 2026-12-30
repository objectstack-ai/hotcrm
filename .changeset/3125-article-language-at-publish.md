---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Knowledge articles: the author chooses the language, and publishing needs one (#3125).

- **No language is preset on a new article.** FROM: a new or imported article that named no language was filed as English. TO: **Language** starts empty, and a draft may stay without one.
- **An article cannot be published without a language.** FROM: any article could be published. TO: the save that publishes it is refused with "Language is required", shown on the Language field. An import row or an API write that is **Published** and names no language is refused the same way; the other rows of the import are not affected. If you import published articles, add a Language column.
- **Existing articles are not changed.** They keep the language they have, and one already published without a language can still be edited.
