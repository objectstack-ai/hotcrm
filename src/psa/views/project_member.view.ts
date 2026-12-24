// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';

/**
 * Project Member views: who is staffed where, grouped by project, each
 * project's people by name. Both `crm_project` and `person` are lookups, and a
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
});
