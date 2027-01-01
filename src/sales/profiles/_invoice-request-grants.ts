// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The invoice request and its lines (`crm_invoice_request`,
 * `crm_invoice_request_line`, hotcrm#3054), per the permissions table on
 * #3050 (「权限」, maintainer 2026-12-23).
 *
 * The request belongs to the owner of its order, else of its contract, and
 * each set adds its record scope to the row: a rep's own, a manager's and
 * finance's company (hotcrm#3069 part C, `_company-scope.ts`). The lines follow
 * the request. Who may
 * take which step (submit, withdraw, cancel, Invoicing Complete) is not a
 * grant: it is `invoice_request_status_guard`
 * (`src/o2c/objects/invoice_request.hook.ts`), by the requester and by
 * finance's positions.
 *
 *   - {@link INVOICE_REQUEST_REQUESTER} — sales (rep, manager): create, read
 *     and edit; ⛔ no delete — a request that is not wanted is Cancelled and
 *     stays on record. The lines ({@link INVOICE_REQUEST_LINE_REQUESTER}) are
 *     added and removed while the request is open; the lock is the line hook's.
 *   - {@link INVOICE_REQUEST_FINANCE} — finance (Accounts Receivable, Finance
 *     Controller): read and edit, to cancel a request To Invoice with a reason
 *     and to complete its invoicing. ⛔ No create: requests are sales'. ⛔ Not
 *     Modify All, which would grant delete. The lines are read only.
 *   - {@link INVOICE_REQUEST_READ} — the sets that read the Order to Cash
 *     records without writing them (sales leadership).
 */
export const INVOICE_REQUEST_REQUESTER = { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;
export const INVOICE_REQUEST_LINE_REQUESTER = { allowCreate: true, allowRead: true, allowEdit: true, allowDelete: true, viewAllRecords: false, modifyAllRecords: false } as const;
export const INVOICE_REQUEST_FINANCE = { allowCreate: false, allowRead: true, allowEdit: true, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;
export const INVOICE_REQUEST_READ = { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;

/**
 * The red reversal request (`crm_invoice_reversal`, hotcrm#3059), per the same
 * table (「发票：「申请红冲」」: sales on their own accounts' invoices, finance
 * on every invoice). `controlled_by_parent` under the invoice, so sales
 * and finance request one on the invoices they read.
 *
 *   - {@link INVOICE_REVERSAL_REQUESTER} — sales (rep, manager) and finance:
 *     create and read. ⛔ No edit and no delete: a request is decided by its
 *     approval and closed by Register Red Reversal, which write it as the
 *     system; one that is not wanted is recalled from its approval and stays
 *     on record, Withdrawn.
 *   - The sets that read the account's Order to Cash records without writing
 *     them (sales leadership) read it, {@link INVOICE_REQUEST_READ}.
 */
export const INVOICE_REVERSAL_REQUESTER = { allowCreate: true, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false } as const;
