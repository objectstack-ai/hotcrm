// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

/**
 * Where this module's projects sit among the record-page tabs of the app's
 * objects (hotcrm#2742).
 *
 * The opportunity and the order declare their tabs in `relatedLists`
 * (`src/sales/objects/account.object.ts` carries the note). They cannot name
 * a project: the app package's build does not know this module's objects. A
 * list a module brings and does not place shows after the lists the object
 * names; these entries keep the projects where they are today, the last list
 * before the attachments, in the served tab list rather than in the
 * fallback's. Disabled, the module takes the placement with its projects. On
 * the account and the contract the entry is there for the columns; it names no
 * position, so the projects come after the lists that are named and before
 * those nobody places (the account's cases and expense lists).
 */
export const RecordTabPlacements = [
  { extend: 'crm_opportunity', place: [{ list: 'crm_project', before: 'sys_attachment', columns: ['project_number', 'name', 'kind', 'status'] }] },
  { extend: 'crm_sales_order', place: [{ list: 'crm_project', before: 'sys_attachment', columns: ['project_number', 'name', 'kind', 'status', 'planned_end', 'project_manager'] }] },
  // The account's and the contract's projects keep the columns the project's link named before
  // spec 19.1 moved a related list's columns onto the parent.
  { extend: 'crm_account', place: [{ list: 'crm_project', columns: ['project_number', 'name', 'kind', 'status', 'planned_end', 'project_manager'] }] },
  { extend: 'crm_contract', place: [{ list: 'crm_project', columns: ['project_number', 'name', 'status', 'billing_type'] }] },
];
