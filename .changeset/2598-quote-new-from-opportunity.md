---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Quotes: New from an opportunity's Related tab opens with the deal, its account and its primary contact (#2598).** On an opportunity's **Related** tab, **New** on the quotes list used to open a blank form: Account and Opportunity had to be picked again, and the Opportunity picker said "Select Account first". On the pinned `@objectstack/*` 19.0.0-next.3 the console fills the deal and its account, and the quote's Opportunity field now declares that picking a deal, or opening the form with one, also fills an empty **Contact** with the deal's **Primary Contact**, as **Generate Quote** does. A contact already chosen is kept. In the Opportunity picker, **+ New** opens the new opportunity with the quote's account filled in. The Quotes product page says so.

Metadata-impact: reviewer
