---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

The printed contract no longer states a value of 0.00 or a renewal nobody agreed (#3123).

- **An Other contract without a value prints no value section.** FROM: an NDA printed Contract Value 0.00 and Payment Terms Net 30, both filled in by default. TO: neither is printed. An Other contract that has a value prints as before.
- **A framework agreement without a ceiling prints no Contract Value 0.00.** Its Billing Frequency, Payment Terms and Billing Address print under the heading Billing.
- **Auto Renewal is no longer printed, on any contract.** It opens a renewal deal for the seller; it does not extend the contract. Renewal terms agreed with the customer go in **Special Terms**, which is printed.
