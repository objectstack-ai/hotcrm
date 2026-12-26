// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { EmailTemplatePack } from './_bundle';

/**
 * English (en-US) — the sales package's notification templates.
 *
 * Per-locale file, one language each, assembled in `crm.email-template.ts` —
 * the same convention `src/sales/translations/` already follows for the UI
 * locale packs.
 *
 * Every string here began as the text its `notify` node already sent, with the
 * flow's `{var.path}` interpolations re-expressed as the `{{key}}` holes the
 * renderer fills from that node's `templateData`. A conversion, not a rewrite:
 * no notification said anything new. A text changed since says why beside it.
 *
 * A person is printed as `{{person_name}}`, in every locale pack (#2431). It
 * used to be `{{first_name}} {{last_name}}`, which printed 姓「张」名「伟」as
 * 「伟 张」. The six templates that name a lead or a contact take the name
 * composed by `personNameSource` (`src/sales/objects/_person-name.ts`), the rule
 * the stored titles use: family name first with no space for a CJK family
 * name. A hole cannot branch or fall back on @objectstack 18.3.0 (the
 * renderer prints a missing value as nothing), so the order is decided by the
 * flow that sends the notice. Every shipped flow passes `person_name` beside
 * `first_name` / `last_name`; `test/person-name-order.test.ts` pins that.
 *
 * ⚠️ Registered under `en-US`, not `en` — see the ladder note on `bundle()`.
 */
