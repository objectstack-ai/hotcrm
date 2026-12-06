// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect } from 'vitest';
import { CaseViews } from '../src/service/views/case.view';
import { WebToCaseForm } from '../src/service/forms/case.form';
import { Case } from '../src/service/objects/case.object';
import { dialogFields, fieldShows, newRecordOf } from './helpers/record-dialog';

/**
 * The case CREATE form offers only what a creator legitimately authors (#1214
 * item 3).
 *
 * ## What made this a defect rather than polish
 *
 * `crm_case.is_sla_violated`, `sla_due_date` and `first_response_date` are
 * `readonly: false` on the object, and `case.hook.ts` only FILLS `sla_due_date`
 * when the incoming row has none (`!input.sla_due_date && !ctx.previous...`).
 * Nothing strips them from a signed-in staff insert — the hook's field-nulling
 * branch is guarded by `isGuestSubmission`. So while these fields sat on the
 * create form, a creator could stamp a violated SLA onto a case AT INTAKE and
 * it persisted. That is authoring state the creator should never author.
 *
 * ## Where the create dialog's field set lives (19, #2820)
 *
 * Until 18.6 the console opened `view.form ?? view.formViews.default` for New
 * and Edit alike, so the case's one internal form WAS the create form and the
 * narrowing was its field list. Since objectstack#36425 the dialogs load no
 * internal form: they lay the case out by its field groups and follow the
 * rules on its fields. So the narrowing is now the fields' own: `showOnCreate:
 * false` on what waits for Edit, `uiReadonly` on what no person types, and
 * `visibleWhen` on Resolution (`case.object.ts`). `./helpers/record-dialog.ts`
 * reads those keys.
 *
 * ## What this suite pins — BOTH directions
 *
 * 1. REMOVAL — no lifecycle-maintained field is on the create form, and the
 *    form's authorable set is exactly the creator-legitimate set (closed, so a
 *    newly added writable lifecycle field fails here too).
 * 2. RETENTION — every field removed from the form still appears on the
 *    surface it legitimately belongs to (list columns, sort keys, the
 *    calendar's `startDateField`, the timeline's date fields, the record
 *    page). A pin that only checked the removal would go green on a change
 *    that gutted the views, which is the failure the #1214 ruling named.
 */

type AnyRec = Record<string, any>;

/** A form section's `fields` entry is either a bare name or `{ field }`. */
const fieldNamesOf = (section: AnyRec): string[] =>
  (section.fields ?? []).map((f: any) => (typeof f === 'string' ? f : f?.field)).filter(Boolean);

const objectFields = (Case as AnyRec).fields as Record<string, AnyRec>;

/**
 * A new case as the create dialog opens it: every select at its default. Only
 * `status` matters to a gate today (#2338 item 2).
 */
const NEW_CASE: AnyRec = newRecordOf(Case as AnyRec);

/**
 * The fields the CREATE dialog offers: for a new case, and for a record with
 * no keys at all (a gate must not depend on a default being filled in to stay
 * shut).
 */
const formFields = (): string[] => [
  ...new Set([...dialogFields(Case as AnyRec, 'create', NEW_CASE), ...dialogFields(Case as AnyRec, 'create', {})]),
];

/** Does the `resolution` field show for `record`? */
const resolutionShows = (record: AnyRec): boolean => fieldShows('resolution', objectFields.resolution, record);

/**
 * The fields a person raising a case actually has in hand. CLOSED on purpose:
 * adding a field to the create form is a decision, and it should be made here
 * as well as in the view.
 *
 * `case_number` is `readonly: true` on the object, so no dialog offers it.
 * `owner_id` is not here either: on 19 the dialogs offer no server-owned
 * ownership column, and an insert is stamped to its creator.
 */
const CREATOR_AUTHORABLE = new Set([
  'subject',
  'crm_account',
  'crm_contact',
  // What a web submitter typed (#2190): beside the contact, editable, never
  // required — a staff-created case links a contact and needs neither.
  'supplied_name',
  'supplied_email',
  'status',
  'priority',
  // What kind of request it is (#2369 row 6): the public support form asks a
  // guest for it, and a staff-created case saved `type: null` with no field
  // to set it.
  'type',
  'origin',
  'description',
]);

