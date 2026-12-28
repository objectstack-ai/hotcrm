// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P } from '@objectstack/spec';
import { ObjectSchema, Field } from '@objectstack/spec/data';

/**
 * Event — a first-class interaction record (#592).
 *
 * # Why this object exists
 *
 * The CRM could not answer *"what happened with this customer, and when?"*.
 * `crm_task.type` offered a `meeting` value with no start time, no end time,
 * no location and no attendees, and `log_meeting` stuffed the attendee list
 * into a JSON string inside `sys_activity.metadata` — a payload no list view
 * can filter, no dataset can group by, and no report can count.
 *
 * `crm_event` is the queryable half of that story: one row per interaction
 * that occupies a slot on someone's calendar, whether it already happened (a
 * logged call) or is booked for next Tuesday (a scheduled meeting).
 *
 * # The Task / Event split
 *
 * `crm_task` stays what it was — something a rep still *owes* someone, due on
 * a date. `crm_event` is something that *occurs*, between two timestamps, with
 * people in the room. The two objects deliberately do NOT merge: a to-do list
 * sorted by due date and a calendar scaled by duration are different surfaces,
 * and every CRM that collapsed them ended up with a "duration" column that is
 * null on 90% of rows.
 *
 * Emails are the third shape and stay out: an email is not a calendar slot, so
 * `send_email` keeps writing `sys_email` + `sys_activity` (it does now also
 * stamp contact recency — see `contact.actions.ts`).
 *
 * # `status` is what makes the churn signal honest
 *
 * Only a `held` event bumps `crm_account.last_activity_date` /
 * `crm_lead.last_contacted_date` (see `event.hook.ts`). A meeting *booked* for
 * next quarter is not an interaction that happened, and letting it reset the
 * recency clock is precisely how an "at risk" report learns to lie.
 */
