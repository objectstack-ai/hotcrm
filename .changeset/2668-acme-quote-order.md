---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Demo data: the accepted quote is now the Source Quote of its order (#2668).** In the sample data, the accepted quote *Acme Annual Renewal 2025 Quote* and the completed order *Acme Annual Renewal 2025 Order* were not linked. The order's **Source Quote** was empty, and the quote's **Orders** tab was empty too. The order now names the quote as its Source Quote, and the quote's Orders tab lists the order. The Simplified Chinese sample data links the same pair (艾克美 2025 年度续约报价 → 艾克美 2025 年度续约订单). The link is written by the quote module, so with that module disabled the order is seeded as before, without the field. No other order changes, and no order is added.

Metadata-impact: reviewer
