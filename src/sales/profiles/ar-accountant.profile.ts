// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { INVOICE_REQUEST_FINANCE, INVOICE_REQUEST_READ, INVOICE_REVERSAL_REQUESTER } from './_invoice-request-grants';
import { O2C_FIGURE_FIELDS } from './_o2c-figures';
import { EXPENSE_OWN_READ_COMPANY, EXPENSE_REPORT_OWN_READ_COMPANY, EXPENSE_REQUEST_LINE_EDIT, EXPENSE_STANDARD_KEEP } from './_expense-grants';
import { CONTRACT_CHANGE_READ } from './_contract-change-grants';
import { CHANGES_COMPANY, READS_COMPANY, WRITES_COMPANY } from './_company-scope';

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
 *   - `crm_invoice`, `crm_payment` — read and written in the record scope Own
 *     Company (`_company-scope.ts`): finance books the invoices and receipts
 *     of its company, whoever owns them (the owner of the order they bill,
 *     `src/o2c/objects/_owner-from-source.ts`). One that nobody owns is read
 *     and not changed. Transfer on the payment is what the Modify All it
 *     held implied; nobody writes the owner of these rows by hand all the
 *     same. ⛔ No edit grant on the contract.
 *     ⛔ No delete on `crm_invoice` (hotcrm#3141, maintainer 2026-12-25; the
 *     manual's 「都不能删除」): a wrong invoice is voided or red-reversed,
 *     never removed. An invoice's lines follow the invoice and the account's
 *     billing info the account, so neither holds Modify All (hotcrm#3069);
 *     the recycle bin it implied is written out.
 *   - `crm_billing_milestone` — read: the plan is sales'. Finance links a
 *     payment to a step, which is a write on the payment, never on the step;
 *     the step's Record Payment button (hotcrm#2947) opens that payment form
 *     with the step filled in. An invoice names no step (hotcrm#2803,
 *     hotcrm#2806): invoices and payments run in parallel.
 *   - `crm_account` — read, the record scope Own Company
 *     (`_company-scope.ts`): finance sees every customer it may invoice.
 *     `crm_contract` and `crm_sales_order` — the same. A group whose head
 *     office keeps the books for every company holds the position at the top
 *     unit. ⛔ No edit on any of them.
 *
 * The record Attachments and Discussion panels take the same shape as in every
 * other set (`src/sales/objects/index.ts`, `enable.files` and `enable.feeds`).
 */
export const ArAccountantProfile = {
  name: 'ar_accountant',
  label: 'Accounts Receivable',
  description:
    'Finance: enters and imports the invoices and payments of their company, and reads the contracts, accounts and collection plans behind them.',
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
    // removed. So not Modify All, which grants delete (ADR-0049).
    crm_invoice:           { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: false, ...WRITES_COMPANY },
    // The invoice's lines per tax rate (hotcrm#3057) follow the invoice.
    crm_invoice_line:      { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, manageRecycleBin: true },
    crm_payment:           { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true, ...CHANGES_COMPANY, allowTransfer: true },
    // The account's billing info (hotcrm#3052).
    crm_billing_info:      { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false, manageRecycleBin: true },
    // The invoice request (hotcrm#3054, `_invoice-request-grants.ts`): read and
    // edit, to cancel one To Invoice and complete its invoicing; lines read.
    crm_invoice_request:   { ...INVOICE_REQUEST_FINANCE, ...WRITES_COMPANY },
    crm_invoice_request_line: INVOICE_REQUEST_READ,
    // Red reversal requests (hotcrm#3059): finance requests them too, and reads every one.
    crm_invoice_reversal:  INVOICE_REVERSAL_REQUESTER,
    crm_billing_milestone: { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_contract:          { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_contract_change:   CONTRACT_CHANGE_READ,
    // Orders (REQ-0010, #2555): read, beside the contracts.
    crm_sales_order:       { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    crm_sales_order_line:  { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
    crm_account:           { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, ...READS_COMPANY },
    sys_attachment:        { allowCreate: true,  allowRead: true, allowEdit: false, allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_comment:           { allowCreate: true,  allowRead: true, allowEdit: true,  allowDelete: true,  viewAllRecords: false, modifyAllRecords: false },
    sys_activity:          { allowCreate: false, allowRead: true, allowEdit: false, allowDelete: false, viewAllRecords: false, modifyAllRecords: false },
  },
  // The Order to Cash figures on the contract and the account (#2416).
  fields: {
    ...O2C_FIGURE_FIELDS,
  },
};
