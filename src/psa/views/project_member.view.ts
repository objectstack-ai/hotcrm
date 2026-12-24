// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Project Member views.
 *
 *   • All Project Members — who is staffed where.
 *   • No Rate Card (hotcrm#3097) — the same rows with no rate card, whose
 *     hours are booked at zero cost and zero bill (`time_entry_costing`). The
 *     Rate Card column stays, empty, so the card is set in place. It is a
 *     view of Staffing and not a menu entry: the person who staffs the
 *     project works there. Closed projects' rows stay in it, since their
 *     margin is overstated too. Its texts name no rate and no cost: a team
 *     member, who may not read the cost, can open it.
 *
 * Both are grouped by project, each project's people by name. Both `crm_project` and `person` are lookups, and a
 * sort on one orders by its stored id (#3103), so the names come from the
 * heading and from `person_name`, the stored copy of the person's name.
 */
export const ProjectMemberViews = defineView({
  list: {
    type: 'grid',
    name: 'all_project_members',
    label: 'All Project Members',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_project_member' },
    columns: [
      { field: 'person', width: 180, link: true, pinned: 'left' },
      { field: 'crm_project', width: 240 },
      { field: 'responsibility', width: 160 },
      { field: 'rate_card', width: 180 },
      { field: 'allocation_percent', width: 120, align: 'right' },
      { field: 'start_date', width: 120 },
      { field: 'end_date', width: 120 },
      { field: 'is_billable', width: 100, align: 'center' },
    ],
    grouping: { fields: [{ field: 'crm_project', order: 'asc', collapsed: false }] },
    sort: [{ field: 'person_name', order: 'asc' }],
    pagination: { pageSize: 50 },
  },

  listViews: {
    no_rate_card: {
      name: 'no_rate_card',
      type: 'grid',
      label: 'No Rate Card',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_project_member' },
      columns: [
        { field: 'person', width: 180, link: true, pinned: 'left' },
        { field: 'crm_project', width: 240 },
        { field: 'responsibility', width: 160 },
        { field: 'rate_card', width: 180 },
        { field: 'start_date', width: 120 },
        { field: 'end_date', width: 120 },
        { field: 'is_billable', width: 100, align: 'center' },
      ],
      // `is_empty`, not `is_null`: the filter chip a person reads says "Is empty".
      filter: [{ field: 'rate_card', operator: 'is_empty' }],
      grouping: { fields: [{ field: 'crm_project', order: 'asc', collapsed: false }] },
      sort: [{ field: 'person_name', order: 'asc' }],
      pagination: { pageSize: 50 },
      emptyState: {
        title: 'Nobody here is missing a rate card',
        message: 'Everyone staffed on the projects you can see has a rate card.',
      },
    },
  },
});
