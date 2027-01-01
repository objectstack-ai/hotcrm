// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The record scope Own Company (hotcrm#3069 part B) — the canonical note; the
 * sets that spread these two point here.
 *
 * Managers, finance and the sets that read across people held View All and
 * Modify All, which know no company: an organization with two companies could
 * not have a sales manager of one of them. The scope is where the position is
 * HELD:
 *
 *   - Held in a business unit of a company, it reaches the records of that
 *     company (`owning_company_id`, stamped with the owner). Held in no named
 *     unit, it reaches the companies of the units the person belongs to.
 *   - Held at the top unit, it reaches every company: that is how a group
 *     staffs its head office, with no other scope and no other set.
 *   - Held in a department under the top unit that belongs to no company, it
 *     reaches no company's records.
 *   - With one company, or none, the scope reads every record of the
 *     organization, as View All did, a record without a company included. So
 *     an organization that never says it has companies sees no difference.
 *
 * What a scope does not do, and the sets therefore write out:
 *
 *   - It changes no record without an OWNER; Modify All changed those too.
 *     Eight sharing rules give those back to the sales managers, within the
 *     company of the record (`src/sales/sharing/unowned.sharing.ts`).
 *   - It implies nothing. Modify All implied delete, transfer and the recycle
 *     bin; a set that keeps them names them.
 *
 * Where it is NOT written:
 *
 *   - A child that follows its parent (`controlled_by_parent`): the parent's
 *     scope decides and one on the child would be inert, so the child's row
 *     says neither. View All on such a child opened nothing its parent did not.
 *   - The catalogues the group shares (products, price books, expense
 *     standards, knowledge articles): View All stays, they belong to
 *     no company.
 *
 * The documents of a customer have an owner and a company each and carry the
 * scope themselves (part C): whoever reads a customer the group shares reads
 * none of its documents by that. Their lines, the contract's change orders and
 * the invoice's red reversal requests follow the document.
 *
 *   - `crm_quote`, `crm_sales_order`, `crm_contract`: a sales rep reaches
 *     their own; an account handed over offers them along (`transferBehavior`
 *     on the three account fields), unticked.
 *   - `crm_invoice`, `crm_payment`, `crm_invoice_request`,
 *     `crm_billing_milestone`: their owner is that of the order or contract
 *     (`src/o2c/objects/_owner-from-source.ts`), so a rep reaches those of
 *     their own orders, also on a colleague's customer. Nobody hands them over
 *     by themselves.
 *
 * `test/own-company-scope.test.ts` compares every changed cell with the answer
 * before the change, and `test/own-company-two-companies.test.ts` holds the
 * two-company reading.
 */
export const READS_COMPANY = {
  viewAllRecords: false, modifyAllRecords: false, readScope: 'company',
} as const;

/** Reads them and writes them as far as the row's create, edit and delete say. */
export const WRITES_COMPANY = { ...READS_COMPANY, writeScope: 'company' } as const;

/** The same, with the recycle bin Modify All implied. */
export const CHANGES_COMPANY = { ...WRITES_COMPANY, manageRecycleBin: true } as const;
