// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';

export const Task = ObjectSchema.create({
  name: 'crm_task',
  label: 'Task',
  pluralLabel: 'Tasks',
  icon: 'check-square',
  color: 'purple',
  // The record header draws one button (#2720 item 3): Complete. Every other
  // action of the task is in the header's ⋯ menu.
  actionLayout: { record: { pinned: ['complete_task'] } },
  description: 'Activities and to-do items',

  // ADR-0090 D1/D7: OWD is an authored decision. Personal activity records.
  sharingModel: 'private',

  // Every other business object with a detail page groups its fields; task was
  // one of the two that did not, so its detail page fell back to one flat grid
  // where the five polymorphic `related_to_*` lookups and the recurrence
  // machinery sat inline with the subject. The keys mirror the sections the
  // task form already uses (Task / Related Records / Recurrence & Effort) so
  // the two surfaces agree.
  fieldGroups: [
    { key: 'basic',      label: 'Task Information', icon: 'info' },
    { key: 'scheduling', label: 'Scheduling',       icon: 'calendar' },
    // No 'assignment' group: the assignee (`owner_id`) was its only member, and
    // the synthesized detail page hoists it into the highlight strip — so the
    // group rendered on forms and never on detail pages
    // (`field-group-shadowed`). It lives in `basic` alongside
    // subject/status/priority instead.
    { key: 'related',    label: 'Related Records',  icon: 'link' },
    { key: 'recurrence', label: 'Recurrence',       icon: 'refresh-ccw', collapse: 'collapsed' },
    { key: 'effort',     label: 'Progress & Effort', icon: 'activity',   collapse: 'collapsed' },
    { key: 'system',     label: 'System',           icon: 'database',    collapse: 'collapsed' },
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Assigned To',
      group: 'basic',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    // Task Information
    subject: Field.text({
      group: 'basic',
      label: 'Subject',
      required: true,
      storage: { notNull: true },
      searchable: true,
      maxLength: 255,
    }),
    
    description: Field.markdown({
      group: 'basic',
      label: 'Description',
    }),
    
    // Task Management
    status: Field.select({
      group: 'basic',
      label: 'Status',
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      // Field-level default, not just the option flag: the option `default`
      // only preselects in some form surfaces, so a quick-create modal opened
      // from a related list left this required field blank and the rep had to
      // pick "Not Started" by hand every time.
      defaultValue: 'not_started',
      // Lifecycle `kind` (#2326): Completed is the won end. There is no
      // cancelled value, so nothing is `lost`; Deferred is postponed, not
      // abandoned, and stays `open`.
      options: [
        { label: 'Not Started', value: 'not_started', color: '#808080', kind: 'open', default: true },
        { label: 'In Progress', value: 'in_progress', color: '#FFA500', kind: 'open' },
        { label: 'Waiting', value: 'waiting', color: '#FFD700', kind: 'open' },
        { label: 'Completed', value: 'completed', color: '#00AA00', kind: 'won' },
        { label: 'Deferred', value: 'deferred', color: '#999999', kind: 'open' },
      ]
    }),

    priority: Field.select({
      group: 'basic',
      label: 'Priority',
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      // `normal` is the default rather than `low`: a rep filing a to-do has
      // made no priority judgement, and defaulting everything to Low made the
      // field meaningless (nothing ever sorted above the noise).
      defaultValue: 'normal',
      options: [
        { label: 'Low', value: 'low', color: '#4169E1' },
        { label: 'Normal', value: 'normal', color: '#00AA00', default: true },
        { label: 'High', value: 'high', color: '#FFA500' },
        { label: 'Urgent', value: 'urgent', color: '#FF0000' },
      ]
    }),

    // Sortable ordinal for `priority` — see crm_case.priority_rank. Sorting on
    // the select itself compares raw strings (normal > low > high > urgent),
    // which pushes urgent work to the bottom of the to-do queue.
    //
    // `0` is the UNRANKED sentinel, identical to crm_case.priority_rank. ⛔ It
    // must stay identical on both: a differing sentinel orders the same unknown
    // priority differently on the two objects, and `2` here would make an
    // unranked task indistinguishable from a genuine `normal`.
    priority_rank: Field.number({
      label: 'Priority Rank',
      readonly: true,
      defaultValue: 0,
    }),

    type: Field.select({
      group: 'basic',
      label: 'Task Type',
      // The one task-type list. The schedule_followup screen
      // (`src/sales/flows/schedule-followup.flow.ts`) renders this field's own
      // options rather than a copy — it had drifted to a 5-value copy missing
      // `other` (#490). A single field owns it, so it is inline rather than a
      // shared `picklist` (#2000).
      options: [
        { label: 'Call', value: 'call' },
        { label: 'Email', value: 'email' },
        { label: 'Meeting', value: 'meeting' },
        { label: 'Follow-up', value: 'follow_up' },
        { label: 'Demo', value: 'demo' },
        { label: 'Other', value: 'other' },
      ],
    }),
    
    // Dates
    due_date: Field.date({
      group: 'scheduling',
      label: 'Due Date',
    }),
    
    reminder_date: Field.datetime({
      group: 'scheduling',
      label: 'Reminder Date/Time',
    }),
    
    completed_date: Field.datetime({
      group: 'scheduling',
      label: 'Completed Date',
      readonly: true,
    }),
    
    // Related To (Polymorphic relationship - can link to multiple object types)
    related_to_type: Field.select({
      group: 'related',
      label: 'Related To Type',
      // The list shared with crm_event — `src/sales/picklists/related_to_type.picklist.ts`.
      // This field used to carry a hand-copied five-value list of its own.
      picklist: 'related_to_type',
    }),
    
    related_to_account: Field.lookup('crm_account', {
      group: 'related',
      label: 'Related Account',
    }),
    
    related_to_contact: Field.lookup('crm_contact', {
      group: 'related',
      label: 'Related Contact',
      // Once the activity names its account, only that account's contacts are
      // offered (#2677); with no account yet the platform leaves the
      // `{ $record }` entry out and every contact is offered. No `orEmpty`: a
      // contact's `crm_account` is its required master, so none has no account.
      // The picker narrows the choice only; a write is not refused by it.
      lookupFilters: [
        { field: 'crm_account', operator: 'eq', value: { $record: 'related_to_account' } },
      ],
    }),
    
    related_to_opportunity: Field.lookup('crm_opportunity', {
      group: 'related',
      label: 'Related Opportunity',
      // A lost deal is not offered (#2573): an activity is logged against work
      // still going on, or a won deal's delivery and follow-up, never against
      // a deal that ended lost. Once the activity names its account, only that
      // account's deals are offered; with no account yet the platform leaves
      // the `{ $record }` entry out and every open or won deal is offered.
      // The picker narrows the choice only; a write is not refused by it.
      lookupFilters: [
        { field: 'stage', operator: 'ne', value: 'closed_lost' },
        { field: 'crm_account', operator: 'eq', value: { $record: 'related_to_account' } },
      ],
      // The lead's, the deal's and the case's list of tasks (#2382). Their
      // authored record pages each drew an Open Tasks list; the default page
      // draws this FK's list instead, so the scope and the columns live here.
      // The filter is the open half of `status` (Completed is the one `won`
      // option, the rest are `open`); the badge count reads the same filter.
      // The columns are the ones those pages named, which equal this object's
      // `highlightFields` today and are written out so a change to that strip
      // does not move these lists.
      relatedListFilter: { status: { $ne: 'completed' } },
      relatedListColumns: ['subject', 'status', 'priority', 'due_date', 'owner_id'],
    }),
    
    related_to_lead: Field.lookup('crm_lead', {
      group: 'related',
      label: 'Related Lead',
      // Open tasks only, these columns: see `related_to_opportunity`.
      relatedListFilter: { status: { $ne: 'completed' } },
      relatedListColumns: ['subject', 'status', 'priority', 'due_date', 'owner_id'],
    }),
    
    related_to_case: Field.lookup('crm_case', {
      group: 'related',
      label: 'Related Case',
      // Open tasks only, these columns: see `related_to_opportunity`.
      relatedListFilter: { status: { $ne: 'completed' } },
      relatedListColumns: ['subject', 'status', 'priority', 'due_date', 'owner_id'],
    }),
    
    // Recurrence (for recurring tasks)
    is_recurring: Field.boolean({
      group: 'recurrence',
      label: 'Recurring Task',
      defaultValue: false,
    }),
    
    recurrence_type: Field.select({
      group: 'recurrence',
      label: 'Recurrence Type',
      options: [
        { label: 'Daily', value: 'daily' },
        { label: 'Weekly', value: 'weekly' },
        { label: 'Monthly', value: 'monthly' },
        { label: 'Yearly', value: 'yearly' },
      ]
    }),
    
    recurrence_interval: Field.number({
      group: 'recurrence',
      label: 'Recurrence Interval',
      defaultValue: 1,
      min: 1,
    }),
    
    recurrence_end_date: Field.date({
      group: 'recurrence',
      label: 'Recurrence End Date',
    }),
    
    // Flags
    is_completed: Field.boolean({
      group: 'system',
      label: 'Is Completed',
      defaultValue: false,
      readonly: true,
    }),
    
    is_overdue: Field.boolean({
      group: 'system',
      label: 'Is Overdue',
      defaultValue: false,
      readonly: true,
    }),

    // Set by the `task_due_reminder` schedule flow once a reminder has fired
    // (the sweep de-dups on `reminder_date`, which it clears; this flag is the
    // audit trail), and defaulted to `false` by `task.hook.ts` on insert.
    //
    // NOT readonly — but the old reason here ("16.x drops flow writes to
    // readonly fields") does not survive measurement. Taken on 17.1.0,
    // RE-TAKEN on 17.2.0 (#1460) and RE-CONFIRMED on 17.3.0 (#1676) — the pin
    // at each of those takings; not re-taken on 17.4.0 (PR #1814, #1807) or
    // 17.5.0 — same verdict all three times: `task_due_reminder`
    // declares `runAs: 'system'`, so its write WOULD survive a
    // `readonly: true`.
    //
    // ⚠️ The other half of that reason EXPIRED at 17.4.0 and is ⛔ NOT
    // renumbered here: "the insert path is exempt from the strip" held through
    // 17.3.0 and was reversed as a declared BREAKING change — the retirement
    // is recorded in the INSERT-path section of
    // `test/readonly-write-semantics.test.ts` (#1429) and in
    // `campaign_member.object.ts`. Neither half moves this field, which is not
    // `readonly` at all. Left writable as-is; flipping it is a separate
    // decision, not a comment fix. `uiReadonly` (#2820) is not that flip: it
    // only keeps the flag off the console's editing surfaces, as the retired
    // internal form did, and every server write keeps it.
    reminder_sent: Field.boolean({
      group: 'system',
      label: 'Reminder Sent',
      defaultValue: false,
      uiReadonly: true,
    }),

    /**
     * Which automation opened this task, as a stable key — the one way that
     * automation finds its own task again (#2494, #2522).
     *
     * The title of an automatic task is TEXT, written in the organization's
     * language (`ctx.text` in a hook, the text envelope in a flow), so no
     * title shape names the task in every organization. The readers match
     * this key instead:
     *
     *   - `case_escalation` — `case_status_side_effects` opens it, and
     *     `case_close_escalation_task` completes it when the case closes
     *     (`src/service/objects/case.hook.ts`);
     *   - `stalled_deal` — the stall sweep's idempotency gate
     *     (`src/sales/flows/opportunity-stagnation.flow.ts`);
     *   - `contract_renewal:<contract id>` — the renewal sweep's gate, one open
     *     reminder per contract (`src/sales/flows/contract-renewal.flow.ts`).
     *
     * A task a person creates carries none. `hidden` keeps a machine-owned
     * column out of forms and pickers. ⛔ Not `readonly`: since 17.4.0 the
     * engine strips a readonly column from a non-system caller's INSERT, and
     * the escalation task is inserted as the escalating agent
     * (`test/readonly-write-semantics.test.ts`, INSERT path), so the key would
     * be dropped and the close would never find the task.
     */
    automation_key: Field.text({
      group: 'system',
      label: 'Automation Key',
      description: 'Which automation opened this task. Written by that automation; never edit.',
      hidden: true,
      maxLength: 100,
    }),

    // Progress
    progress_percent: Field.percent({
      group: 'effort',
      label: 'Progress (%)',
      min: 0,
      max: 100,
      defaultValue: 0,
      description: 'How far along the task is. Always 100 on a Completed task and 0 on a Not Started one; in between, the figure you give. Reopening a completed task sets it back to 0.',
    }),
    
    // No time tracking. `estimated_hours` / `actual_hours` were declared and
    // inert: no rollup summed them onto a case or an opportunity, no variance
    // report compared them, and nothing warned when actual overran estimate.
    // Effort on a task is `progress_percent`, which the task views do read.
  },
  
  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
  },
  
  // Database indexes for performance
  indexes: [
    { fields: ['status'] },
    { fields: ['priority'] },
    { fields: ['owner_id'] },
    { fields: ['due_date'] },
  ],
  
  // ADR-0079: render-only `titleFormat` retired in favor of `nameField`,
  // which names the real field holding the record title (here: `subject`).
  nameField: 'subject',
  highlightFields: ['subject', 'status', 'priority', 'due_date', 'owner_id'],
  
  // Removed: list_views and form_views belong in UI configuration, not object definition
  
  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded, so the
  // rule returns a verdict even when the merged record has no such key. See
  // AGENTS.md "Validation predicates must be TOTAL" and
  // test/object-validation-predicates.test.ts, which fails the build otherwise.
  validations: [
    {
      name: 'completed_date_required',
      type: 'script',
      severity: 'error',
      message: 'Completed date is required when status is Completed',
      condition: P`has(record.status) && record.status == "completed" && (!has(record.completed_date) || isBlank(record.completed_date))`,
    },
    {
      name: 'recurrence_fields_required',
      type: 'script',
      severity: 'error',
      message: 'Recurrence type is required for recurring tasks',
      condition: P`has(record.is_recurring) && record.is_recurring == true && (!has(record.recurrence_type) || isBlank(record.recurrence_type))`,
    },
    {
      name: 'related_to_required',
      type: 'script',
      severity: 'warning',
      message: 'At least one related record should be selected',
      condition: P`(!has(record.related_to_account) || isBlank(record.related_to_account)) && (!has(record.related_to_contact) || isBlank(record.related_to_contact)) && (!has(record.related_to_opportunity) || isBlank(record.related_to_opportunity)) && (!has(record.related_to_lead) || isBlank(record.related_to_lead)) && (!has(record.related_to_case) || isBlank(record.related_to_case))`,
    },
  ],
  
  // ⚠️ No `workflows[]` here, and none is possible: object `workflows[]` were
  // removed from the platform. Field updates live in this object's `*.hook.ts`;
  // scheduled status flips and notifications live in `src/*/flows/*.flow.ts`.
});