/**
 * Every field the create form used to carry that the LIFECYCLE owns, with the
 * writer that owns it and the surface it must keep.
 *
 * An empty `keeps` is a claim in its own right — the field is reachable from
 * NO surface in the roster below — and since #1428 it is asserted in that
 * direction too, not just documented. No field carries it today:
 * `first_response_date` did until #970 rewrote the record page's sections as
 * `fieldGroups` references, which put the `sla` group — and with it this
 * field — on the Details tab (maintainer ruling C: group membership decides).
 *
 * The other thing that used to produce an empty `keeps` was a field whose
 * surface was an OPEN PRODUCT QUESTION — `customer_rating` and
 * `customer_feedback` sat here on exactly that footing. The question was
 * answered rather than left open: #1428 retired both under ADR-0049
 * enforce-or-remove instead of giving them a surface, so their entries left
 * with the fields. ⛔ An empty `keeps` is therefore a statement about a field
 * that exists; a field with no surface AND no answer does not belong here.
 */
const LIFECYCLE_MAINTAINED: Record<string, { why: string; keeps: string[] }> = {
  // `created_date` left this roster with the field (#1992): it had no writer,
  // and the creation instant is the platform's `created_at`, which no form
  // ever offered. `case_timeline` starts on it — `test/case-creation-date.test.ts`.
  first_response_date: {
    why: '`event.hook.ts` is its single writer; shown on the record page through the `sla` group (#970)',
    keeps: ['detail.details'],
  },
  sla_due_date: {
    why: '`case.hook.ts` stamps it from the priority x account-tier matrix',
    keeps: [
      'list.columns',
      'list.sort',
      'sla_calendar.startDateField',
      'detail.highlights',
    ],
  },
  resolution_time_hours: {
    why: 'readonly on the object; derived at close',
    keeps: ['detail.details'],
  },
  is_sla_violated: {
    why: 'derived from the SLA sweep, never authored',
    // Off the highlights strip since #2369 row 6 (a boolean there is drawn as
    // a red "No" on every case on track): the flag is in the always-open `sla`
    // group on the Details tab, which since #2740 is where the breach shows.
    keeps: ['list.columns', 'detail.details'],
  },
  is_escalated: {
    // readonly since #1434 — stamped by `case_escalation`, `case_sla_monitor`
    // and the `case_escalation_stamp` sub-flow, all `runAs: 'system'`.
    why: 'readonly on the object; stamped by the escalation flows, never typed',
    keeps: ['escalated_cases.filter', 'detail.details'],
  },
  escalation_reason: {
    why: 'written alongside `is_escalated` by the escalation path',
    keeps: ['detail.details'],
  },
  resolution: {
    // On the one form since #2338 item 2, behind a status gate that keeps it
    // off the create dialog (`formFields` reads only what a new case shows).
    why: 'authored when CLOSING a case, not when raising one',
    keeps: ['detail.details'],
  },
  closed_date: { why: 'readonly on the object; stamped at close', keeps: ['case_timeline.endDateField'] },
  is_closed: {
    why: 'readonly on the object; derived from `status` on every write',
    // `my_open_cases.filter` was on this line until #1328 moved that view onto
    // `status not_in ['resolved', 'closed']`: the flag is derived as
    // `status === 'closed'` and never flips on `resolved`, so it could not
    // express the tab's own label. `case_workflow` keeps the flag — that kanban
    // is the lifecycle itself and `resolved` is a real swimlane on it. Both
    // facts are pinned in `test/live-work-predicate-parity.test.ts`.
    keeps: ['case_workflow.filter'],
  },
};

