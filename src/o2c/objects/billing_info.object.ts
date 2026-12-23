// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { INVOICE_MEDIUM_OPTIONS, INVOICE_TYPE_OPTIONS } from './_invoice-kinds';

/**
 * Billing Info — the details an invoice to this account is issued with
 * (hotcrm#3052, part of #3050): the invoice title, the taxpayer ID, the
 * billing address and phone, the bank and account, the default invoice type
 * and medium, and where the invoice goes (recipient, mailing address,
 * receiving email). An account keeps several; one is its **Default**.
 *
 *   - **Default** — one per account, kept by `billing_info_default_per_account`
 *     (`billing_info.hook.ts`): marking one clears the account's others. A
 *     Disabled record is never the Default (`billing_info_disabled_not_default`).
 *   - **Disabled** — kept for the record and not offered on an invoice request
 *     (the request is a later sub-card of #3050).
 *   - **Verified** — finance's tick that the details were checked. Only finance
 *     (`ar_accountant`, `finance_controller`) edits it: every other set that
 *     writes billing info carries a locking field row
 *     (`src/sales/profiles/`), and a set's silence on a field follows the
 *     object grant, so the lock is written out, set by set.
 *
 * A child of the account (master-detail): whoever reads the account reads its
 * billing info (ADR-0055); who may write it is the permission sets' to say.
 * `writeRequiresMasterRead` (objectstack#33250), as on the invoice: finance
 * reads every account and edits none, and still ticks Verified. Deleting the
 * account takes its billing info with it.
 */
export const BillingInfo = ObjectSchema.create({
  name: 'crm_billing_info',
  label: 'Billing Info',
  pluralLabel: 'Billing Info',
  icon: 'id-card',
  color: 'green',
  description: 'The details an invoice to an account is issued with: title, taxpayer ID, bank, and where the invoice is sent',

  sharingModel: 'controlled_by_parent',
  sharing: { controlledByParent: { writeRequiresMasterRead: true } },
  nameField: 'invoice_title',
  highlightFields: ['tax_id', 'default_invoice_type', 'default_invoice_medium', 'is_default', 'verified'],

  fieldGroups: [
    { key: 'title',     label: 'Invoice Title', icon: 'id-card' },
    { key: 'delivery',  label: 'Delivery',      icon: 'send' },
    { key: 'status',    label: 'Status',        icon: 'badge-check' },
  ],

  fields: {
    invoice_title: Field.text({
      label: 'Invoice Title',
      group: 'title',
      required: true,
      maxLength: 200,
      description: 'The buyer\'s name exactly as it is printed on the invoice.',
    }),

    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'title',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      relatedListColumns: ['invoice_title', 'tax_id', 'default_invoice_type', 'default_invoice_medium', 'is_default', 'disabled', 'verified'],
    }),

    tax_id: Field.text({
      label: 'Taxpayer ID',
      group: 'title',
      maxLength: 32,
      description: 'The buyer\'s unified social credit code or taxpayer identification number.',
    }),

    billing_address: Field.text({
      label: 'Billing Address',
      group: 'title',
      maxLength: 255,
    }),

    billing_phone: Field.phone({
      label: 'Billing Phone',
      group: 'title',
    }),

    bank_name: Field.text({
      label: 'Bank',
      group: 'title',
      maxLength: 120,
    }),

    bank_account: Field.text({
      label: 'Bank Account',
      group: 'title',
      maxLength: 64,
    }),

    default_invoice_type: Field.select({
      label: 'Default Invoice Type',
      group: 'title',
      options: INVOICE_TYPE_OPTIONS,
    }),

    default_invoice_medium: Field.select({
      label: 'Default Invoice Medium',
      group: 'title',
      options: INVOICE_MEDIUM_OPTIONS,
    }),

    recipient_name: Field.text({
      label: 'Recipient',
      group: 'delivery',
      maxLength: 120,
    }),

    mailing_address: Field.textarea({
      label: 'Mailing Address',
      group: 'delivery',
      description: 'Where a paper invoice is posted.',
    }),

    receiving_email: Field.email({
      label: 'Receiving Email',
      group: 'delivery',
      description: 'Where an e-invoice is sent.',
    }),

    is_default: Field.boolean({
      label: 'Default',
      group: 'status',
      defaultValue: false,
      description: 'The account\'s default billing info. Marking one clears the others; a disabled record is never the default.',
    }),

    disabled: Field.boolean({
      label: 'Disabled',
      group: 'status',
      defaultValue: false,
      description: 'Kept for the record, and not offered when an invoice is requested.',
    }),

    verified: Field.boolean({
      label: 'Verified',
      group: 'status',
      defaultValue: false,
      trackHistory: true,
      description: 'Finance checked these details. Only finance can tick it.',
    }),
  },

  indexes: [
    { fields: ['crm_account'] },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