export const Event = ObjectSchema.create({
  name: 'crm_event',
  label: 'Event',
  pluralLabel: 'Events',
  icon: 'calendar-days',
  color: 'teal',
  description: 'Meetings, calls and other scheduled interactions with customers',

  // ADR-0090 D1/D7: OWD is an authored decision. Mirrors `crm_task`: an event
  // is a personal activity record, owned by the rep who ran it.
  sharingModel: 'private',

  // Change Owner (#2697, ruled B on the PR): offered only while the event is
  // Planned, so a booked meeting can be handed to a colleague. Once it is
  // Held, Cancelled or No Show it is a record of what happened to whoever
  // owned it, so it offers none. The predicate is total: an absent status
  // (the page's first render) offers it.
  userActions: {
    transfer: {
      visibleWhen: P`!(has(record.status) && record.status != "planned")`,
    },
  },

  fieldGroups: [
    { key: 'basic',    label: 'Event Information', icon: 'info' },
    { key: 'schedule', label: 'Schedule',          icon: 'calendar' },
    { key: 'related',  label: 'Related Records',   icon: 'link' },
    { key: 'outcome',  label: 'Outcome',           icon: 'clipboard-check', collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'crm_event_attendee', columns: ['crm_contact', 'crm_lead', 'sys_user', 'external_name', 'attendee_type', 'response', 'is_organizer'] },
    '*',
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

    // ─── Event Information ────────────────────────────────────────────
    subject: Field.text({
      group: 'basic',
      label: 'Subject',
      required: true,
      storage: { notNull: true },
      searchable: true,
      maxLength: 255,
    }),

    type: Field.select({
      group: 'basic',
      label: 'Event Type',
      required: true,
      storage: { notNull: true },
      // Field-level default, not just the option flag: the option `default`
      // only preselects in some form surfaces, so a quick-create opened from a
      // related list left this required field blank (same defect crm_task.status
      // carries a note about).
      defaultValue: 'meeting',
      // Distinct from crm_task.type on purpose: a Task is something a rep still
      // owes someone, an Event is an interaction that occupies a slot on the
      // calendar. `email` is therefore absent here (an email is not a meeting
      // slot; it stays a `sys_email` + `sys_activity` pair) and `webinar` /
      // `onsite_visit` are present, because those are the meeting shapes a rep
      // books. Also the `kind` discriminator the per-object activity actions
      // stamp on the row they insert (#592).
      options: [
        { label: 'Meeting',      value: 'meeting',       color: '#4169E1', default: true },
        { label: 'Call',         value: 'call',          color: '#00AA00' },
        { label: 'Demo',         value: 'demo',          color: '#9370DB' },
        { label: 'Webinar',      value: 'webinar',       color: '#FFA500' },
        { label: 'Onsite Visit', value: 'onsite_visit',  color: '#0EA5E9' },
        { label: 'Other',        value: 'other',         color: '#808080' },
      ],
    }),

    status: Field.select({
      group: 'basic',
      label: 'Status',
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      defaultValue: 'planned',
      // The `planned` → `held` transition is what separates "a meeting is
      // booked" from "an interaction happened", and only the second one bumps
      // `crm_account.last_activity_date` (see `event.hook.ts`). Without that
      // split a meeting booked for next quarter would reset the churn clock today.
      options: [
        { label: 'Planned',   value: 'planned',   color: '#4169E1', default: true },
        { label: 'Held',      value: 'held',      color: '#00AA00' },
        { label: 'Cancelled', value: 'cancelled', color: '#999999' },
        { label: 'No Show',   value: 'no_show',   color: '#FF4500' },
      ],
    }),

    description: Field.markdown({
      group: 'basic',
      label: 'Description',
    }),

    // ─── Schedule ─────────────────────────────────────────────────────
    start_datetime: Field.datetime({
      group: 'schedule',
      label: 'Start',
      required: true,
      storage: { notNull: true },
    }),

    end_datetime: Field.datetime({
      group: 'schedule',
      label: 'End',
    }),

    all_day: Field.boolean({
      group: 'schedule',
      label: 'All Day Event',
      defaultValue: false,
    }),

    // Derived in `event.hook.ts` from start/end. NOT `readonly`: the field is
    // also what the activity actions supply directly when a rep logs a call
    // that took 20 minutes, and a readonly field is stripped from any write
    // whose CALLER supplied the key (#2948) — including an action body running
    // under the rep's own context. Derivation inside this object's own
    // before-hook is unaffected either way (the strip keys off the caller's
    // payload, not the post-hook document), so leaving it writable costs
    // nothing and keeps `log_call` honest.
    duration_minutes: Field.number({
      group: 'schedule',
      label: 'Duration (minutes)',
      min: 0,
      scale: 0,
    }),

    location: Field.text({
      group: 'schedule',
      label: 'Location',
      maxLength: 255,
      description: 'Room, address, or meeting link',
    }),

    // ─── Related Records (polymorphic, same shape as crm_task) ─────────
    related_to_type: Field.select({
      group: 'related',
      label: 'Related To Type',
      // The list shared with crm_task — `src/sales/picklists/related_to_type.picklist.ts`.
      picklist: 'related_to_type',
    }),

    related_to_account: Field.lookup('crm_account', {
      group: 'related',
      label: 'Related Account',
    }),

    related_to_contact: Field.lookup('crm_contact', {
      group: 'related',
      label: 'Related Contact',
      // Once the event names its account only that account's contacts are
      // offered: see `crm_task.related_to_contact` (#2677).
      lookupFilters: [
        { field: 'crm_account', operator: 'eq', value: { $record: 'related_to_account' } },
      ],
    }),

    related_to_opportunity: Field.lookup('crm_opportunity', {
      group: 'related',
      label: 'Related Opportunity',
      // A lost deal is not offered, and once the event names its account only
      // that account's deals are: see `crm_task.related_to_opportunity` (#2573).
      lookupFilters: [
        { field: 'stage', operator: 'ne', value: 'closed_lost' },
        { field: 'crm_account', operator: 'eq', value: { $record: 'related_to_account' } },
      ],
    }),

    related_to_lead: Field.lookup('crm_lead', {
      group: 'related',
      label: 'Related Lead',
      // A lead's list of events (#2382), drawn by the default record page now
      // that the lead's authored page retired. These are the columns that page
      // named: when, then whether it happened, right after the subject — at a
      // narrow window the list shows about three columns before it scrolls
      // sideways. The row order is the event's default list view sort, which
      // the record page inherits; no key here orders it.
      // Since spec 19.1 these columns are written on the parent, where it places this list (hotcrm#3035).
    }),

    related_to_case: Field.lookup('crm_case', {
      group: 'related',
      label: 'Related Case',
    }),

    // ─── Outcome ──────────────────────────────────────────────────────
    outcome_notes: Field.markdown({
      group: 'outcome',
      label: 'Outcome Notes',
      description: 'What was agreed, and what happens next',
    }),

    // No `is_past` / `is_upcoming` boolean. A write-time snapshot of "has this
    // happened yet" is stale the moment the clock passes it, and the app has
    // already been burnt by exactly that (`crm_task.is_overdue` — see the
    // `overdue_tasks` view's label note). `status` is the authored, non-decaying
    // signal; the upcoming view adds a read-time `start_datetime >= {now}` cut
    // beside it (#2393), which is computed per query and so cannot go stale.
  },

  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
  },

  indexes: [
    { fields: ['start_datetime'] },
    { fields: ['owner_id'] },
    { fields: ['status'] },
    { fields: ['related_to_account'] },
    { fields: ['related_to_opportunity'] },
  ],

  // ADR-0079: `nameField` names the real field holding the record title.
  nameField: 'subject',
  highlightFields: ['subject', 'type', 'status', 'start_datetime', 'owner_id'],
  searchableFields: ['subject', 'location'],

  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded, so the
  // rule returns a verdict even when the merged record has no such key. See
  // AGENTS.md "Validation predicates must be TOTAL" and
  // test/object-validation-predicates.test.ts, which fails the build otherwise.
  validations: [
    {
      name: 'end_after_start',
      type: 'script',
      severity: 'error',
      message: 'The end time must be after the start time',
      // BOTH guards, on both operands, because they answer different hazards
      // (AGENTS.md "Validation predicates must be TOTAL"):
      //   · `has(...)`  — absent key. On a driver that stores only the columns
      //     a row was written with, an absent `end_datetime` aborts the whole
      //     predicate under strict CEL, and from 17.0.0-rc.2 that abort REJECTS
      //     the save rather than skipping the rule (#4649).
      //   · `!= null`   — present-but-null. `dyn<null> < dyn` aborts too, and
      //     `has()` says nothing about it.
      // An ordering comparison needs both; neither substitutes for the other.
      condition: P`has(record.start_datetime) && has(record.end_datetime) && record.start_datetime != null && record.end_datetime != null && !isBlank(record.end_datetime) && record.end_datetime < record.start_datetime`,
    },
    {
      name: 'related_to_required',
      type: 'script',
      severity: 'warning',
      message: 'At least one related record should be selected',
      condition: P`(!has(record.related_to_account) || isBlank(record.related_to_account)) && (!has(record.related_to_contact) || isBlank(record.related_to_contact)) && (!has(record.related_to_opportunity) || isBlank(record.related_to_opportunity)) && (!has(record.related_to_lead) || isBlank(record.related_to_lead)) && (!has(record.related_to_case) || isBlank(record.related_to_case))`,
    },
  ],
});