/** Field names reachable on each named surface OUTSIDE the create form. */
const surfaces = (): Record<string, Set<string>> => {
  const v = CaseViews as AnyRec;
  const list = v.list ?? {};
  const lv = v.listViews ?? {};
  const names = (arr: any[] | undefined, pick: (x: any) => any) =>
    new Set<string>((arr ?? []).map(pick).filter(Boolean));

  const detailFields = new Set<string>();
  const highlightFields = new Set<string>();
  // crm_case authors no record page since #2740 (its SLA banner went with
  // it), so the record page is the default page alone, drawn from crm_case's
  // metadata: the strip is the declared `highlightFields`
  // minus the title field, at most six (`deriveHighlightFields`); the body is
  // every visible field the header does not already draw, by field group (an
  // ungrouped field lands in a trailing section), and the status path takes
  // the stage field out of it.
  const declared = ((Case as AnyRec).highlightFields ?? []) as string[];
  for (const name of declared.filter((n) => n !== (Case as AnyRec).nameField).slice(0, 6)) highlightFields.add(name);
  for (const [name, f] of Object.entries(objectFields)) {
    if (f?.hidden === true || highlightFields.has(name) || name === 'status') continue;
    detailFields.add(name);
  }

  return {
    'list.columns': names(list.columns, (c: any) => (typeof c === 'string' ? c : c?.field)),
    'list.sort': names(list.sort, (s: any) => s?.field),
    'sla_calendar.startDateField': new Set([lv.sla_calendar?.calendar?.startDateField].filter(Boolean)),
    'case_timeline.startDateField': new Set([lv.case_timeline?.timeline?.startDateField].filter(Boolean)),
    'case_timeline.endDateField': new Set([lv.case_timeline?.timeline?.endDateField].filter(Boolean)),
    'case_workflow.filter': names(lv.case_workflow?.filter, (f: any) => f?.field),
    'my_open_cases.filter': names(lv.my_open_cases?.filter, (f: any) => f?.field),
    'escalated_cases.filter': names(lv.escalated_cases?.filter, (f: any) => f?.field),
    'detail.highlights': highlightFields,
    'detail.details': detailFields,
  };
};

describe('crm_case create form — removal direction', () => {
  it('declares no internal form: the dialogs follow the fields (#2820)', () => {
    // If the platform ever loads an internal form again, this is where the
    // reader is told the premise of this whole suite changed.
    const v = CaseViews as AnyRec;
    expect(v.form, 'an internal `form` steers nothing on 19 — the rules live on the fields').toBeUndefined();
    // No `formViews` at all since #2843: the one named form, the public
    // Web-to-Case, is a `form` item (ADR-0159), and a record form is not one.
    expect(v.formViews, 'no `formViews` either — a public form is a `form` item').toBeUndefined();
    expect(v.list?.addRecord, '`addRecord.formView` is read by no console code path — do not author it').toBeUndefined();
  });

  it('offers no lifecycle-maintained field', () => {
    const present = formFields().filter((f) => f in LIFECYCLE_MAINTAINED);
    expect(
      present,
      `create form offers lifecycle-maintained field(s): ${present
        .map((f) => `${f} (${LIFECYCLE_MAINTAINED[f].why})`)
        .join('; ')}`,
    ).toEqual([]);
  });

  it('its authorable set is exactly the creator-legitimate set', () => {
    expect(new Set(formFields())).toEqual(CREATOR_AUTHORABLE);
  });

  it('offers `crm_account` without requiring it — a web case carries none (#2060 item 4)', () => {
    // The Edit dialog is the same field set, and an agent claims a web case
    // through it (a move to In Progress). Measured on 18.0.0-next.1: with
    // `required` on the old form the console refused that save ("Please check
    // the highlighted fields: Account") while the server took the same PATCH.
    expect(formFields(), 'crm_account left the create dialog — this pin would judge nothing').toContain('crm_account');
    expect(objectFields.crm_account?.required === true, 'the case demands an account again').toBe(false);
    expect(objectFields.crm_account?.requiredWhen, 'the case demands an account again').toBeUndefined();
  });

  it('the public web-to-case form stays narrower still', () => {
    const fields = ((WebToCaseForm as AnyRec).sections ?? []).flatMap(fieldNamesOf);
    // The two `supplied_*` fields are who to answer (#2190); the public door
    // admits exactly this list, so a field added here is a field a guest writes.
    // `priority` left it in #2368: a guest may not choose Critical, and 18.2.0
    // has no per-form option subset (`web-to-case-guest-priority.test.ts`).
    expect(new Set(fields)).toEqual(new Set(['supplied_name', 'supplied_email', 'subject', 'description', 'type']));
  });

  it('the public form requires the reply address; the object requires neither supplied field (#2190)', () => {
    const entries: AnyRec[] = ((WebToCaseForm as AnyRec).sections ?? [])
      .flatMap((s: AnyRec) => s.fields ?? [])
      .map((f: unknown) => (typeof f === 'string' ? { field: f } : (f as AnyRec)));
    const entry = (name: string) => entries.find((f) => f.field === name);
    // `required` on the PUBLIC form entry is what the door judges, and only on an
    // entry with no `visibleWhen` / `hidden` — a gated one is skipped there.
    expect(entry('supplied_email')?.required, 'the public form no longer requires the reply address').toBe(true);
    expect(entry('supplied_email')?.visibleWhen, 'a gated required entry is not judged by the door').toBeUndefined();
    expect(entry('supplied_name'), 'the public form no longer asks for the name').toBeDefined();
    // Optional on the object: a staff-created case saves without either, and
    // no predicate requires them by origin (⛔ no `requiredWhen`).
    for (const name of ['supplied_name', 'supplied_email']) {
      expect(objectFields[name], `crm_case.${name} is not declared`).toBeDefined();
      expect(objectFields[name]?.required, `crm_case.${name} became required on the object`).not.toBe(true);
      expect(objectFields[name]?.requiredWhen, `crm_case.${name} gained a requiredWhen`).toBeUndefined();
      expect(objectFields[name]?.readonly, `crm_case.${name} became readonly — staff can no longer correct it`).not.toBe(true);
    }
    expect(objectFields.supplied_email?.type).toBe('email');
  });
});

