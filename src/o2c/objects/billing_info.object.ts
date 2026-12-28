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
 *   - **Verified** — retired by hotcrm#3144: finance no longer ticks the
 *     details here; the Accounts Receivable accountant confirms them on each
 *     invoice request by approving it, and the request's Billing Details
 *     Reminder says when to look closely. The declaration is gone; the
 *     column stays in the database with what it held.
 *
 * A child of the account (master-detail): whoever reads the account reads its
 * billing info (ADR-0055); who may write it is the permission sets' to say.
 * `writeRequiresMasterRead` (objectstack#33250), as on the invoice: finance
 * reads every account and edits none, and still keeps its billing info. Deleting the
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
  highlightFields: ['tax_id', 'default_invoice_type', 'default_invoice_medium', 'is_default'],

  // Named as on the invoice face and the invoice request (hotcrm#3145): the
  // buyer as printed, then where the invoice is sent.
  fieldGroups: [
    { key: 'buyer',     label: 'Buyer',     icon: 'id-card' },
    { key: 'recipient', label: 'Recipient', icon: 'send' },
    { key: 'status',    label: 'Status',    icon: 'badge-check' },
  ],

  fields: {
    // The platform's owner, kept and shown on no page (hotcrm#3145), as on
    // the invoice request (`invoice_request.object.ts`).
    owner_id: Field.lookup('sys_user', {
      label: 'Owner',
      system: true,
      readonly: false,
      hidden: true,
    }),

    invoice_title: Field.text({
      label: 'Buyer Name',
      group: 'buyer',
      required: true,
      maxLength: 200,
      description: 'The buyer\'s name exactly as it is printed on the invoice.',
    }),

    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      group: 'buyer',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',
      relatedListColumns: ['invoice_title', 'tax_id', 'default_invoice_type', 'default_invoice_medium', 'is_default', 'disabled'],
    }),

    tax_id: Field.text({
      label: 'Buyer Taxpayer ID',
      group: 'buyer',
      maxLength: 32,
      description: 'The buyer\'s unified social credit code or taxpayer identification number.',
    }),

    billing_address: Field.text({
      label: 'Buyer Address',
      group: 'buyer',
      maxLength: 255,
    }),

    billing_phone: Field.phone({
      label: 'Buyer Phone',
      group: 'buyer',
    }),

    bank_name: Field.text({
      label: 'Buyer Bank',
      group: 'buyer',
      maxLength: 120,
    }),

    bank_account: Field.text({
      label: 'Buyer Bank Account',
      group: 'buyer',
      maxLength: 64,
    }),

    default_invoice_type: Field.select({
      label: 'Default Invoice Type',
      group: 'buyer',
      options: INVOICE_TYPE_OPTIONS,
    }),

    default_invoice_medium: Field.select({
      label: 'Default Invoice Medium',
      group: 'buyer',
      options: INVOICE_MEDIUM_OPTIONS,
    }),

    recipient_name: Field.text({
      label: 'Recipient',
      group: 'recipient',
      maxLength: 120,
    }),

    // Copied onto the invoice request with the other details (hotcrm#3145).
    recipient_mobile: Field.phone({
      label: 'Recipient Mobile',
      group: 'recipient',
    }),

    receiving_email: Field.email({
      label: 'Recipient Email',
      group: 'recipient',
      description: 'Where an e-invoice is sent.',
    }),

    mailing_address: Field.textarea({
      label: 'Mailing Address',
      group: 'recipient',
      description: 'Where a paper invoice is posted.',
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
  },

  indexes: [
    { fields: ['crm_account'] },
  ],

  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
});
