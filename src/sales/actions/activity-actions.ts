// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import * as salesObjects from '../objects';

/**
 * Activity-logging actions — `log_call`, `log_meeting`, `schedule_meeting`.
 *
 * (It was `src/actions/global.actions.ts` until the ADR-0130 layout: nothing
 * here is a *global* action, and nothing can be — see the dispatcher note on
 * `objectName` below. The name now says what it builds.)
 *
 * # Why the factory lives in the SALES package
 *
 * Four of the five host objects — `crm_lead`, `crm_contact`, `crm_account`,
 * `crm_opportunity` — are sales', as is the `crm_event` every action writes.
 * The fifth, `crm_case`, is service's, and under plan item 7 a source more than
 * one package needs takes the lowest package all its consumers depend on. So
 * the factory is here and `src/service/actions/case-activity.actions.ts`
 * instantiates the case triple from it along the service -> sales edge. One
 * copy, never two.
 *
 * # The two rules this family exists to hold
 *
 *  1. **Scope.** The actions are GENERATED per object: one registered action
 *     per (kind × object). ⛔ Never pin an activity action to a single object,
 *     and never author one without an `objectName` — the runtime keys the
 *     registry on `<objectName>:<action.name>` and the dispatcher probes
 *     `<objectName>` first, so a single-object action is unreachable from every
 *     other object a rep sells to, and an object-less one is unreachable
 *     everywhere.
 *  2. **Shape.** Each of these actions inserts a real `crm_event`, real
 *     `crm_event_attendee` rows, and keeps the timeline entry purely as the
 *     unified-timeline pointer (ADR-0052 `source_object` / `source_id`) to that
 *     event. ⛔ Never move that structure back into a `metadata` JSON blob: a
 *     blob is not data — no view filters it, no dataset groups by it, no report
 *     counts it.
 *
 * # The timeline entry goes through the platform's door
 *
 * The entry is added with `ctx.activity.append` (capability `activity.append`),
 * never a raw insert into `sys_activity`: the activity feed is an append-only
 * object its platform service writes. The door stamps the actor (the acting
 * user, with the platform's display name), the organization, the time and the
 * origin, reads the record and the event in the caller's own scope, and holds
 * the timeline's bounds (a 500-character summary, a 255-character label,
 * 8,000 characters of metadata as JSON).
 *
 * # Live platform workaround
 *
 * `schedule_meeting` collects its start as a `date` + `time` PAIR rather than
 * as one `datetime` param, because a `datetime` action param cannot be
 * submitted from the Console at all (objectstack-ai/objectstack#5061). Both the
 * body and the param list carry the full reasoning and the revert instruction.
 *
 * The recency bubble (`crm_account.last_activity_date`,
 * `crm_lead.last_contacted_date`, `crm_contact.last_contacted_date`) is
 * deliberately NOT written here. It hangs off `crm_event`'s own hook, so an
 * event created from the calendar, from an import, or from a future flow bumps
 * recency exactly like one created from this button. One writer, not one per
 * entry point.
 */

/**
 * `objectName` → the object's DECLARED `nameField`, derived from the object
 * definitions rather than hand-listed.
 *
 * ⛔ Never stamp `record_label` from `ctx.record?.name`: `name` is not the
 * display field on almost anything here — most objects declare a different
 * `nameField` (`display_title`, `full_name`, `subject`, `contract_number`, …)
 * and have no `name` column at all, so the label lands `null`.
 *
 * Deriving the map keeps it correct when an object retargets its `nameField`.
 * The lookup happens at AUTHORING time (each action knows its own object), so
 * the body carries the resolved field name rather than a table it could miss
 * on.
 *
 * The object definitions are passed IN rather than imported here, because the
 * five host objects no longer live in one directory: `crm_case` is service's.
 * A package hands {@link activityActionsFor} its own object barrel, so the map
 * is still derived from the real definition of the object being bound and no
 * package reaches into another's.
 */
type NameFieldSource = { name?: unknown; nameField?: unknown };

const nameFieldMap = (objectDefs: Record<string, NameFieldSource>): Record<string, string> =>
  Object.fromEntries(
    Object.values(objectDefs)
      .filter(
        (o): o is { name: string; nameField: string } =>
          typeof o?.name === 'string' && typeof o?.nameField === 'string',
      )
      .map((o) => [o.name, o.nameField]),
  );

