// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Hook, HookContext } from '@objectstack/spec/data';
import type { HookApi } from './_hook-api';

/**
 * One attendee row per person per event, whichever door writes it (#2802).
 *
 * Log a Call / Log a Meeting skip a person already on the list they are
 * building (`activity-actions.ts` keys each row by type and party), but the
 * object held no such rule, so the event's Event Attendees panel's **New**,
 * an import and `POST /api/v1/data/crm_event_attendee` each answered 201 for
 * the same contact, lead or user twice. The panel then listed the person
 * twice, its count read one more, and the two rows could carry different
 * responses, so "meetings this contact attended" counted the meeting twice.
 *
 * The same two layers as `campaign_member_unique` (#2498), which this mirrors:
 *
 *   - this hook refuses a second row for the same contact, the same lead or
 *     the same user on the same event, naming the person and the event (409
 *     `DUPLICATE_VALUE`, declared in `refusals` so a zh-CN, ja-JP or es-ES
 *     caller reads it in their language). It runs on every write, system
 *     writes included, on an insert and on an edit that moves an attendee;
 *   - the object's three `unique: 'organization'` indexes catch the one case
 *     a hook cannot, two adds racing past this read at once.
 *
 * A contact, a lead and a user are separate people here: the same human
 * added once as a lead and once as a contact holds two rows, as the action
 * counts them. An External attendee is a free-text name, and two guests can
 * share a name, so it is not judged here (the maintainer ruled option 1 on #2802).
 *
 * Rows already stored: the hook judges only the write in hand, so a tenant
 * that already holds duplicates keeps them, edits them as before, and only a
 * NEW duplicate is refused. The platform builds a unique index only over rows
 * that obey it: over existing duplicates it logs the conflicting groups and
 * leaves that index unbuilt until they are removed (ADR-0120 D4). The install
 * or upgrade itself is not refused.
 */
const eventAttendeeUnique: Hook = {
  name: 'event_attendee_unique',
  object: 'crm_event_attendee',
  events: ['beforeInsert', 'beforeUpdate'],
  priority: 150,
  description: 'Refuse a second attendee row for the same contact, lead or user on the same event, naming both.',
  refusals: {
    DUPLICATE_VALUE: {
      message: '{{ person }} is already an attendee of {{ event }}. Open that attendee instead of adding another.',
      status: 409,
      params: ['person', 'event'],
    },
  },
  handler: async (ctx: HookContext) => {
    const api = ctx.api as HookApi | undefined;
    if (!api) return;
    const input = ctx.input ?? {};
    const previous = (ctx.previous ?? {}) as Record<string, unknown>;
    const idOf = (value: unknown): string => {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && typeof (value as Record<string, unknown>).id === 'string') {
        return String((value as Record<string, unknown>).id);
      }
      return '';
    };
    // The three party columns a duplicate is judged on; `external_name` is
    // free text and is not one of them (see the header).
    const parties = ['crm_contact', 'crm_lead', 'sys_user'];
    // An edit is judged only when it moves the attendee: a key the write does
    // not carry, or carries unchanged (an edit form re-sends every field),
    // moves nothing, so an existing duplicate stays editable.
    if (ctx.event === 'beforeUpdate') {
      const moves = ['crm_event', ...parties].some(
        (key) => key in input && idOf(input[key]) !== idOf(previous[key]),
      );
      if (!moves) return;
    }
    const pick = (key: string): string => idOf(key in input ? input[key] : previous[key]);
    const eventId = pick('crm_event');
    // An attendee names exactly one party (`attendee_type_exclusive`), so the
    // first one filled is the one; a row naming two is that rule's to refuse.
    const column = parties.find((key) => pick(key) !== '') ?? '';
    if (!eventId || !column) return;
    const partyId = pick(column);
    const selfId = idOf(previous.id ?? input.id);
    const twins = (await api.object('crm_event_attendee').find({
      where: { crm_event: eventId, [column]: partyId }, fields: ['id'], top: 2,
    })).filter((a) => idOf(a.id) !== selfId);
    if (twins.length === 0) return;

    let person = '';
    if (column === 'crm_lead') {
      const lead = await api.object('crm_lead').findOne({ where: { id: partyId }, fields: ['id', 'first_name', 'last_name'] });
      const first = typeof lead?.first_name === 'string' ? lead.first_name : '';
      const last = typeof lead?.last_name === 'string' ? lead.last_name : '';
      person = `${first} ${last}`.trim() || 'This lead';
    } else if (column === 'crm_contact') {
      const contact = await api.object('crm_contact').findOne({ where: { id: partyId }, fields: ['id', 'full_name'] });
      person = typeof contact?.full_name === 'string' && contact.full_name !== '' ? contact.full_name : 'This contact';
    } else {
      const user = await api.object('sys_user').findOne({ where: { id: partyId }, fields: ['id', 'name'] });
      person = typeof user?.name === 'string' && user.name !== '' ? user.name : 'This user';
    }
    const event = await api.object('crm_event').findOne({ where: { id: eventId }, fields: ['id', 'subject'] });
    // The event as its title names it: the subject alone.
    const title = typeof event?.subject === 'string' && event.subject !== '' ? event.subject : 'this event';
    const err = new Error(`${person} is already an attendee of ${title}. Open that attendee instead of adding another.`) as Error & {
      code: string;
      params: Record<string, string>;
    };
    err.code = 'DUPLICATE_VALUE';
    err.params = { person, event: title };
    throw err;
  },
};

export default [eventAttendeeUnique];
