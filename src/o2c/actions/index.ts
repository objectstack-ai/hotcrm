// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Order to Cash action barrel.
 *
 * The doctrine for this metadata type is written once, in
 * `src/sales/actions/index.ts`; this file is the Order to Cash package's half
 * of the same file-by-file registration.
 */

/** Record Payment: a payment form from the payment plan step it collects (hotcrm#2947). */
export { RecordPaymentAction } from './billing_milestone.actions';

/** Request Invoice: a draft invoice request copied from a payment plan step (hotcrm#3056). */
export { RequestInvoiceAction } from './billing_milestone.actions';

/** The invoice request's steps and Copy from Order Lines (hotcrm#3054); Register Invoice (hotcrm#3057). */
export {
  SubmitInvoiceRequestAction,
  CancelInvoiceRequestAction,
  FinanceCancelInvoiceRequestAction,
  CompleteInvoicingAction,
  CopyOrderLinesAction,
  RegisterInvoiceAction,
} from './invoice_request.actions';

/** Red reversal on an invoice: Request Red Reversal and Register Red Reversal (hotcrm#3059). */
export { RequestRedReversalAction, RegisterRedReversalAction } from './invoice.actions';

/** Void on an issued paper invoice (hotcrm#3141). */
export { VoidInvoiceAction } from './invoice.actions';
