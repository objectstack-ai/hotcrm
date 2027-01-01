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

/**
 * Since hotcrm#3141 a void a PERSON registers is registered in the invoice's
 * issue month (the Finance Controller also the month after), and its void date
 * is never after today. A fixture that voids as a person, and whose subject is
 * not those dates, issues on {@link TODAY} or {@link MONTH_START} and voids on
 * {@link TODAY}, so it means the same thing on any day the suite runs. A system
 * write (a seed) is not judged by when it is registered.
 */
export const TODAY = new Date().toISOString().slice(0, 10);
export const MONTH_START = `${TODAY.slice(0, 7)}-01`;
/** The first day of next month: a void date there lies outside the issue month and after today. */
export const NEXT_MONTH_START = (() => {
  const d = new Date(`${MONTH_START}T00:00:00.000Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
})();

export const voidOn = (issueDate: string) =>
  ({ void_reason: 'Voided in a test', void_date: issueDate.slice(0, 10), copies_recovered: true }) as const;

/** The two import columns and a paper VAT special invoice's cells, for a CSV fixture. */
export const KIND_HEADER = 'Invoice Type,Invoice Medium';
export const KIND_CELLS = 'VAT Special Invoice,Paper';
