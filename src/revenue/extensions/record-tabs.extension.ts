// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { OpportunityLineTotalFields } from './opportunity-line-total.extension';

/**
 * Where this module's quotes sit among the record-page tabs of the app's
 * objects (hotcrm#2742).
 *
 * The account and the opportunity declare their tabs in `relatedLists`
 * (`src/sales/objects/account.object.ts` carries the note). They cannot name
 * a quote: the app package's build does not know this module's objects. A list
 * a module brings and does not place shows after the lists the object names;
 * these entries keep the quotes where they are today instead, and keep that
 * position in the served tab list rather than in the fallback's.
 * Disabled, the module takes the placement with its quotes.
 */
export const RecordTabPlacements = [
  // Among the account's own records, right after its orders.
  { extend: 'crm_account', place: [{ list: 'crm_quote', after: 'crm_sales_order', columns: ['quote_number', 'name', 'status', 'total_price'] }] },
  // After the opportunity's tasks, before its attachments. The module's one
  // entry for the opportunity, so it also carries the Pre-Discount Amount
  // (`opportunity-line-total.extension.ts`, hotcrm#2952).
  { extend: 'crm_opportunity', place: [{ list: 'crm_quote', after: 'crm_task', columns: ['quote_number', 'name', 'crm_account', 'status', 'total_price'] }, { list: 'crm_opportunity_line_item', columns: ['crm_product', 'quantity', 'unit_price', 'total_price'] }], fields: OpportunityLineTotalFields },
  // The contact's quotes take the columns the quote's contact link named
  // before spec 19.1 moved a related list's columns onto the parent.
  { extend: 'crm_contact', place: [{ list: 'crm_quote', columns: ['quote_number', 'name', 'crm_account', 'status', 'total_price'] }] },
];
