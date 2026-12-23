// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * The account's billing info (`crm_billing_info`, hotcrm#3052): **Verified**
 * is finance's tick that the details were checked, and only finance edits it
 * (`ar_accountant`, `finance_controller`).
 *
 * Field rows vote, and a set's silence on a field follows its object grant
 * (`getFieldPermissions`, protocol 19: View All and Modify All cast no field
 * vote). So every set that writes billing info and is not finance's carries
 * {@link BILLING_INFO_VERIFIED_LOCKED}, and finance's two carry
 * {@link BILLING_INFO_VERIFIED_EDIT}: a person holding both a sales set and a
 * finance set edits it through the finance vote. `system_admin` locks it too —
 * the card says finance only; an administrator who verifies details holds the
 * Accounts Receivable set. `tenant_admin` (the SaaS composition) carries no
 * row: its field rows are a ruled scope (hotcrm#2820, pinned in
 * `test/o2c-receivables.test.ts`), so it edits Verified through its object
 * grant until that scope is ruled again. A set that only reads billing info names nothing:
 * its object grant already leaves the field read-only.
 */
export const BILLING_INFO_VERIFIED_LOCKED = {
  'crm_billing_info.verified': { readable: true, editable: false },
} as const;

export const BILLING_INFO_VERIFIED_EDIT = {
  'crm_billing_info.verified': { readable: true, editable: true },
} as const;