/**
 * The objects a rep can log an interaction against, and the `crm_event`
 * lookup that records the link.
 *
 * The keys are exactly `crm_event.related_to_type`'s options (the
 * `related_to_type` picklist), and the values exactly the `related_to_*`
 * lookups that back them. `test/activity-actions.test.ts` pins that agreement
 * against the object definition, so adding a sixth `related_to_*` field
 * without extending this map fails in CI instead of producing an action that
 * writes an event linked to nothing.
 */
export const ACTIVITY_TARGETS: Record<string, string> = {
  crm_lead: 'related_to_lead',
  crm_contact: 'related_to_contact',
  crm_account: 'related_to_account',
  crm_opportunity: 'related_to_opportunity',
  crm_case: 'related_to_case',
};


/** JS string literal, safely quoted for splicing into a body source. */
const lit = (value: string): string => JSON.stringify(value);

/**
 * The authored difference between one activity action and the next.
 *
 * Everything the variants share lives in {@link activityAction}; this type is
 * the complete list of what a variant is still allowed to differ on. ⛔ Never
 * hand-copy one variant into another: `log_call` and `log_meeting` were
 * near-verbatim copies once — identical bodies apart from a summary prefix and
 * a metadata key — and drifted into disagreeing about whether `duration` is
 * required.
 */
type ActivitySpec = {
  name: string;
  label: string;
  icon: string;
  /** `crm_event.type` for the row this action writes. */
  eventType: string;
  /** `crm_event.status`: `held` for something that happened, `planned` for a booking. */
  eventStatus: 'held' | 'planned';
  /**
   * The timeline summary, as the two sentences the action declares under
   * `texts` (objectstack#34374): `summary` when no duration was given,
   * `summary_timed` when one was. The body asks for them with `ctx.text`, so
   * the summary is written in the ORGANIZATION's language, never the clicking
   * rep's, because everyone who opens the record reads it (#2582). The
   * translations sit at `objects.<object>._actions.<action>.texts.<key>.message`
   * in each locale pack (`<locale>/_shared.ts`, spread onto every target).
   */
  summary: { untimed: string; timed: string };
  /** Subject used when the user submits the form with the field blank. */
  defaultSubject: string;
  subjectLabel: string;
  notesLabel: string;
  /** Booked-in-the-future variants collect a start date + wall clock and a location. */
  collectsSchedule?: boolean;
  successMessage: string;
};

/**
 * Build one activity action, bound to one object.
 *
 * `duration` is OPTIONAL everywhere. It was `required: true` for calls and
 * `required: false` for meetings with nothing documenting the split; optional
 * is the direction that keeps every form submittable, and it is the one the
 * body is written for.
 */
