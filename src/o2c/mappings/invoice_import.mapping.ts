// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineMapping } from '@objectstack/spec/data';

/**
 * Invoice import — finance's spreadsheet, an accounting package's export or
 * an ERP's (REQ-0007, plan *How figures come in*).
 *
 * Pass `mappingName: 'crm_invoice_import'` to
 * `POST /api/v1/data/crm_invoice/import/jobs`. The behaviour the app's own
 * mappings document holds here too (`src/sales/mappings/account_import.mapping.ts`):
 * a named mapping projects ONLY the columns below, and `mode` / `upsertKey`
 * are defaults a request may override.
 *
 * - **Upsert on `erp_ref`.** The invoice's key in finance's system, unique
 *   inside a company (hotcrm#3067): importing the same reference again updates
 *   that company's invoice rather than adding a second one. The platform looks
 *   for it in the company a new invoice of the row would get
 *   (`owningCompany` on the object), so two companies' INV-001 are two
 *   invoices, in one file too. A record of no company is in none of them, also
 *   where there is one company: a member's file does not find what a person
 *   outside it entered. An organization without a company has one set of
 *   references.
 * - **References resolve by their titles.** `Account` takes the account's
 *   name, `Contract` the contract number (`CTR-0001`, unique, which the
 *   pipeline also tries, as for `Order` below) or the contract's name (its
 *   `nameField` since hotcrm#2746; names may repeat, so the number is the
 *   safe spelling); the import pipeline
 *   resolves a reference cell against the target's title, and a cell that
 *   matches nothing fails its row. `Order` (hotcrm#2560) takes the order
 *   number (`SO-0001`), which the pipeline tries as a unique field of the
 *   target, or the order's record id. The order's External Reference is
 *   unique inside a company only (hotcrm#3067); since ObjectStack 19.1.0 the
 *   pipeline looks it up in the company of the row, never in another, and
 *   refuses the row with `reference_not_found` where that company is unclear.
 * - **The account is what an invoice belongs to** (hotcrm#2557). A row names
 *   it, or names an order or a contract and the account is filled
 *   from it (`../objects/_row-stamp.ts`); a row naming an account is refused
 *   when the order or the contract is another account's, and a row naming an
 *   order and a different contract than the order's is refused. A row naming
 *   none of them fails: the account is required.
 * - **Invoice Request** (hotcrm#3057), optional: the request's Request
 *   Number. A row naming one is registered against it, as Register Invoice
 *   registers one: only on a request To Invoice or Partly Invoiced, at most
 *   what the request has not registered yet, with the request's account,
 *   order and contract. The per-rate lines are not imported: such an invoice
 *   carries its Amount as typed.
 * - **No `Billing Milestone` column** (the 2026-11-26 ruling, hotcrm#2806):
 *   an invoice hangs on no plan step. A file that still carries the column
 *   imports with it ignored (a named mapping projects only the columns below).
 * - **Type and medium** (hotcrm#3052). `Invoice Type` and `Invoice Medium`
 *   take the English labels or the Chinese names; both are required on a row
 *   that creates an invoice. A Cancelled row follows the invoice's void rules
 *   (`../objects/invoice.object.ts`): an e-invoice cannot be Cancelled, and a
 *   paper one needs `Void Reason`, `Void Date` in its issue month and
 *   `All Copies Recovered` = `true`. The row is a void registered now
 *   (hotcrm#3141): in the issue month, or by the Finance Controller in the
 *   month after with `Late Registration Reason` and `Voided for Tax in the
 *   Issue Month` = `true` (`invoice_void_guard`, `../objects/invoice.hook.ts`).
 * - **Total (Tax Incl.)** (hotcrm#3145) is the invoice's total, tax included,
 *   the 价税合计 on its face. The column was named `Amount` before; a file
 *   that still names it so imports unchanged.
 * - **`source` is `import`** on every row, a constant — which also stamps
 *   Synced At (`../objects/_row-stamp.ts`).
 */
