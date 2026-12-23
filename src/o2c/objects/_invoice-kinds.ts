// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The invoice type and the invoice medium (hotcrm#3052, part of #3050), one
 * list each, shared by the invoice (`invoice.object.ts`) and the account's
 * billing info (`billing_info.object.ts`, its defaults), so the two pickers
 * cannot drift.
 *
 * The values follow SAT announcement 2024 No. 11, items 1–2: a fully digital
 * e-invoice (数电发票) or a paper invoice, each a VAT special invoice or a VAT
 * ordinary invoice. No motor-vehicle, air or rail types and no "specific
 * business" tags (the card's scope).
 *
 * {@link INVOICE_KIND_OPTIONS} is the official combined name of each pair
 * (「电子发票（增值税专用发票）」, 「增值税专用发票（纸质）」, …), which the invoice
 * shows; `invoice_kind` in `invoice.hook.ts` derives it from the two. An
 * invoice with no medium counts as paper (maintainer, 2026-12-23).
 */

export const INVOICE_TYPE_OPTIONS = [
  { label: 'VAT Special Invoice', value: 'vat_special' },
  { label: 'VAT Ordinary Invoice', value: 'vat_ordinary' },
];

export const INVOICE_MEDIUM_OPTIONS = [
  { label: 'Fully Digital E-invoice', value: 'e_invoice' },
  { label: 'Paper', value: 'paper' },
];

export const INVOICE_KIND_OPTIONS = [
  { label: 'E-invoice (VAT Special Invoice)', value: 'e_vat_special' },
  { label: 'E-invoice (Ordinary Invoice)', value: 'e_vat_ordinary' },
  { label: 'VAT Special Invoice (Paper)', value: 'paper_vat_special' },
  { label: 'VAT Ordinary Invoice (Paper)', value: 'paper_vat_ordinary' },
];
