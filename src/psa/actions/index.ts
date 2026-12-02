// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Project Delivery action barrel.
 *
 * The doctrine for this metadata type is written once, in
 * `src/sales/actions/index.ts`; this file is the PSA package's half of the
 * same file-by-file registration.
 */
export { SubmitTimesheetAction } from './timesheet.actions';

/** Prepare Billing: a project's approved billable time and expenses on one new payment plan step (hotcrm#2621). */
export { PrepareBillingAction } from './billing.actions';