export const en: EmailTemplatePack = {
  'crm.account_approved': {
    label: 'Account Approved',
    subject: 'Account approved: {{name}}',
    bodyHtml: '<p>This account has been signed off and is now established data.</p>',
  },
  'crm.account_approval_overdue': {
    label: 'Account Approval Overdue',
    subject: 'Account approval overdue: {{name}}',
    bodyHtml: '<p>The approval of account {{name}} has waited {{days}} working days, since {{since}}, and its approvers have not decided it. Follow it up with them, or reassign the request in the approval inbox.</p>',
  },
  'crm.account_approval_reminder': {
    label: 'Account Approval Reminder',
    subject: 'Account approval waiting: {{name}}',
    bodyHtml: '<p>The approval of account {{name}} has waited {{days}} working days, since {{since}}. Approve or reject it in the approval inbox.</p>',
  },
  'crm.account_rejected': {
    label: 'Account Not Approved',
    subject: 'Account not approved: {{name}}',
    bodyHtml: '<p>This account was not signed off. Correct its details and ask for another review.</p>',
  },
  'crm.contact_welcome': {
    label: 'New Contact',
    subject: 'New contact: {{person_name}}',
    bodyHtml: '<p>{{person_name}} was added as a contact. Reach out to welcome them.</p>',
  },
  'crm.contract_expired': {
    label: 'Contract Expired',
    subject: 'Contract expired: {{contract}}',
    bodyHtml: '<p>Contract {{contract}} reached its end date and has been marked expired.</p>',
  },
  'crm.contract_renewal': {
    label: 'Contract Renewal Due',
    subject: 'Contract renewal due: {{contract}}',
    bodyHtml: '<p>Contract {{contract}} ends on {{end_date}}. Start the renewal conversation now.</p>',
  },
  'crm.deal_stalled': {
    label: 'Stalled Deal',
    subject: 'Stalled deal: {{name}}',
    bodyHtml: '<p>Opportunity {{name}} has sat in {{stage_label.en}} for {{days_in_stage}} days. Time to advance or re-qualify it.</p>',
  },
  // `{{amount | number:2}}`: the hole goes through the renderer's `number`
  // formatter (ADR-0053), in the recipient's locale, so the amount reads
  // "1,200,000.00" as it does on the record and the list. The bare hole printed
  // the raw value, "closed at 1200000" (#2193). Every locale pack uses the
  // same hole.
  'crm.large_deal_won': {
    label: 'Large Deal Won',
    subject: 'Large deal won: {{name}}',
    bodyHtml: '<p>{{name}} closed at {{amount | number:2}}. Congratulations to the team.</p>',
  },
  'crm.lead_conversion_approved': {
    label: 'Lead Approved for Conversion',
    subject: 'Lead approved for conversion: {{person_name}}',
    bodyHtml: '<p>This lead has been signed off. You can convert it into an account, contact and opportunity.</p>',
  },
  'crm.lead_conversion_rejected': {
    label: 'Lead Not Approved',
    subject: 'Lead not approved: {{person_name}}',
    bodyHtml: '<p>Conversion of this lead was not approved. Keep working it, or disqualify it with a reason.</p>',
  },
  'crm.lead_converted': {
    label: 'Lead Converted',
    subject: 'Lead converted: {{person_name}}',
    bodyHtml: '<p>Lead {{person_name}} was converted into an account and contact.</p>',
  },
  // The two routing alerts go to the lead's OWNER (`lead_assignment`), so they
  // say the lead is theirs to follow up. They used to read as an assigner's
  // queue ("assign within 24h", "awaiting assignment"), sent to the person the
  // lead was already assigned to (#2073 item 7).
  'crm.lead_routing_hot': {
    label: 'Hot Lead Routing',
    subject: 'Hot lead — follow up within 24h: {{person_name}}',
    bodyHtml: '<p>{{person_name}} from {{company}} (rating {{rating}}) is yours. Follow up by tomorrow.</p>',
  },
  'crm.lead_routing_new': {
    label: 'New Lead Routing',
    subject: 'New lead assigned to you: {{person_name}}',
    bodyHtml: '<p>{{person_name}} from {{company}} is now yours. Follow up within 3 days.</p>',
  },
  'crm.opportunity_approved': {
    label: 'Deal Approved',
    subject: 'Deal approved: {{name}}',
    bodyHtml: '<p>Your opportunity {{name}} has been approved.</p>',
  },
  'crm.opportunity_rejected': {
    label: 'Deal Rejected',
    subject: 'Deal rejected: {{name}}',
    bodyHtml: '<p>Your opportunity {{name}} was not approved. Review and revise before resubmitting.</p>',
  },
  'crm.task_reminder': {
    label: 'Task Reminder',
    subject: 'Task reminder: {{subject}}',
    bodyHtml: '<p>Your task "{{subject}}" is due (reminder set for {{reminder_date}}).</p>',
  },
  'crm.urgent_task': {
    label: 'Urgent Task',
    subject: 'Urgent task: {{subject}}',
    bodyHtml: '<p>An urgent task "{{subject}}" was assigned to you and needs attention.</p>',
  },
  // Sent by `contract_drafted_notice` when accepting a quote drafts its
  // contract (#2371 row 6).
  // A change order's notices (hotcrm#2809).
  'crm.contract_change_approved': {
    label: 'Change Order Approved',
    subject: 'Change order approved: {{number}}',
    bodyHtml: '<p>Change order {{number}} on contract {{contract}} is approved. Upload the supplementary agreement signed by both sides on the change order: the contract changes once it is uploaded.</p>',
  },
  'crm.contract_change_rejected': {
    label: 'Change Order Rejected',
    subject: 'Change order rejected: {{number}}',
    bodyHtml: '<p>Change order {{number}} on contract {{contract}} was rejected: {{comment}}. The contract is unchanged; make a new change order if the change is still needed.</p>',
  },
  'crm.contract_change_applied': {
    label: 'Change Order Applied',
    subject: 'Contract changed: {{contract}}',
    bodyHtml: '<p>Change order {{number}} has taken effect: contract {{contract}} is now at version {{version}}. Check its payment plan and invoices against the new terms.</p>',
  },
  'crm.contract_drafted': {
    label: 'Contract Drafted',
    subject: 'Contract drafted: {{contract}}',
    bodyHtml: '<p>Accepting the quote drafted contract {{contract}}. Its term and contract type are starting values: check them before you activate it.</p>',
  },
  // Sent by `contract_approval` once the last level approves: the contract is
  // Pending Signature (hotcrm#3088).
  'crm.contract_signature_due': {
    label: 'Contract Approved — Awaiting Signature',
    subject: 'Contract approved, awaiting signature: {{contract}}',
    bodyHtml: '<p>Contract {{contract}} was approved and is Pending Signature. Upload the copy signed by both sides in Signed Copy, and saving it activates the contract. Its terms are locked until then: to change one, move it Back to Draft and submit it again.</p>',
  },
  // Sent by `contract_activated_notice` when a contract enters Activated
  // (hotcrm#3088).
  'crm.contract_activated': {
    label: 'Contract Activated',
    subject: 'Contract activated: {{contract}}',
    bodyHtml: '<p>Contract {{contract}} is now Activated. Its orders and invoicing can go ahead.</p>',
  },
};