function activityAction(spec: ActivitySpec, objectName: string, nameField: string): Action {
  const relatedField = ACTIVITY_TARGETS[objectName];
  if (!relatedField) {
    throw new Error(
      `activityAction: '${objectName}' is not an activity target — extend ACTIVITY_TARGETS ` +
        'together with crm_event.related_to_type and its related_to_* lookup.',
    );
  }
  return {
    name: spec.name,
    label: spec.label,
    // Object-scoped, one registration per object. The runtime registers a body
    // action under `<objectName>:<name>` and the dispatcher probes
    // `<objectName>` then `*`; a body action with no objectName lands under a
    // 'global' key nothing ever probes ("Action 'log_call' on object '*' not
    // found", verified 2026-07-28). ⛔ Never author an object-less body action.
    objectName,
    icon: spec.icon,
    // script, not modal: modal submits die on GET /api/v1/meta/object/<target>
    // → 400 in 16.1.0; script actions POST /api/v1/actions/... and execute.
    type: 'script',
    body: {
      language: 'js',
      source: `
      const OBJECT_NAME = ${lit(objectName)};
      const RELATED_FIELD = ${lit(relatedField)};
      const NAME_FIELD = ${lit(nameField)};
      const EVENT_TYPE = ${lit(spec.eventType)};
      const EVENT_STATUS = ${lit(spec.eventStatus)};

      const record = ctx.record ?? {};
      const recordId = ctx.recordId ?? record.id ?? null;
      const userId = ctx.user?.id ?? null;
      const nowIso = new Date().toISOString();

      const subject = input.subject ? String(input.subject) : ${lit(spec.defaultSubject)};
      // The one judged duration (hotcrm#2812): the event's duration_minutes,
      // its end time (derived in event.hook.ts) and the timeline summary all
      // read this value, so they cannot disagree. Omitted means 0 (no
      // duration); a given value is a whole number of minutes from 1 to
      // DURATION_MAX, else the action is refused before anything is written.
      const DURATION_MAX = 1440;
      const durationGiven = input.duration !== undefined && input.duration !== null && input.duration !== '';
      const duration = durationGiven ? Number(input.duration) : 0;
      if (durationGiven && !(Number.isInteger(duration) && duration >= 1 && duration <= DURATION_MAX)) {
        throw Object.assign(new Error('activity action: duration ' + String(input.duration) + ' is outside 1..' + DURATION_MAX), {
          code: 'VALIDATION_FAILED',
          params: { max: DURATION_MAX },
        });
      }
      const notes = input.notes ? String(input.notes) : '';
      const location = input.location ? String(input.location) : '';

      // The timeline summary, in the organization's language (#2582), asked
      // for BEFORE anything is written: \`ctx.text\` rejects when the
      // organization's Localization setting cannot be read, and that must not
      // leave an event behind without its timeline entry. The duration goes
      // in as text, so no number formatter decides how it reads.
      const summary = duration
        ? await ctx.text('summary_timed', { subject: subject, duration: String(duration) })
        : await ctx.text('summary', { subject: subject });

      // A booking states its own start; a log is "just now".
      //
      // WORKAROUND for objectstack-ai/objectstack#5061 — the start is collected
      // as a CALENDAR DAY + a WALL CLOCK (\`start_date\` / \`start_time\`) and
      // joined here, instead of as one \`type: 'datetime'\` param. A datetime
      // param is unusable from the Console: it renders as a zone-less
      // \`<input type="datetime-local">\` and POSTs the raw value
      // ("2026-08-10T15:00"), which the runtime's action-param validator rejects
      // with 400 "expected an ISO-8601 instant with explicit zone" — no user
      // input can pass. \`date\` and \`time\` are the two param types whose
      // renderer output ("YYYY-MM-DD" / "HH:MM") the validator accepts verbatim,
      // so the pair is submittable where the single datetime never was.
      //
      // TIMEZONE: the wall clock is interpreted as **UTC**, and both param
      // labels say so. UTC is the only zone this body can apply deterministically
      // — the sandbox context carries no user or org timezone (\`ctx.user\` is
      // id/name/email), and reading the server's local zone would make the same
      // input mean different instants on different hosts and in tests. Everything
      // else this app writes is likewise a UTC instant (\`new Date().toISOString()\`).
      //
      // When #5061 lands (the Console serializing datetime-local in the
      // browser's zone), this reverts to ONE \`type: 'datetime'\` param and the
      // zone becomes the user's own — see \`collectsSchedule\` in this file.
      let startIso = nowIso;
      const startDate = input.start_date ? String(input.start_date).trim() : '';
      if (startDate) {
        const startTime = input.start_time ? String(input.start_time).trim() : '00:00';
        // 'HH:MM' and 'HH:MM:SS' are both shapes the validator lets through.
        const clock = startTime.length === 5 ? startTime + ':00' : startTime;
        const parsed = new Date(startDate + 'T' + clock + '.000Z');
        // An unparseable value falls back to now rather than writing NaN into a
        // required column.
        if (!isNaN(parsed.getTime())) startIso = parsed.toISOString();
      }

      // 1. the interaction itself, as a queryable record.
      const eventDoc = {
        subject: subject,
        type: EVENT_TYPE,
        status: EVENT_STATUS,
        start_datetime: startIso,
        // Load-bearing, not decoration: an action body executes with
        // isSystem: true (runtime buildActionExecutionContext), which
        // short-circuits the security middleware — so the insert-time
        // auto-stamp of owner_id never fires here. Omitting it would land the
        // interaction ownerless, i.e. invisible in "My …" and uneditable under
        // a private OWD (#548, the #622 failure mode).
        owner_id: userId,
        related_to_type: OBJECT_NAME,
      };
      if (duration > 0) eventDoc.duration_minutes = duration;
      if (location) eventDoc.location = location;
      if (notes) eventDoc.description = notes;
      if (recordId) eventDoc[RELATED_FIELD] = recordId;
      const event = await ctx.api.object('crm_event').insert(eventDoc);
      const eventId = event?.id ?? null;

      // 2. attendees, as rows — the point of #592.
      // A multi-lookup param may arrive as an array or, on a surface that
      // renders it single-valued, as one scalar. Normalising both is not a
      // lenient parse of authored metadata: it is the console's own input
      // shape, which this body does not control.
      const toList = (v) => {
        if (v === null || v === undefined || v === '') return [];
        return Array.isArray(v) ? v : [v];
      };
      const attendees = [];
      if (userId) {
        attendees.push({ attendee_type: 'user', sys_user: userId, is_organizer: true, response: 'accepted' });
      }
      // The record the action was fired from IS an attendee when it is a
      // person. On an account / opportunity / case it is not, so nothing is
      // invented for it — the event's related_to_* link already records it.
      if (OBJECT_NAME === 'crm_contact' && recordId) {
        attendees.push({ attendee_type: 'contact', crm_contact: recordId, response: 'no_response' });
      }
      if (OBJECT_NAME === 'crm_lead' && recordId) {
        attendees.push({ attendee_type: 'lead', crm_lead: recordId, response: 'no_response' });
      }
      for (const c of toList(input.attendee_contacts)) {
        attendees.push({ attendee_type: 'contact', crm_contact: String(c), response: 'no_response' });
      }
      for (const u of toList(input.attendee_users)) {
        attendees.push({ attendee_type: 'user', sys_user: String(u), response: 'no_response' });
      }

      const seen = {};
      const attendeeIds = [];
      for (const a of attendees) {
        const who = a.sys_user ?? a.crm_contact ?? a.crm_lead ?? '';
        const key = a.attendee_type + ':' + who;
        if (seen[key]) continue;
        seen[key] = true;
        const doc = Object.assign({}, a, { crm_event: eventId, invited_date: nowIso });
        const row = await ctx.api.object('crm_event_attendee').insert(doc);
        if (row?.id) attendeeIds.push(row.id);
      }

      // 3. the unified-timeline pointer, through the activity door.
      // \`metadata\` no longer carries the attendee list: it is a display hint
      // beside a real record now, not the record itself. ADR-0052
      // source_object/source_id is the queryable drill to the crm_event row.
      // The door stamps the actor and the origin; the summary and the label are
      // held to the timeline's column bounds, and the notes in the hint to a
      // share of its metadata bound (the full notes are the event's description).
      let activity = null;
      if (recordId) {
        const entry = {
          object: OBJECT_NAME,
          recordId: String(recordId),
          type: EVENT_STATUS === 'held' ? 'completed' : 'scheduled',
          summary: summary.slice(0, 500),
          metadata: {
            kind: EVENT_TYPE,
            duration_minutes: duration,
            notes: notes.slice(0, 4000),
            attendee_count: attendeeIds.length,
          },
        };
        // #514 item 2: the object's DECLARED nameField, not a hardcoded name.
        const label = record[NAME_FIELD];
        if (label !== null && label !== undefined && label !== '') entry.recordLabel = String(label).slice(0, 255);
        if (eventId) entry.source = { object: 'crm_event', id: String(eventId) };
        activity = await ctx.activity.append(entry);
      }

      // 4. SLA first-response stamp — NOT here. #575 B2 originally stamped
      // \`crm_case.first_response_date\` from this body, which meant the metric
      // was only ever written when the interaction was recorded through the two
      // buttons this factory builds; an event created any other way left it
      // null, under a comment asking every future author to remember. #595
      // moved the stamp to \`event_activity_bubble\` in
      // \`src/sales/objects/event.hook.ts\`, which already fires on exactly the
      // condition that matters ("a held event, on its transition into held")
      // and already resolves \`related_to_case\`. Step 1 above writes that
      // event, so this action still stamps the case — through one writer
      // instead of a convention. Do not reintroduce a copy here: two writers
      // racing on a "first" timestamp is how it becomes a "last" one.

      return { eventId: eventId, activityId: activity?.id ?? null, attendeeIds: attendeeIds };
    `,
      capabilities: ['api.write', 'activity.append'],
      timeoutMs: 5000,
    },
    texts: {
      summary: { message: spec.summary.untimed, params: ['subject'] },
      summary_timed: { message: spec.summary.timed, params: ['subject', 'duration'] },
    },
    refusals: {
      VALIDATION_FAILED: {
        message: 'Enter the duration as a whole number of minutes from 1 to {{max}}.',
        status: 400,
        params: ['max'],
      },
    },
    locations: ['record', 'record_related'],
    params: [
      {
        name: 'subject',
        label: spec.subjectLabel,
        type: 'text',
        required: true,
      },
      // WORKAROUND objectstack-ai/objectstack#5061 — one `type: 'datetime'`
      // param ("Starts At") is what this WANTS to be, and it is unusable: the
      // Console renders it as a zone-less `<input type="datetime-local">` and
      // POSTs the raw value, which the action-param validator rejects with a
      // 400 (`expected an ISO-8601 instant with explicit zone`). The renderer's
      // output shape and the validator's accepted shape do not intersect, so
      // NO user input can submit the action — reproduced from both the list-row
      // menu and the record header.
      //
      // `date` and `time` are the two param types where they DO intersect: the
      // Console renders native `<input type="date">` / `<input type="time">`
      // pickers (`ui-components` DateField / TimeField, both emitting
      // `e.target.value` verbatim) and the validator's `CalendarDateValueSchema`
      // /`ClockTimeValueSchema` accept exactly `YYYY-MM-DD` and `HH:MM`. Two
      // native pickers are also better UX than one free-text box, which is the
      // other shape that would have submitted.
      //
      // The zone is stated in the LABELS, not in `helpText`: the Console's
      // action-param form forwards only name/label/type/required/placeholder/
      // options/multiple/accept/maxSize to the field widget, so a `helpText`
      // here would never reach the user.
      //
      // REVERT WHEN #5061 LANDS: back to
      //   { name: 'start', label: 'Starts At', type: 'datetime', required: true }
      // and drop the join in the body above.
      ...(spec.collectsSchedule
        ? ([
            { name: 'start_date', label: 'Start Date (UTC)', type: 'date', required: true },
            { name: 'start_time', label: 'Start Time (UTC)', type: 'time', required: true },
            { name: 'location', label: 'Location', type: 'text', required: false },
          ] as NonNullable<Action['params']>)
        : []),
      {
        name: 'duration',
        label: 'Duration (minutes)',
        type: 'number',
        required: false,
      },
      // Two typed lookups, not one free-text box: the platform has no
      // polymorphic picker, and typed lookups produce queryable rows where a
      // text box produces a comma-separated sentence nothing can filter on.
      {
        name: 'attendee_contacts',
        label: 'Contact Attendees',
        type: 'lookup',
        reference: 'crm_contact',
        multiple: true,
        required: false,
        // Says what the body does with the record itself (#2369 row 8): on a
        // contact or a lead that person is added as an attendee (the attendees
        // step above) while this picker stays empty. One sentence true on all
        // five objects, because the locale packs share one params block.
        // Not a prefill: on 18.2.0 the dialog got no row from the record
        // header or the list row menu, so `defaultFromRow` filled nothing and
        // a `{{ record.x }}` hole printed raw (measured on 18.2.0;
        // objectstack#27434, closed 2026-10-30). On 18.6.0 the dialog does get
        // the row from both doors and a `defaultFromRow` param is filled
        // (measured on `qualify_lead`, #2754); this picker was not re-measured
        // and is unchanged.
        helpText: 'The contact or lead you log this on is added automatically. Add anyone else here.',
      },
      {
        name: 'attendee_users',
        label: 'Internal Attendees',
        type: 'lookup',
        reference: 'sys_user',
        multiple: true,
        required: false,
      },
      {
        name: 'notes',
        label: spec.notesLabel,
        type: 'textarea',
        required: false,
      },
    ],
    successMessage: spec.successMessage,
    refreshAfter: true,
  };
}

