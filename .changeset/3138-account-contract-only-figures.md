---
"hotcrm": patch
---

**An account's Unpaid and Uninvoiced now subtract what was received or invoiced on a contract with orders without naming an order (#3138).** A payment, or an issued invoice, that names a contract which has Confirmed or Completed orders, and names no order, sits on none of those orders. Until now the account counted such a contract only through its orders, so the payment lowered neither side: the account's Received included it while its Unpaid did not, and the account's Uninvoiced, and with it Available to Request, read too high. The account now subtracts these rows through the contract, each once, as the contract page already did. Naming the row's order later moves it onto the order without counting it twice; voiding an invoice, or registering its red reversal, restores Uninvoiced. A contract with no order, and an advance that names only the account, count as before.

What you may notice: a contract that received or was invoiced a lot before its orders were placed can now give its account a negative Unpaid or Uninvoiced, shown as Over-received or Over-invoiced, matching what the contract page shows.

**After upgrading, an administrator runs, once and in this order:**

1. `os migrate summary-nulls --object crm_contract --apply` fills the contract's two new hidden totals (what was received and invoiced on it naming no order) on the contracts saved before the upgrade.
2. `os migrate stored-expressions --object crm_contract --apply` fills what each contract adds to its account's figures.

An account's Unpaid and Uninvoiced are then recomputed from the contracts by the platform's summary recompute; one whose figure the steps leave unchanged is recomputed on its next payment, invoice, order or contract save.