describe('crm_case create form — retention direction', () => {
  const s = surfaces();

  for (const [field, { why, keeps }] of Object.entries(LIFECYCLE_MAINTAINED)) {
    it(`${field} keeps ${keeps.length ? keeps.join(' + ') : 'no human surface'}`, () => {
      for (const surface of keeps) {
        expect(s[surface], `unknown surface "${surface}" in the roster`).toBeDefined();
        expect(
          Array.from(s[surface]),
          `${field} left ${surface} — narrowing the create form must not strip the views (${why})`,
        ).toContain(field);
      }
      if (keeps.length === 0) {
        const found = Object.entries(s)
          .filter(([, names]) => names.has(field))
          .map(([surface]) => surface);
        expect(
          found,
          `${field} gained a surface (${found.join(', ')}) while its roster entry still claims none. ` +
            `That is a decision, not a detail — update the entry with the reason (${why})`,
        ).toEqual([]);
      }
    });
  }

  /**
   * ⛔ The tempting "fix" for the guard this change tripped
   * (`test/metadata-references.test.ts` → "fields the list views filter on are
   * editable in some form") is to mark a stamped flag `readonly` so the guard
   * skips it. This assertion is what stops someone doing that from the other
   * end.
   *
   * The reason is NOT the blanket this comment used to carry ("the platform
   * DROPS writes to readonly fields"). Measured in
   * `test/readonly-write-semantics.test.ts` on 17.1.0, re-measured there on
   * 17.2.0 (#1460) and re-measured again on 17.3.0 (#1676, the pin at the time),
   * same result every time: the strip is one branch of the
   * UPDATE path, `if (!opCtx.context?.isSystem)`, over CALLER-supplied keys —
   * so a `beforeUpdate` hook's own stamp survives it, an insert is exempt from
   * it entirely, and a FLOW write survives it exactly when the flow's
   * effective `runAs` is `'system'` (the engine defaults it to `'user'`).
   *
   * ⭐ NARROWED BY #1434, and the two fields that left did so for the RIGHT
   * reason. `is_escalated` / `escalated_date` used to be pinned here as
   * HARD-blocked, because the `escalate_case` screen flow wrote them while
   * running as the USER. The maintainer-approved ruling (decision batch #21 ②)
   * removed that cause instead of documenting it: the stamp moved into the
   * dedicated `runAs: 'system'` `case_escalation_stamp` sub-flow, reached by a
   * `subflow` node, so `escalate_case` still runs as the acting agent and both
   * columns are now honestly `readonly: true`. They are consequently NOT
   * pinned as writable any more — pinning them so would now be the false
   * statement. The forward direction is pinned instead, in
   * `test/readonly-write-semantics.test.ts`.
   *
   * `is_sla_violated` remains, and its rationale never depended on the
   * platform: its only writer, `case_sla_monitor`, is `runAs: 'system'` and
   * would survive a `readonly` declaration. It stays pinned because flipping
   * it is a real decision about the seed/profile/form surfaces — not a
   * shortcut for silencing a guard, which is the move this pin exists to
   * block.
   *
   * ⛔ Do not re-add an escalation field to this list to make a user-context
   * write land. That is #1434 re-opened; the answer was a `subflow` node.
   */
  it('the flow-stamped SLA flag stays declarable — i.e. NOT readonly', () => {
    for (const name of ['is_sla_violated']) {
      expect(
        objectFields[name]?.readonly,
        `${name} must stay writable — see the note above: flipping it is a decision ` +
          'about its authoring surfaces, not a way to skip a guard. Its writer is ' +
          'runAs:"system" and would survive readonly, so the platform is not the ' +
          'obstacle (measured, test/readonly-write-semantics.test.ts).',
      ).not.toBe(true);
    }
  });

  /**
   * #1428 — `internal_notes` was the third field that left with the Resolution
   * section, and unlike the nine above it kept NO surface: not a list column,
   * not a filter, not a section on the record page. It is staff prose somebody
   * has to type, so "no human surface" was never a design, and this is the pin
   * that keeps its replacement surface from being refactored away silently.
   *
   * BOTH directions, and the second is the load-bearing one: it belongs on the
   * record page (inline edit on the Details tab) and it must stay OFF the
   * create dialog (`showOnCreate: false`, #2820) — the one thing that cannot
   * be done to fix a missing edit surface is to put the field back at intake,
   * where `case.hook.ts`'s guest branch nulls the column anyway.
   */
  it('internal_notes is authorable on the record page and nowhere at intake (#1428)', () => {
    expect(
      Array.from(s['detail.details']),
      'internal_notes lost its only authoring surface — see #1428; do not solve it on the create form',
    ).toContain('internal_notes');
    expect(
      formFields(),
      'internal_notes is not an intake field: the guest branch of case.hook.ts nulls it',
    ).not.toContain('internal_notes');
  });

  it('the queue still sorts on the SLA deadline', () => {
    const sort = ((CaseViews as AnyRec).list?.sort ?? []).map((x: any) => x.field);
    expect(sort).toContain('sla_due_date');
  });
});

