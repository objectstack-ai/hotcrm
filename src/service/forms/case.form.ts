// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineForm } from '@objectstack/spec/ui';

/**
 * PUBLIC / ANONYMOUS — "Web-to-Case", a `form` item (ADR-0159).
 *
 * The public support form (Salesforce Web-to-Case equivalent). Hosted at
 * `/forms/support` and embeddable in a help center. Guests can ONLY submit —
 * the `guest_portal` profile denies read/edit/delete on `crm_case`. Internal
 * fields (status, origin, owner_id, SLA) are stamped by `case.hook.ts` after a
 * guest submission. `priority` is not on the form (#2368): a web case takes
 * the `low` option `crm_case.priority` declares `default: true`, and staff
 * re-triage it. Field defaults are applied before `beforeInsert`, so the hook
 * reads `priority` to derive `priority_rank`, and caps a guest's `critical`
 * at `high`.
 *
 * It was `formViews.web_to_case` on `case.view.ts` until #2843. The name is
 * the one it was served under then (`OBJECT.KEY`), and the public address is
 * unchanged, so a share link already handed out keeps working. The case's New
 * and Edit dialogs are not `form` items: they follow the object's field
 * groups (`case.object.ts`, #2820).
 */
export const WebToCaseForm = defineForm({
  name: 'crm_case.web_to_case',
  object: 'crm_case',
  type: 'simple',
  // The heading a visitor reads (#2284), translated under
  // `forms['crm_case.web_to_case'].title` — see `WebToLeadForm`.
  title: 'Contact Support',
  sections: [
    {
      name: 'how_can_we_help',
      label: 'How can we help?',
      // The hotline hint stands where every visitor reads it (#2368):
      // the form has no priority field to hang it on any more.
      description: 'For an urgent outage, call the service hotline.',
      columns: 1,
      fields: [
        // Who to answer (#2190): a web case carries no contact, so this
        // is the only reply address the agent gets. The email is required
        // here, like web-to-lead's — the door refuses a submission
        // without it — and optional on the object, so a staff-created
        // case needs neither.
        //
        // The labels are the visitor's (#2368): the object calls these
        // columns "Supplied Name" / "Supplied Email" because that is what
        // an agent reads on the case, while the person filling the form in
        // is the one supplying them.
        { field: 'supplied_name', label: 'Your name' },
        { field: 'supplied_email', required: true, label: 'Your email' },
        {
          field: 'subject',
          required: true,
          placeholder: 'Short summary of the issue',
        },
        {
          field: 'description',
          // A visitor gets a plain text box, not the staff markdown editor (#3108).
          widget: 'textarea',
          required: true,
          placeholder: 'Steps to reproduce, error messages, screenshots...',
        },
        {
          field: 'type',
          helpText: 'Pick the option that best matches your issue.',
        },
        // ⛔ No `priority` here (#2368, maintainer ruling: a guest picks at
        // most High). Critical escalates on insert and notifies the service
        // manager. 18.2.0 offers no per-form option subset: a form row's
        // `options` list parses and is served by `GET /forms/support`, but
        // the public renderer still lists all four object options, and the
        // door validates a posted value against the object, not the row.
        // So the ruling's fallback holds: the field is off the form, the
        // door's allow-list drops a posted `priority`, and the case takes
        // the object default (`low`). The guest branch of
        // `case_sla_defaults` also caps `critical` at `high`, for the day
        // this list moves.
      ],
    },
  ],
  sharing: {
    enabled: true,
    allowAnonymous: true,
    publicLink: '/forms/support',
  },
});