export const InvoiceImportMapping = defineMapping({
  name: 'crm_invoice_import',
  label: 'Invoice Import (CSV)',
  targetObject: 'crm_invoice',
  sourceFormat: 'csv',
  mode: 'upsert',
  upsertKey: ['erp_ref'],

  fieldMapping: [
    { source: 'ERP Reference', target: 'erp_ref' },
    // Whose invoice it is, in a group of companies (hotcrm#3067): the name of
    // the company's business unit. Not "Company", the header other systems give
    // the customer's name. Empty or left out, the row takes the company of its
    // request, order or contract, else its importer's.
    { source: 'Owning Company', target: 'owning_company_id', transform: 'lookup' },
    { source: 'Invoice Number', target: 'invoice_number' },
    { source: 'Account', target: 'crm_account', transform: 'lookup' },
    { source: 'Order', target: 'crm_sales_order', transform: 'lookup' },
    { source: 'Contract', target: 'crm_contract', transform: 'lookup' },
    // The invoice request it registers (hotcrm#3057), by its Request Number
    // (`IR-00001`). Optional: a row naming one takes the request's account,
    // order and contract, and counts as registered against it, at most what
    // the request has not registered yet.
    { source: 'Invoice Request', target: 'crm_invoice_request', transform: 'lookup' },
    { source: 'Issue Date', target: 'issue_date' },
    { source: 'Due Date', target: 'due_date' },
    // The total as the invoice face names it, 价税合计 (hotcrm#3145). A file
    // made before still names the column `Amount` and imports as it did:
    // `join` reads whichever of the two the file carries (a file carries one;
    // with both, they would run together, so the template carries only the
    // new name; `test/import-mappings.test.ts` lists `Amount` as a former
    // header for that reason).
    { source: ['Total (Tax Incl.)', 'Amount'], target: 'amount', transform: 'join', params: { separator: '' } },
    // Type and medium (hotcrm#3052): required on a new invoice, so a row that
    // creates one names both; a row updating an older invoice may leave them
    // empty. The English option labels and the Chinese official names are
    // both accepted.
    {
      source: 'Invoice Type',
      target: 'invoice_type',
      transform: 'map',
      params: { valueMap: { 'VAT Special Invoice': 'vat_special', 'VAT Ordinary Invoice': 'vat_ordinary', '增值税专用发票': 'vat_special', '增值税普通发票': 'vat_ordinary', '普通发票': 'vat_ordinary' } },
    },
    {
      source: 'Invoice Medium',
      target: 'invoice_medium',
      transform: 'map',
      params: { valueMap: { 'Fully Digital E-invoice': 'e_invoice', 'E-invoice': 'e_invoice', Paper: 'paper', '数电发票': 'e_invoice', '电子发票': 'e_invoice', '纸质发票': 'paper', '纸质': 'paper' } },
    },
    {
      source: 'Status',
      target: 'status',
      transform: 'map',
      // Red Reversed (hotcrm#3059): an invoice reversed at the source before
      // it came to the CRM, entered as such; a row that would move an invoice
      // already here to Red Reversed is refused (`invoice_red_reversal_guard`):
      // that is Register Red Reversal, after the request's approval. Red
      // Reversal In Progress is never imported: it needs a request.
      params: { valueMap: { Issued: 'issued', Cancelled: 'cancelled', Canceled: 'cancelled', Credited: 'cancelled', 'Red Reversed': 'red_reversed', '已红冲': 'red_reversed' } },
    },
    // The red invoice of a Red Reversed row (hotcrm#3059): its number, date
    // and confirmation status are required on it; Confirmation Status takes
    // the English option labels and the Chinese ones.
    { source: 'Red Invoice Number', target: 'red_invoice_number' },
    { source: 'Red Reversal Date', target: 'red_issue_date' },
    { source: 'Red Confirmation Form Number', target: 'red_confirmation_number' },
    {
      source: 'Form Initiated By',
      target: 'red_initiator',
      transform: 'map',
      params: { valueMap: { 'Us (Seller)': 'seller', Seller: 'seller', Buyer: 'buyer', '我方': 'seller', '销售方': 'seller', '对方': 'buyer', '购买方': 'buyer' } },
    },
    { source: 'Form Initiated At', target: 'red_confirmation_started_at' },
    {
      source: 'Confirmation Status',
      target: 'red_confirmation_status',
      transform: 'map',
      params: { valueMap: { 'Not Needed': 'not_needed', Confirmed: 'confirmed', '无需确认': 'not_needed', '已确认': 'confirmed' } },
    },
    // Voiding a paper invoice (hotcrm#3052): a Cancelled row of a paper
    // invoice names the reason and the void date and says Yes to all copies
    // recovered, in the issue month; an e-invoice row cannot be Cancelled.
    { source: 'Void Reason', target: 'void_reason' },
    { source: 'Void Date', target: 'void_date' },
    { source: 'All Copies Recovered', target: 'copies_recovered' },
    // A void registered in the month after the issue month (hotcrm#3141).
    { source: 'Late Registration Reason', target: 'void_late_reason' },
    { source: 'Voided for Tax in the Issue Month', target: 'void_tax_confirmed' },
    { source: 'Source', target: 'source', transform: 'constant', params: { value: 'import' } },
  ],
});
