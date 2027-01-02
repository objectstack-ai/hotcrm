---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Accounts (#3281): **Customer Since**, the day an account first became a customer.

- HotCRM fills it in when the account's type becomes Customer: a deal is won, a contract is activated, or a person changes the type. The day is the one in your organization's time zone.
- It is filled once. A second sale does not move it, and neither does Former Customer and back to Customer.
- **After the upgrade, the customers you already have stay empty, also when they buy again**: the day of their next sale would be the wrong day. A sales manager or an administrator can fill the date in, by hand or with an import.
- Sales managers and administrators can change it. Sales reps and directors, and everyone with a marketing, service or finance role, read it: an edit, an API write or an import row in which they set the date is refused. A user with only the default CRM User set and no role can change it on accounts they own.
- You can add it as a column to any list of accounts, and group accounts by month of Customer Since in a report.
- The Account Import (CSV) mapping and its template have a **Customer Since** column. **A new account imported as a Customer without a date takes the day of the import**, so fill the column for customers you already had. A blank cell never changes an account that already exists.
- The label is in English, Simplified Chinese, Japanese and Spanish. The user docs and the in-app pages explain it.
