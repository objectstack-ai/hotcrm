// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * What a new invoice carries since hotcrm#3052: its type and medium are
 * required on an insert (`invoice.object.ts`). A suite whose subject is not
 * the type or the medium spreads {@link INVOICE_KIND} into the invoice it
 * creates: a paper VAT special invoice, the kind every invoice was before the
 * field existed (an invoice with no medium counts as paper).
 *
 * Cancelling a paper invoice needs a reason, a void date in the issue month
 * and every copy recovered: {@link voidOn} is that, dated the issue day.
 */
export const INVOICE_KIND = { invoice_type: 'vat_special', invoice_medium: 'paper' } as const;

export const voidOn = (issueDate: string) =>
  ({ void_reason: 'Voided in a test', void_date: issueDate.slice(0, 10), copies_recovered: true }) as const;

/** The two import columns and a paper VAT special invoice's cells, for a CSV fixture. */
export const KIND_HEADER = 'Invoice Type,Invoice Medium';
export const KIND_CELLS = 'VAT Special Invoice,Paper';
