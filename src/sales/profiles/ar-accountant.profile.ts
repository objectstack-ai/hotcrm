// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { INVOICE_REQUEST_FINANCE, INVOICE_REQUEST_READ, INVOICE_REVERSAL_REQUESTER } from './_invoice-request-grants';
import { O2C_FIGURE_FIELDS } from './_o2c-figures';
import { EXPENSE_OWN_READ_COMPANY, EXPENSE_REPORT_OWN_READ_COMPANY, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_KEEP } from './_expense-grants';
import { CONTRACT_CHANGE_READ } from './_contract-change-grants';
import { READS_COMPANY } from './_company-scope';

/**
 * Accounts Receivable — finance's set for the Order to Cash module (#2315,
 * `docs/architecture/order-to-cash-module-plan.md`, *Permissions and sharing*).
 * The `crm_ar_accountant` position distributes it (`src/sales/sharing/positions.ts`).
 *
 * It lives in the APP package although every grant beyond the reads is on a
 * module object: permission sets stay whole here (ADR-0130 addendum,
 * 2026-09-02), and the app stack resolves the module's objects through
 * `artifactObjects`. A tenant that disables the module keeps the set; its
 * module rows then name objects the tenant does not serve.
 *
 * What finance does here is write the figures sales reads: invoices and
 * payments, by entry on the record page or by the module's import mappings.
 *
 *   - `crm_invoice`, `crm_payment` — full grants with Modify All: finance
 *     books every customer's invoices and receipts (the invoice without
 *     delete, and so without Modify All, below). ⛔ No transfer: the rows
 *     are not owned by anyone who could lose them. Both are
 *     `controlled_by_parent` under the contract and declare
 *     `writeRequiresMasterRead` (objectstack#33250, #2462): finance's read on
 *     every contract is enough to write them. Without the opt-in the platform
 *     asks EDIT on the master and Modify All on the child does not lift it
 *     (the plan's *Phase 1a readings*). ⛔ No edit grant on the contract.
 *     ⛔ No delete on `crm_invoice` (hotcrm#3141, maintainer 2026-12-25; the
 *     manual's 「都不能删除」): a wrong invoice is voided or red-reversed,
 *     never removed. Modify All grants delete (ADR-0049), so the invoice
 *     row holds none: finance still edits every invoice, because the
 *     invoice is `controlled_by_parent` with `writeRequiresMasterRead` and
 *     finance reads every account of its company — the Finance Controller's
 *     reach too. The same reach edits and deletes an invoice's lines and an
 *     account's billing info, so neither holds Modify All (hotcrm#3069); the
 *     recycle bin it implied is written out.
 *   - `crm_billing_milestone` — read: the plan is sales'. Finance links a
 *     payment to a step, which is a write on the payment, never on the step;
 *     the step's Record Payment button (hotcrm#2947) opens that payment form
 *     with the step filled in. An invoice names no step (hotcrm#2803,
 *     hotcrm#2806): invoices and payments run in parallel.
 *   - `crm_account` — read, the record scope Own Company
 *     (`_company-scope.ts`): finance sees every customer it may invoice, and
 *     through them the contracts, which follow the account. A group whose
 *     head office keeps the books for every company holds the position at the
 *     top unit. ⛔ No edit on either.
 *
 * The record Attachments and Discussion panels take the same shape as in every
 * other set (`src/sales/objects/index.ts`, `enable.files` and `enable.feeds`).
 */
export const ArAccountantProfile = {
  name: 'ar_accountant',
  label: 'Accounts Receivable',
  description:
    'Finance: enters and imports the invoices and payments of every contract, and reads the contracts, accounts and collection plans behind them.',
  // Which HotCRM apps the holder's launcher offers (#2417, #2465): finance
  // works in the Order to Cash app alone, which carries the contracts and
  // accounts the invoices hang off. Visibility, not access, as on `sales_rep`.
  tabPermissions: { crm_enterprise: 'hidden' as const, crm_service: 'hidden' as const, crm_marketing: 'hidden' as const },
  objects: {
    // Their own expenses and travel requests, as every internal set (hotcrm#2556, hotcrm#2578, `_expense-grants.ts`).
    crm_expense: EXPENSE_OWN_READ_COMPANY,
    crm_expense_report: EXPENSE_REPORT_OWN_READ_COMPANY,
    crm_expense_request: EXPENSE_OWN_READ_COMPANY,
    crm_expense_request_line: EXPENSE_REQUEST_LINE_EDIT,
    crm_expense_standard: EXPENSE_STANDARD_KEEP, // finance keeps the standards (hotcrm#2616)
    // ⛔ No delete (hotcrm#3141): an invoice is voided or red-reversed, never
    // removed. So not Modify All, which grants delete (ADR-0049); the edit
    // reach is the account read, as for the Finance Controller (see above).
    crm_invoice:           { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice.
    crm_invoice_line:      { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, manageRecycleBin: true },
    crm_payment:           { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: true, modifyAllRecords: true },
    // The account's billing info (hotcrm#3052).
    crm_billing_info:      { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, manageRecycleBin: true },
    // The invoice request (hotcrm#3054, `_invoice-request-grants.ts`): read and
    // edit, to cancel one To Invoice and complete its invoicing; lines read.
    crm_invoice_request:   { ...INVOICE_REQUEST_FINANCE, viewAllRecords: true },
    crm_invoice_request_line: INVOICE_REQUEST_READ,
    // Red reversal requests (hotcrm#3059): finance requests them too, and reads every one.
    crm_invoice_reversal:  INVOICE_REVERSAL_REQUESTER,
    crm_billing_milestone: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    crm_contract:          { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    crm_contract_change:   CONTRACT_CHANGE_READ,
    // Orders (REQ-0010, #2555): read, every record, beside the contracts.
    crm_sales_order:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: true, modifyAllRecords: false },
    crm_sales_order_line:  { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_account:           { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    sys_attachment:        { allowCreate: true,  allowRead: true, allowEdit: false, allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_comment:           { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_activity:          { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
  },
  // The Order to Cash figures on the contract and the account (#2416).
  fields: {
    ...O2C_FIGURE_FIELDS,
    // Customer Since is a sales manager's or an administrator's to correct
    // (hotcrm#3281): without this row `crm_user` opens it on the holder's own accounts.
    'crm_account.customer_since': { readable: true, editable: false },
  },
};
