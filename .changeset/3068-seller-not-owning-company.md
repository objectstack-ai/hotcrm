---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Group of companies: a list of the documents whose seller is not the company they belong to, and the billing hand-offs name the companies (#3068).

**The list.** Quotes, orders, contracts, invoice requests and invoices each have the view **Seller Is Not the Owning Company**, newest first. It shows the records whose **Seller Company** is set and is not their **Owning Company**, and those that name a seller and belong to no company. Once the seller is corrected, the record leaves the list. Everybody sees the records they could open before, and no others; no permission changes. With one company no seller is filled, so the lists are empty.

**The billing hand-offs.** For whoever receives them:

- FROM: payload `"version": 1`, without a word of your own company.
- TO: `"version": 2`. Both events carry `owning_company`, the company the record belongs to; `crm.contract.activated` also carries `seller_company`, the contract's **Seller Company**. Each is an object with `id`, `name`, `legal_name` and `tax_id`, or `null` where there is none. With one company, `owning_company` is that company and `seller_company` is `null`; with no company set up, both are `null`.
- Fields are only added: everything version 1 sent is still there, unchanged. A receiver that accepts only `"version": 1`, or refuses a key it does not know, has to accept the new ones first.
- A hand-off customized in App Studio keeps sending the old content, with `"version": 1`, until you restore the package original and enter the address and the secret again.