/**
 * The Edit dialog offers Resolution once the status says the case is being
 * resolved (#2338 item 2), by the field's own `visibleWhen` since #2820.
 *
 * `resolution_required_for_closed` refuses a closed case with no resolution,
 * and the dialog offers Status "Closed". With Resolution off it, that save was
 * a dead end: refused with "Resolution is required when closing a case", and
 * nothing to fill in. A new case is `new`, so the field is gated rather than
 * always on; the removal direction above already pins that a new case does
 * not show it. The gate also holds for a case that already carries one, so a
 * reopened case keeps its resolution on screen.
 */
describe('crm_case edit dialog — Resolution when closing (#2338 item 2)', () => {
  const STATUSES: string[] = (objectFields.status?.options ?? []).map((o: AnyRec) => o.value);

  it('the object refuses a closed case with no resolution, so the dialog that offers Closed must offer the field', () => {
    const rule = ((Case as AnyRec).validations ?? []).find((v: AnyRec) => v.name === 'resolution_required_for_closed');
    expect(rule, 'resolution_required_for_closed is gone: this suite judges nothing').toBeDefined();
    expect(STATUSES).toEqual(expect.arrayContaining(['resolved', 'closed']));
    expect(dialogFields(Case as AnyRec, 'edit', { ...NEW_CASE, status: 'closed' }), 'the Edit dialog no longer offers Resolution').toContain('resolution');
  });

  it.each(['resolved', 'closed'])('shows on a case moved to %s', (status) => {
    expect(resolutionShows({ ...NEW_CASE, status })).toBe(true);
  });

  it('stays off for every other status, for a new case and for a record with no status', () => {
    const others = STATUSES.filter((s) => s !== 'resolved' && s !== 'closed');
    expect(others.length).toBeGreaterThan(3);
    for (const status of others) expect(resolutionShows({ status }), status).toBe(false);
    expect(NEW_CASE.status).toBe('new');
    expect(resolutionShows(NEW_CASE)).toBe(false);
    expect(resolutionShows({})).toBe(false);
  });

  it('stays on for a reopened case that carries a resolution, and off for a blank one', () => {
    expect(resolutionShows({ status: 'in_progress', resolution: 'Reset the token.' })).toBe(true);
    expect(resolutionShows({ status: 'in_progress', resolution: '' })).toBe(false);
  });

  it('is not required on the field: the object asks for it on closed only', () => {
    expect(objectFields.resolution?.required === true).toBe(false);
    expect(objectFields.resolution?.requiredWhen).toBeUndefined();
  });
});