const LOG_CALL_SPEC: ActivitySpec = {
  name: 'log_call',
  label: 'Log a Call',
  icon: 'phone',
  eventType: 'call',
  eventStatus: 'held',
  summary: { untimed: '{{ subject }}', timed: '{{ subject }} ({{ duration }} min)' },
  defaultSubject: 'Untitled Call',
  subjectLabel: 'Call Subject',
  notesLabel: 'Call Notes',
  successMessage: 'Call logged successfully!',
};

const LOG_MEETING_SPEC: ActivitySpec = {
  name: 'log_meeting',
  label: 'Log a Meeting',
  icon: 'calendar-check',
  eventType: 'meeting',
  eventStatus: 'held',
  summary: { untimed: 'Meeting: {{ subject }}', timed: 'Meeting: {{ subject }} ({{ duration }} min)' },
  defaultSubject: 'Untitled Meeting',
  subjectLabel: 'Meeting Subject',
  notesLabel: 'Meeting Notes',
  successMessage: 'Meeting logged successfully!',
};

const SCHEDULE_MEETING_SPEC: ActivitySpec = {
  name: 'schedule_meeting',
  label: 'Schedule a Meeting',
  icon: 'calendar-plus',
  eventType: 'meeting',
  // `planned`, and that is the whole difference that matters: a booking must
  // NOT reset the customer's recency clock (see event.hook.ts).
  eventStatus: 'planned',
  summary: {
    untimed: 'Meeting scheduled: {{ subject }}',
    timed: 'Meeting scheduled: {{ subject }} ({{ duration }} min)',
  },
  defaultSubject: 'Untitled Meeting',
  subjectLabel: 'Meeting Subject',
  notesLabel: 'Agenda',
  collectsSchedule: true,
  successMessage: 'Meeting scheduled!',
};

