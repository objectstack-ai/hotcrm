// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { P } from '@objectstack/spec';
import { personName } from './_person-name';
import { phoneKeyField } from './_phone-key';

export const Contact = ObjectSchema.create({
  name: 'crm_contact',
  label: 'Contact',
  pluralLabel: 'Contacts',
  icon: 'user',
  color: 'teal',
  // The record header draws one button (#2720 item 3): Send Email. Every other
  // action of the contact is in the header's ⋯ menu.
  actionLayout: { record: { pinned: ['send_email'] } },
  description: 'People associated with accounts',

  // ADR-0090 D1/D7: OWD is an authored decision. Master-detail child of crm_account — inherits the account's sharing.
  sharingModel: 'controlled_by_parent',
  // Change Owner is offered (#2697), against the `controlled_by_parent` default
  // of off: a contact has a real owner, the rep who works the relationship.
  userActions: { transfer: true },
  
  fieldGroups: [
    { key: 'identity',        label: 'Identity',             icon: 'user' },
    { key: 'account_info',    label: 'Account & Title',      icon: 'briefcase' },
    { key: 'buying_centre',   label: 'Buying Centre',        icon: 'users' },
    { key: 'contact_info',    label: 'Contact Information',  icon: 'phone' },
    { key: 'mailing_address', label: 'Mailing Address',      icon: 'map-pin', collapse: 'collapsed' },
    { key: 'additional',      label: 'Additional Info',      icon: 'info', collapse: 'collapsed' },
    { key: 'preferences',     label: 'Communication Preferences', icon: 'bell-off', collapse: 'collapsed' },
  ],

  // The record page's tabs, in order (hotcrm#2742); the note is in
  // `account.object.ts`. A lead points here twice, so each list is named by
  // its field.
  relatedLists: [
    { list: 'crm_contract', columns: ['name', 'contract_number', 'crm_account', 'status', 'end_date'] },
    'crm_event',
    'crm_event_attendee',
    'crm_lead.converted_contact',
    'crm_lead.duplicate_of_contact',
    'crm_opportunity',
    { list: 'crm_sales_order', columns: ['order_number', 'name', 'crm_account', 'status', 'total_price'] },
    'crm_task',
    'sys_attachment',
    'sys_approval_request',
    'sys_activity',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Contact Owner',
      group: 'account_info',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    // Name fields
    // Both optional, at least one required (#2684, the maintainer's iPhone
    // model: 「苹果手机通讯录也是 姓和名分开，我随便填哪个都可以」). Either field
    // may hold the whole name — 姓氏 「张伟」 alone, or 名字 「张伟」 alone —
    // and `full_name` reads it. `person_name_required` below refuses a record
    // with both empty. `notNull: false` is declared for the same reason as on
    // `email` below: it is the value the managed upgrade relaxes on.
    salutation: Field.select({
      label: 'Salutation',
      group: 'identity',
      // The list shared with Lead (#490) — `src/sales/picklists/salutation.picklist.ts`.
      picklist: 'salutation',
    }),
    first_name: Field.text({
      label: 'First Name',
      storage: { notNull: false },
      searchable: true,
      group: 'identity',
    }),
    last_name: Field.text({
      label: 'Last Name',
      storage: { notNull: false },
      searchable: true,
      group: 'identity',
    }),

    // Full name, the record title
    // `salutation` is a picklist, so the expression sees the raw VALUE (`ms`, `dr`),
    // not the label — names rendered as "ms Emily Davis" in lists and details
    // (#461). The formula language has no proper-case or option-label lookup, and
    // hardcoding "Ms." would defeat translation, so the name is built from the
    // name fields alone; salutation stays its own (translated) field.
    // Stored, not a formula (#2230, objectstack#24981 ruling A): the engine
    // computes the expression on every insert and every update by id and
    // stores the result, so an import matches a lookup cell against this title
    // and sort and search read a real column. `readonly` keeps it off the
    // forms; a value a client sends never stands. Rows stored before #2230
    // are titled by `scripts/backfill-record-titles.ts`.
    // A CJK family name is written first with no space — 「张伟」, not
    // 「伟 张」 (#2431); the rule and why it reads the name rather than a
    // locale live in `./_person-name.ts`.
    full_name: Field.text({
      readonly: true,
      label: 'Full Name',
      expression: personName('record'),
      group: 'identity',
    }),

    // Avatar field. `accept` / `maxSize` are server-enforced from
    // @objectstack 17 — see the note on `crm_product.image`.
    avatar: Field.avatar({
      label: 'Profile Picture',
      group: 'identity',
      accept: ['image/png', 'image/jpeg', 'image/webp'],
      maxSize: 2 * 1024 * 1024,
    }),

    // Relationship: Link to Account (Master-Detail)
    crm_account: Field.masterDetail('crm_account', {
      label: 'Account',
      required: true,
      storage: { notNull: true },
      deleteBehavior: 'cascade',  // Delete contacts when account is deleted
      group: 'account_info',
    }),

    // Professional Information
    title: Field.text({
      label: 'Job Title',
      group: 'account_info',
    }),

    department: Field.select({
      label: 'Department',
      group: 'account_info',
      options: [
        { label: 'Executive', value: 'executive' },
        { label: 'Sales', value: 'sales' },
        { label: 'Marketing', value: 'marketing' },
        { label: 'Engineering', value: 'engineering' },
        { label: 'Support', value: 'support' },
        { label: 'Finance', value: 'finance' },
        { label: 'Human Resources', value: 'hr' },
        { label: 'Operations', value: 'operations' },
      ]
    }),

    // ── Buying centre (REQ-0004) ─────────────────────────────────────────
    //
    // The three attributes that turn an account's contact list from a
    // DIRECTORY into a MAP: what this person does in the purchase decision,
    // where they stand on us, and how strong our relationship with them is.
    // `title` above is the employer's job title and `is_primary` below is a
    // one-bit answer to "who do we call" — neither of them is this fact.
    //
    // ⛔ Read by people and by reporting, never by a gate. No hook, no flow
    // and no validation is authored against any of the three, none is
    // `required`, and none carries an option `default`: a contact with all
    // three blank saves exactly as it did before this group existed
    // (REQ-0004 acceptance 4). They are sales intelligence, and AGENTS.md
    // metadata semantics rule 8 is what keeps a machine signal from refusing
    // a write.
    // ⚠️ `buying_function`, not `buying_role` — and 'Buying Function', not
    // 'Buying Role'. `security-role-word` (an author-time rule, ADR-0090 D3)
    // refuses the word `role` on BOTH, measured on this branch as two
    // successive `pnpm validate` exit-1 runs: first the field name, then the
    // label, because "admins must meet ONE vocabulary" and `role` is the
    // platform's security vocabulary (permission_set / position /
    // business_unit). Its own remedy prescribes the replacement used here —
    // "a domain word (e.g. 'function', 'duty')".
    //
    // The rule's surface is the ENGLISH one it can read: it matches
    // `/\brole(s)?\b/i` over object/field/action/permission-set/position/app
    // declarations and does not reach the locale packs. So the three
    // non-English packs keep the natural business term for this concept in
    // their own language (zh-CN 采购角色, es-ES Rol de Compra, ja-JP 購買役割)
    // — same fact, each written the way its reader says it.
    buying_function: Field.select({
      label: 'Buying Function',
      group: 'buying_centre',
      // SINGLE-valued, and REQ-0004 left that call to the implementing PR.
      // `multiple: true` would cost the field the property acceptance 2 asks
      // for: `GroupingConfigSchema` (`@objectstack/spec/ui`, the installed
      // pin) answers a grouped list with ONE server-side aggregate query, and
      // its `GroupingFieldSchema.field` says the group header "carries its
      // raw stored value" — so a multi-valued column groups by the
      // COMBINATION. `decision_maker` + `user` would become a group of its
      // own instead of feeding both, which is the opposite of reading an
      // account as a map. A person who is genuinely two things is recorded as
      // the role that governs THIS decision; the second one is already
      // legible from `title` / `department`.
      //
      // The six are the generic buying-centre slots every industry reads the
      // same way — ⛔ deliberately not one company's role model.
      options: [
        { label: 'Decision Maker',      value: 'decision_maker' },
        { label: 'Economic Buyer',      value: 'economic_buyer' },
        { label: 'Technical Evaluator', value: 'technical_evaluator' },
        { label: 'User',                value: 'user' },
        { label: 'Influencer',          value: 'influencer' },
        { label: 'Gatekeeper',          value: 'gatekeeper' },
      ]
    }),

    attitude: Field.select({
      label: 'Attitude to Us',
      group: 'buying_centre',
      // ORDERED, most to least favourable — declaration order IS the order a
      // picklist and a grouped list present, so the ladder is authored rather
      // than described. A blank means nobody has formed a view yet, which is
      // a different fact from `neutral`.
      options: [
        { label: 'Champion',   value: 'champion' },
        { label: 'Supportive', value: 'supportive' },
        { label: 'Neutral',    value: 'neutral' },
        { label: 'Skeptical',  value: 'skeptical' },
        { label: 'Blocker',    value: 'blocker' },
      ]
    }),

    relationship_strength: Field.select({
      label: 'Relationship Strength',
      group: 'buying_centre',
      // ORDERED, weakest to strongest. ⛔ Not a free-text score, and ⛔ not
      // derived from `last_contacted_date` below: recency is machine-written
      // and measures something else — a weekly call with someone who will not
      // take our side is not a strong relationship. A blank means unassessed;
      // `distant` is an assessment that came back weak.
      options: [
        { label: 'Distant',              value: 'distant' },
        { label: 'Acquaintance',         value: 'acquaintance' },
        { label: 'Working Relationship', value: 'working' },
        { label: 'Strong',               value: 'strong' },
        { label: 'Trusted Advisor',      value: 'trusted_advisor' },
      ]
    }),

    // No `reports_to`. The org chart was declared and never built: no page
    // rendered the tree the contact docs promised, no skill read the chain when
    // summarising an account, and no flow escalated along it. Sharing derives
    // from the master `crm_account`, never from this lookup.

    // Contact Information
    // Optional (#2683, the maintainer: a contact known only by name and phone
    // must save). `unique: true` stays: one address per organization, and
    // the composite `(organization_id, email)` treats NULL as distinct, so
    // any number of contacts without an email coexist; a blank address is
    // stored as NULL, never `''`.
    // `notNull: false` is declared, not left out: an upgrade relaxes the
    // NOT NULL column that earlier versions created only where the package
    // says the field is nullable — a managed install or upgrade
    // (`relaxInstallDeclaredNotNull`) keys on exactly `notNull === false`,
    // and a self-run database takes `os migrate apply` (the changeset's
    // upgrade note). Same spelling as `crm_invoice.crm_contract`.
    email: Field.email({
      label: 'Email',
      storage: { notNull: false },
      unique: true,
      group: 'contact_info',
    }),

    phone: Field.text({
      label: 'Phone',
      format: 'phone',
      group: 'contact_info',
    }),

    mobile: Field.text({
      label: 'Mobile',
      format: 'phone',
      group: 'contact_info',
    }),

    // The numbers as the duplicate check compares them (#3276,
    // `./_phone-key.ts`), written by `contact_integrity` on every save that
    // carries the number. Hidden and read-only, as `company_normalized` is on
    // the lead. Rows saved before the columns existed are filled by
    // `phone_match_fill`.
    phone_normalized: Field.text(phoneKeyField('Phone')),
    mobile_normalized: Field.text(phoneKeyField('Mobile')),

    // Mailing Address — one structured `address` value, the same shape as
    // `crm_account.billing_address` and `crm_lead.address`, because a postal
    // address is one fact and AGENTS.md's field-type guidance names
    // `Field.address()` for it (ruling on #1836; it replaced five flat
    // `mailing_*` text fields, converted by `scripts/backfill-contact-mailing-address.ts`).
    mailing_address: Field.address({
      label: 'Mailing Address',
      group: 'mailing_address',
    }),

    // Additional Information
    //
    // No `birthdate`. Nothing greeted, segmented or reported on it, and an
    // importable date of birth with no consumer is personal data held for no
    // stated purpose — the one field on this object where "declared but inert"
    // also carries a data-protection cost.

    lead_source: Field.select({
      label: 'Lead Source',
      group: 'additional',
      // The list shared with Lead + Opportunity (#490) — a converted lead's
      // source must remain representable on the contact.
      picklist: 'lead_source',
    }),

    description: Field.markdown({
      label: 'Description',
      group: 'additional',
    }),

    // Flags
    is_primary: Field.boolean({
      label: 'Primary Contact',
      defaultValue: false,
      description: 'Is this the main contact for the account?',
      group: 'preferences',
    }),

    do_not_call: Field.boolean({
      label: 'Do Not Call',
      defaultValue: false,
      group: 'preferences',
    }),

    email_opt_out: Field.boolean({
      label: 'Email Opt Out',
      defaultValue: false,
      group: 'preferences',
    }),

    // Interaction recency for the PERSON (#592). `crm_account` carries
    // `last_activity_date` for the company and `crm_lead` carries
    // `last_contacted_date` for a prospect; the contact — the record a rep
    // actually calls and emails — had neither, so "when did anyone last speak
    // to our champion?" was unanswerable.
    //
    // Written by the activity bubble in `event.hook.ts` / `task.hook.ts` and by
    // `send_email`. Deliberately NOT `readonly`: a readonly field is stripped
    // from every non-system write whose caller supplied the key (#2948), which
    // is exactly how the account and lead columns above ended up permanently
    // null. `uiReadonly` (#2820) keeps it off every console editing surface
    // instead, a lock that strips nothing from those writes.
    last_contacted_date: Field.datetime({
      label: 'Last Contacted',
      group: 'additional',
      uiReadonly: true,
    }),
  },
  
  // Enable features
  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
    // #602 — signed NDAs, business cards, meeting notes attach to the person.
    // See the canonical capability note in `src/sales/objects/index.ts`.
    files: true,
  },
  
  // Database indexes for performance
  //
  // NOTE: no `{ fields: ['email'], unique: true }` here. Email uniqueness is
  // declared on the field itself (`unique: true`), which since framework #3696
  // materializes as the tenant composite `(organization_id, email)` — unique
  // WITHIN an organization, which is what a multi-tenant CRM wants (two orgs
  // may each know john@acme.com). A declared single-column index is taken
  // verbatim, i.e. platform-wide, so declaring both left the global index
  // enforcing the old behaviour and the per-tenant constraint unreachable
  // (framework#3991 `unique/double-declaration`).
  indexes: [
    { fields: ['crm_account'] },
    { fields: ['owner_id'] },
    { fields: ['last_name', 'first_name'] },
    // `lead_duplicate_check` and the fill of older rows read by number (#3276).
    { fields: ['phone_normalized'] },
    { fields: ['mobile_normalized'] },
  ],
  
  // Display configuration. ADR-0079 `nameField` names the real field holding
  // the record title — here the stored `full_name` field defined above.
  nameField: 'full_name',
  // Explicit search targets (ADR-0061): the real columns the lookup picker
  // and global search match. Until #2230 they were required, because the
  // title was a formula with no column for `$search` to default to. The
  // title is stored now; these stay because they name what is searched.
  // `full_name` too (#2431): a search splits its text on whitespace and
  // matches each word inside one field, so 「张伟」 — the name as the header
  // writes it, with no space — matched neither 「张」 nor 「伟」 alone.
  // The two numbers (#3106): when a customer calls, the number is all there is
  // to look the caller up by. Each is matched as it is stored, dashes included.
  searchableFields: ['first_name', 'last_name', 'full_name', 'email', 'phone', 'mobile'],
  highlightFields: ['full_name', 'email', 'crm_account', 'phone'],
  
  validations: [
    {
      // At least one name part (#2684). A total predicate (AGENTS.md,
      // "Validation predicates must be TOTAL"): an update hands back a key the
      // driver did not store as absent. CEL `isBlank` does not trim (a string
      // is blank only at length 0, measured on 19.0.0), so the part is
      // trimmed first: a name of spaces is no name. The rule refuses unless
      // one part holds a value — the "x holds a value" shape, with the
      // `!= null` guard `trim` takes. Same rule on `crm_lead`.
      name: 'person_name_required',
      type: 'script',
      severity: 'error',
      message: 'Enter a first name or a last name. Either one can hold the whole name.',
      condition: P`!((has(record.first_name) && record.first_name != null && !isBlank(trim(record.first_name))) || (has(record.last_name) && record.last_name != null && !isBlank(trim(record.last_name))))`,
    },
  ],

  // ⚠️ No standalone `type: 'unique'` validation exists on this platform
  // (ADR-0032 validation union). Email uniqueness is enforced by the
  // field-level `unique: true` above, scoped per organization.

  // ⚠️ No `workflows[]` here, and none is possible: object `workflows[]` were
  // removed from the platform. Field updates live in this object's `*.hook.ts`;
  // scheduled status flips and notifications live in `src/*/flows/*.flow.ts`.
});