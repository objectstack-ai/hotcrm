---
"hotcrm": minor
---

Clause-②: no
Metadata-protocol: none

Quotes, orders, contracts, invoice requests and invoices carry the company that sells, and the printed quote and contract name it (#3066).

- **The printed quote and contract name the seller.** FROM: both printed the fixed text "HotCRM", and the contract's signature block read "For HotCRM". TO: the header prints the company's legal name and tax number, and the signature block prints its name under "For the seller". They are read from the company's record in **Setup → Users & Organization → Business Units** (Legal Name, Tax Number). A company with no legal name prints its unit's name, one with no tax number prints no tax line, and a document of no company prints the organization's name: every document while there is no company unit, and in a group what people of the head office create, unless from a document of a company, until it is given one.
- **Seller Company, in a group of companies.** A quote, order, contract, invoice request or invoice whose company stands below a group's top unit shows **Seller Company** (「卖方公司」). It is filled with the company the record belongs to and can be changed to any active company of the group, not emptied: on a quote until it is accepted, on a contract while it is a Draft, and on an order while it is a Draft, as its amount and lines. The group's top unit is refused as a seller, and so is a company that was switched off. An invoice request takes the seller of its order, else of its contract, and an invoice takes the seller of its invoice request, else of its order or contract; both can be changed there.
- **With one company, or none, nothing is asked and no form changes.** Only the printed name does.
- **The signature keeps the seller.** The save that moves a quote to Accepted or a contract to Activated copies the seller's legal name and tax number onto it, so a company renamed later prints its old name on what it signed; a document of no company keeps the organization's name. One update that accepts several quotes, or activates several contracts, at once (a predicate update, from code) is refused with `RECORD_LOCKED`: each keeps the name of its own seller.
- **Access is unchanged.** Seller Company does not decide who sees or edits a record. A business unit that a document names as its seller can no longer be deleted; rename it or switch it off.

**Upgrade note.**

1. If the organization has a business unit of kind Company, one or several, run `os migrate owning-companies --apply`. Records from before the upgrade name no company, and until it has run they print the organization's name, saved again or not. Run it before the next quote is accepted or contract is activated: one that is signed while it names no company copies the organization's name and keeps it for good.
2. Enter each company's Legal Name and Tax Number in Setup before printing: until then a document prints the unit's name.
3. Existing records of a group are filled on a person's next save, and until then print the company they belong to. A quote accepted or a contract activated before this release is not filled and has no copy of its seller, so it prints the company's present name and tax number.
