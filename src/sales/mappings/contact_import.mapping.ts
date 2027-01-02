// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { defineMapping } from '@objectstack/spec/data';
import { DEPARTMENT_SYNONYMS, LEAD_SOURCE_SYNONYMS } from './_shared';

/**
 * Contact import mapping — see `account_import.mapping.ts` for the shared
 * notes on strict projection and on `mode` / `upsertKey` acting as defaults.
 *
 * Contact-specific things to know:
 *
 * - **Accounts first.** `crm_contact.crm_account` is a REQUIRED master-detail
 *   link, so the "Account Name" column must name an account that already
 *   exists. Import accounts before contacts; a row whose account cannot be
 *   resolved fails with `reference_not_found` and nothing is written for it.
 * - **Email is the business key.** It is `unique` on the object, and
 *   `crm_contact`'s hook lowercases it and rejects a second contact with
 *   the same address — so `upsertKey: ['email']` matches how the object
 *   already behaves rather than inventing a second notion of identity. The
 *   platform compares the cell with the stored address verbatim, so the entry
 *   lower-cases it first: without that, `Ada@Example.com` missed the contact
 *   holding `ada@example.com` and failed as a duplicate (#3005).
 *   Email is optional (#2683): a row with a blank Email matches no contact
 *   (not even one without an address) and is created, every run (measured
 *   on 19.0.0: the same two blank-email rows imported twice made four).
 * - Address: the template's five `Mailing …` columns stay as they are, and
 *   each one targets a part of the structured `mailing_address` field
 *   (`mailing_address.street`, …) — the customer's file did not change when
 *   the five flat `mailing_*` fields became one `Field.address()` (#1836).
 */
export const ContactImportMapping = defineMapping({
  name: 'crm_contact_import',
  label: 'Contact Import (CSV)',
  targetObject: 'crm_contact',
  sourceFormat: 'csv',
  mode: 'upsert',
  upsertKey: ['email'],

  fieldMapping: [
    { source: 'Salutation', target: 'salutation' },
    { source: 'First Name', target: 'first_name' },
    { source: 'Last Name', target: 'last_name' },

    // Required master-detail parent; resolved by account name.
    { source: 'Account Name', target: 'crm_account', transform: 'lookup' },

    { source: 'Title', target: 'title' },
    {
      source: 'Department',
      target: 'department',
      transform: 'map',
      params: { valueMap: DEPARTMENT_SYNONYMS },
    },
    // Lower-cased as the object's hook stores it, before the row is matched (#3005).
    { source: 'Email', target: 'email', transform: 'lowercase' },
    { source: 'Phone', target: 'phone' },
    { source: 'Mobile', target: 'mobile' },

    // Five template columns, one structured field: each column names a part
    // of `mailing_address`, and the import assembles the parts one row maps
    // into that field's single value.
    { source: 'Mailing Street', target: 'mailing_address.street' },
    { source: 'Mailing City', target: 'mailing_address.city' },
    { source: 'Mailing State', target: 'mailing_address.state' },
    { source: 'Mailing Postal Code', target: 'mailing_address.postalCode' },
    { source: 'Mailing Country', target: 'mailing_address.country' },

    {
      source: 'Lead Source',
      target: 'lead_source',
      transform: 'map',
      params: { valueMap: LEAD_SOURCE_SYNONYMS },
    },

    { source: 'Description', target: 'description' },

    // Owner-email resolution, the blank-cell fallback, and why a filled cell
    // needs `allowTransfer`: see the long note in `account_import.mapping.ts`.
    { source: 'Contact Owner Email', target: 'owner_id', transform: 'lookup' },
  ],
});
