---
"hotcrm": patch
---

Clause-②: no
Metadata-protocol: none

**Contracts: the contract form "Framework Contract" is now called "Multi-Order Contract" (#2916).** A contract that carries several orders is not only a long-term framework agreement — batched deliveries and project contracts ordered by phase use it too — and the old name made people skip it where it fits.

- FROM "Framework Contract" TO "Multi-Order Contract" in the Contract Form picker, its help and the refusal that names the choosable forms; zh-CN 「框架合同」 → 「多订单合同」, ja-JP 「基本契約」 → 「複数受注契約」, es-ES "Contrato Marco" → "Contrato Multipedido".
- The help under the picker now says what the form means: one contract can carry several orders, and the contract value is the cap (zh-CN 「一份合同下可挂多张订单，合同金额为上限」).
- The quota warnings on an order use the new name in zh-CN, ja-JP and es-ES.
- The in-app manuals and the product docs use the new name.
- Display text only: the stored value stays `framework`, so existing contracts, imports, exports and API callers are unchanged and nothing is migrated.