/** The three activity kinds, in the order they appear on a record header. */
export const ACTIVITY_SPEC_NAMES = ['log_call', 'log_meeting', 'schedule_meeting'] as const;

const ACTIVITY_SPECS: ActivitySpec[] = [LOG_CALL_SPEC, LOG_MEETING_SPEC, SCHEDULE_MEETING_SPEC];

/**
 * The three activity actions for ONE host object — the factory every package
 * with an activity target calls.
 *
 * Returned keyed by kind rather than as a list, so the named exports below read
 * as themselves and a caller cannot pick the wrong index. Each package calls
 * this ONCE per host object and exports the three it gets back, so a page that
 * imports `LogCallAction` and the barrel that registers it hold the SAME
 * object: two structurally-identical actions under one `<objectName>:<name>`
 * registry key is a duplicate registration the runtime warns about, and one of
 * them silently loses.
 *
 * `objectDefs` is the calling package's object barrel — see the note on
 * {@link nameFieldMap} for why the definitions arrive as an argument.
 */
export const activityActionsFor = (
  objectName: string,
  objectDefs: Record<string, NameFieldSource>,
): Record<(typeof ACTIVITY_SPEC_NAMES)[number], Action> => {
  // `?? 'name'` only fires for an object that declares no nameField at all,
  // which no business object in this app does.
  const nameField = nameFieldMap(objectDefs)[objectName] ?? 'name';
  const built = ACTIVITY_SPECS.map((spec) => activityAction(spec, objectName, nameField));
  return Object.fromEntries(built.map((a) => [a.name, a])) as Record<
    (typeof ACTIVITY_SPEC_NAMES)[number],
    Action
  >;
};

