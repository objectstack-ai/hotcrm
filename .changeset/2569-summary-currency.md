---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Totals of amounts show the currency, and Budget Used % and Gross Margin % read as percentages (#2569).** A total that adds up amounts used to read as a bare number beside the amounts it adds up: a timesheet's Total Cost `2,400.00` beside its entry's `¥2,400.00`, a billing milestone's Received beside its Planned Amount. Each such total now says it is money in your organization's default currency and reads `¥2,400.00`: on a project, Expense Cost and Billable Expenses; on a timesheet, Total Cost and Amount to Bill; on a project budget, its totals; on an expense report, its totals; on a billing milestone and an invoice, what was received or paid; on an order, a contract and an account, Planned, Invoiced, Received, Order Amount and Child Account Revenue. Hours and counts stay plain numbers. On a project, **Budget Used %** and **Gross Margin %** now read `14.5%` instead of `14.5`; Gross Margin % shows the figure alone, with no progress bar. Through the data API and in exports the two percentages are now fractions (`0.145` for 14.5%), not percentage points: an integration that reads them multiplies by 100 to get the old figure. Budget Status and its notices are unchanged. Still without the currency, because the platform cannot yet mark them, are a project's Approved Budget, Labor Cost and Billable Labor, an expense request's Reported Amount (each a total of totals), and the Approved Budget and cost amounts on the Projects Overview dashboard.

Metadata-impact: maintainer — existing fields changed: 25 roll-up summaries declare the tenant currency, and two project formulas change from numbers in percentage points to percent fractions (formulas, nothing stored; the value the API returns changes scale)
