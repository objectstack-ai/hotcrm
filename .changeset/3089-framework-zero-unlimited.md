---
"hotcrm": minor
---

**A framework agreement with a Contract Value of 0 has no ceiling.** FROM: 0 was read as a ceiling of 0, so every order placed under such an agreement warned that it took the agreement over its value, and Remaining Quota went below zero by the whole Order Amount. TO: no order under a 0-value framework agreement warns, Order Amount still adds up its confirmed and completed orders, and Remaining Quota is empty, meaning no limit. Once a total is agreed, set it through Change: Remaining Quota then counts down from it and the overage warning applies as before (#3089).

The help on Contract Value, Contract Form and Remaining Quota says so in every language, and the user manuals describe it. Remaining Quota shows empty rather than the word "Unlimited" / 「不限」: it is a currency figure, and on this platform version a currency field has no text to show in place of a number.