/*
 * The family, named. `src/sales/actions/index.ts` re-exports exactly these —
 * the stack is built from `Object.values(actions)`, so every export it forwards
 * must be one Action, never a list of them.
 *
 * Spelled out rather than looped for grep-ability: "which surface can log a
 * call on a lead?" has to be answerable with one search, and AGENTS.md trades
 * verbosity for exactly that everywhere else too.
 */
const leadActivityActions = activityActionsFor('crm_lead', salesObjects);
const contactActivityActions = activityActionsFor('crm_contact', salesObjects);
const accountActivityActions = activityActionsFor('crm_account', salesObjects);
const opportunityActivityActions = activityActionsFor('crm_opportunity', salesObjects);

export const LeadLogCallAction: Action = leadActivityActions.log_call;
export const LeadLogMeetingAction: Action = leadActivityActions.log_meeting;
export const LeadScheduleMeetingAction: Action = leadActivityActions.schedule_meeting;

export const ContactLogCallAction: Action = contactActivityActions.log_call;
export const ContactLogMeetingAction: Action = contactActivityActions.log_meeting;
export const ContactScheduleMeetingAction: Action = contactActivityActions.schedule_meeting;

export const AccountLogCallAction: Action = accountActivityActions.log_call;
export const AccountLogMeetingAction: Action = accountActivityActions.log_meeting;
export const AccountScheduleMeetingAction: Action = accountActivityActions.schedule_meeting;

export const OpportunityLogCallAction: Action = opportunityActivityActions.log_call;
export const OpportunityLogMeetingAction: Action = opportunityActivityActions.log_meeting;
export const OpportunityScheduleMeetingAction: Action = opportunityActivityActions.schedule_meeting;

/*
 * The `crm_case`-scoped triple is NOT built here. `crm_case` is the service
 * package's object, so service instantiates it from this factory — see
 * `src/service/actions/case-activity.actions.ts`, which keeps the original
 * `LogCallAction` / `LogMeetingAction` / `CaseScheduleMeetingAction` export
 * names, which the service barrel and its tests import. (The case's record
 * page named them in its header until #2382; the default page's header
 * reads every placed action itself.)
 */

// ⛔ Never add a global (object-less) body action here: it registers under the
// 'global' key the dispatcher never probes — see the note on `objectName`
// above. CSV export in particular needs no action at all; the list grids'
// built-in `exportOptions: ['csv', 'xlsx']` already cover it.
