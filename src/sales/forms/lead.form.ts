// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { defineForm } from '@objectstack/spec/ui';

/**
 * PUBLIC / ANONYMOUS — "Web-to-Lead", a `form` item (ADR-0159).
 *
 * Airtable-style public form hosted at `/forms/contact-us`. Embeddable via
 * iframe on a marketing site. Guests can ONLY submit (insert) — the
 * `guest_portal` profile denies read/edit/delete on `crm_lead`.
 *
 * Fields not on the form (status, lead_source, owner_id, rating) are stamped
 * by the `lead_automation` hook in `lead.hook.ts` after a guest submission.
 *
 * It was `formViews.web_to_lead` on `lead.view.ts` until #2843. The name is
 * the one it was served under then (`OBJECT.KEY`), and the public address is
 * unchanged, so a share link already handed out keeps working. The lead's
 * New and Edit dialogs are not `form` items: they lay a lead out by the
 * object's field groups (`lead.object.ts`, #2820).
 */
export const WebToLeadForm = defineForm({
  name: 'crm_lead.web_to_lead',
  object: 'crm_lead',
  type: 'simple',
  // The heading a visitor reads (#2284). Translated under
  // `forms['crm_lead.web_to_lead'].title`, which `GET /forms/:slug` serves in
  // the visitor's language; a form with no authored title has nothing to
  // translate, so it showed English or the object name.
  title: 'Contact Us',
  sections: [
    {
      name: 'tell_us_about_yourself',
      label: 'Tell us about yourself',
      columns: 2,
      fields: [
        // Neither name part is required on its own (#2684): a visitor fills
        // either one, and the lead's `person_name_required` rule refuses a
        // submission with both empty — a form entry cannot say "one of two".
        'first_name',
        'last_name',
        // One of the three is enough (#3275), judged like the name parts: by
        // the lead's own `email_or_phone_required` rule.
        { field: 'email', span: 'full' },
        'phone',
        'mobile',
        'title',
      ],
    },
    {
      name: 'about_your_company',
      label: 'About your company',
      columns: 2,
      fields: [
        { field: 'company', required: true, span: 'full' },
        'website',
        'industry',
        'number_of_employees',
        'annual_revenue',
      ],
    },
    {
      name: 'how_can_we_help',
      label: 'How can we help?',
      columns: 1,
      fields: [
        {
          field: 'description',
          required: true,
          placeholder: 'Briefly describe what you are looking for...',
          helpText: 'A sales representative will get back to you within one business day.',
        },
      ],
    },
  ],
  sharing: {
    enabled: true,
    allowAnonymous: true,
    publicLink: '/forms/contact-us',
  },
});
