// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Record Payment on a payment plan step (hotcrm#2947 ruling 5A).
 *
 * Opens `billing_milestone_record_payment`
 * (`../flows/billing-milestone-record-payment.flow.ts`): a payment form with
 * the step, its order and its contract filled in. Drawn only for a person who
 * may create payments (`current_user.can("crm_payment", "create")`): finance
 * (`ar_accountant`) and administrators today, never sales, who do not record
 * payments. That is display, not the gate: the flow runs as the person, so
 * the insert is judged by their permission set like any other New. No
 * permission changes with it, and there is no Create Invoice beside it:
 * invoices and payments stay unlinked (hotcrm#2803, hotcrm#2806).
 */
export const RecordPaymentAction: Action = {
  name: 'record_payment',
  label: 'Record Payment',
  objectName: 'crm_billing_milestone',
  icon: 'banknote',
  type: 'flow',
  target: 'billing_milestone_record_payment',
  locations: ['record_page'],
  variant: 'primary',
  visible: P`current_user.can("crm_payment", "create")`,
  refreshAfter: true,
};
