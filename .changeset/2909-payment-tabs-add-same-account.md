---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Orders and payment plans: Add on the Payments tab lists only that account's payments (#2909).** On an order's page and on a payment plan's page, **Add** on the **Payments** tab listed every account's payments that named no order (or no plan step), so finance saw other customers' payments and could pick one that saving then refused. Both lists now show only the payments of the page's account that are not yet linked. **New** on those tabs still opens with the order or the plan step and its account filled in, and saves the payment linked. On a payment's own form, **Order** and **Payment Plan** now offer only the chosen **Account**'s orders and plan steps, so the account is chosen first; picking a contract still fills the account in. Nothing about saving changes: an order or a plan step of another account is still refused. The Order to Cash product pages (en, zh-Hans, zh-Hant) say so.

Metadata-impact: reviewer
