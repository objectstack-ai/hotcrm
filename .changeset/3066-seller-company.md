---
"hotcrm": minor
---

Quotes, orders, contracts, invoice requests and invoices carry the company that sells, and the printed quote and contract name it (#3066).

- **The printed quote and contract name the seller.** FROM: both printed the fixed text "HotCRM", and the contract's signature block read "For HotCRM". TO: the header prints the company's legal name and tax number, and the signature block prints its name under "For the seller". They are read from the company's record in **Setup → Users & Organization → Business Units** (Legal Name, Tax Number). A company with no legal name prints its unit's name, one with no tax number prints no tax line, and an organization with no company unit prints the organization's name.
- **Seller Company, in a group of companies.** A quote, order, contract, invoice request or invoice whose company stands below a group's top unit shows **Seller Company** (「卖方公司」). It is filled with the company the record belongs to and can be changed, not emptied; on a contract it can be changed while the contract is a Draft. An invoice request takes the seller of its order, else of its contract, and an invoice takes the seller of its invoice request, else of its order or contract; both can be changed there.
- **With one company, or none, nothing is asked and no form changes.** Only the printed name does.
- **The signature keeps the seller.** The save that moves a quote to Accepted or a contract to Activated copies the seller's legal name and tax number onto it, so a company renamed later prints its old name on what it signed.
- **Access is unchanged.** Seller Company does not decide who sees or edits a record.

**Upgrade note.** Enter each company's Legal Name and Tax Number in Setup before printing: until then a document prints the unit's name. Existing records of a group are filled on a person's next save; until then they print the company they belong to. A quote accepted or a contract activated before this release has no copy of its seller, so it prints the company's present name and tax number.
