// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';

export const Case = ObjectSchema.create({
  name: 'crm_case',
  label: 'Case',
  pluralLabel: 'Cases',
  icon: 'life-buoy',
  color: 'blue',
  // The record header draws one button (#2720 item 3): Close Case. Every other
  // action of the case is in the header's ⋯ menu.
  actionLayout: { record: { pinned: ['close_case'] } },
  description: 'Customer support cases and service requests',

  // ADR-0090 D1/D7: OWD is an authored decision. Owner + escalation sharing rule.
  sharingModel: 'private',

  fieldGroups: [
    { key: 'basic',       label: 'Case Information', icon: 'info' },
    { key: 'origin',      label: 'Origin & Routing', icon: 'route' },
    { key: 'sla',         label: 'SLA & Priority',   icon: 'clock' },
    { key: 'resolution',  label: 'Resolution',       icon: 'check-circle' },
    { key: 'escalation',  label: 'Escalation',       icon: 'alert-triangle', collapse: 'collapsed' },
    { key: 'system',      label: 'System',           icon: 'database',       collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'crm_knowledge_article', columns: ['article_number', 'title', 'category', 'status', 'audience'] },
    '*',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Case Owner',
      group: 'origin',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    // Case Information
    //
    // `unique: true` is declared HERE, on the field, and deliberately NOT as a
    // `{ fields: ['organization_id', 'case_number'], unique: true }` entry in
    // `indexes[]` below (#1023) — same spelling `crm_account.name`,
    // `crm_contact.email` and `crm_product.sku` already use, for the same
    // reason. Since framework #3696 the field-level form is per-organization:
    // it materializes as the composite `(organization key part, case_number)`,
    // unique WITHIN an organization. Since platform 17.0.0-rc.4 (ADR-0120 D3,
    // #5030) that key part is NULL-safe — `COALESCE(organization_id,
    // '__global__')` — so rows with no organization form ONE bucket instead of
    // each escaping the constraint under SQL's NULL-distinct semantics.
    //
    // The hand-written table composite this replaced could not get that: a
    // declared index is taken verbatim, so it materialized as plain
    // `UNIQUE (organization_id, case_number)` and enforced NOTHING on any row
    // whose `organization_id` was NULL — i.e. every row of a single-organization
    // or untenanted install. It also read as "unique per organization" while
    // materializing as an unscoped composite, which is the bare-`unique: true`
    // spelling ADR-0120 warns on in 17.x and protocol 18 rejects (#5082).
    //
    // Scope spelling: bare `true` at FIELD level already means "per
    // organization" and carries no deprecation (`'organization'` is its
    // explicit synonym with byte-identical materialization — measured). It is
    // written as `true` to match the four sibling objects above; switching the
    // repo to the explicit word is a uniform decision for all of them, not
    // something `crm_case` forks on alone.
    case_number: Field.autonumber({
      label: 'Case Number',
      group: 'basic',
      format: 'CASE-{00000}',
      unique: true,
    }),
    
    subject: Field.text({
      label: 'Subject',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      searchable: true,
      maxLength: 255,
    }),

    // ADR-0079 record title (was titleFormat '{case_number} - {subject}').
    // Stored, not a formula (#2230, objectstack#24981 ruling A): the engine
    // computes the expression on every insert and every update by id and
    // stores the result, so an import matches a lookup cell against this title
    // and sort and search read a real column. `readonly` keeps it off the
    // forms; a value a client sends never stands. Rows stored before #2230
    // are titled by `scripts/backfill-record-titles.ts`.
    display_title: Field.text({
      readonly: true,
      label: 'Display Title',
      group: 'basic',
      expression: F`record.case_number + " - " + record.subject`,
    }),

    // Plain text (#3108, ruled A 2026-12-28): a web visitor types into it, and
    // logs and error messages show as typed.
    description: Field.textarea({
      label: 'Description',
      group: 'basic',
      required: true,
      storage: { notNull: true },
    }),
    
    // Relationships
    crm_account: Field.lookup('crm_account', {
      label: 'Account',
      group: 'basic',
      // No Cases tab on the account or (below) the contact while the Service
      // app is hidden (#3303). The link and its value stay.
      relatedList: false,
    }),
    
    crm_contact: Field.lookup('crm_contact', {
      label: 'Contact',
      group: 'basic',
      // Optional so Web-to-Case (anonymous) submissions can land without
      // an existing CRM contact. Back-office staff or a triage flow links
      // the case to a contact after the fact. This matches the Salesforce
      // Web-to-Case convention.
      // @objectstack 12: string[] `referenceFilters` is dead (not read by the
      // picker). `dependsOn` is the live cascading-lookup form — it scopes the
      // contact candidates to those sharing the case's `crm_account` (ADR-0049).
      dependsOn: ['crm_account'],
      relatedList: false,
    }),

    // Who wrote in, as they wrote it (#2190). A Web-to-Case submission lands
    // with no contact and no account (above), so without these two the agent
    // who receives it has no way to answer the customer. Named `supplied_*`
    // (the Salesforce Web-to-Case `SuppliedName` / `SuppliedEmail` convention)
    // because they are what the submitter TYPED, never verified:
    //
    // ⛔ No hook or flow matches `supplied_email` to a contact or account, or
    // sets `crm_contact` / `crm_account` from it. An anonymous visitor's address
    // is unverified, so a match would attach a stranger's text to a real
    // customer; the agent links the case after checking.
    //
    // Optional here, required only on the public form (`web_to_case`, where the
    // door refuses a submission without the email). A staff-created case needs
    // neither, so ⛔ no `requiredWhen` on `origin`. The guest branch of
    // `case_sla_defaults` leaves both alone: they are the visitor's own facts,
    // which is exactly what that branch lets a guest state.
    supplied_name: Field.text({
      label: 'Supplied Name',
      group: 'basic',
      maxLength: 255,
      description: 'The name the person raising the case gave, as typed. Not verified, and not linked to any contact.',
    }),

    supplied_email: Field.email({
      label: 'Supplied Email',
      group: 'basic',
      description: 'The reply address the person raising the case gave, as typed. Not verified, and not linked to any contact.',
    }),

    // Case Management
    status: Field.select({
      label: 'Status',
      group: 'basic',
      required: true,
      storage: { notNull: true },
      // ADR-0052 §5b.1 — platform auto-renders status changes on the timeline
      // ("Status: New → Escalated"). Delivers the case timeline declaratively
      // (the hand-coded version was deferred in #396 due to a hook-crash bug).
      trackHistory: true,
      // Lifecycle `kind` (#2326): Resolved and Closed are both won ends. There
      // is no cancelled value, so nothing is `lost`.
      options: [
        { label: 'New', value: 'new', color: '#808080', kind: 'open', default: true },
        { label: 'In Progress', value: 'in_progress', color: '#FFA500', kind: 'open' },
        { label: 'Waiting on Customer', value: 'waiting_customer', color: '#FFD700', kind: 'open' },
        { label: 'Waiting on Support', value: 'waiting_support', color: '#4169E1', kind: 'open' },
        { label: 'Escalated', value: 'escalated', color: '#FF0000', kind: 'open' },
        { label: 'Resolved', value: 'resolved', color: '#00AA00', kind: 'won' },
        { label: 'Closed', value: 'closed', color: '#006400', kind: 'won' },
      ]
    }),
    
    priority: Field.select({
      label: 'Priority',
      group: 'sla',
      required: true,
      storage: { notNull: true },
      trackHistory: true,
      options: [
        { label: 'Low', value: 'low', color: '#4169E1', default: true },
        { label: 'Medium', value: 'medium', color: '#FFA500' },
        { label: 'High', value: 'high', color: '#FF4500' },
        { label: 'Critical', value: 'critical', color: '#FF0000' },
      ]
    }),

    // Sortable ordinal for `priority`. Ordering a queue by the select field
    // itself sorts the raw strings, so `priority desc` yields
    // medium > low > high > critical — the exact inversion of urgency, which
    // buried every critical case at the bottom of the agent's queue. Select
    // options carry no ordinal in the spec, so the rank is materialised here
    // and stamped by `case_sla_defaults`; queue views sort on it instead.
    // `0` is the UNRANKED sentinel, shared with crm_task.priority_rank: it is
    // what a record carries when no recognised priority has been stamped, and
    // it sorts below every real rank (1–4) on the `priority_rank desc` queues.
    // ⛔ It must not be `1` here (or `2` on crm_task): a non-zero sentinel
    // orders the same unknown priority differently on the two objects, and on
    // this one it is indistinguishable from a genuine `low`.
    // In the collapsed System group (#2382): the case's authored record page
    // listed its sections by group, so this ungrouped sort key never reached
    // it; the default page draws every field, and an ungrouped one lands in a
    // trailing "Other" section an agent would read as a fact about the case.
    priority_rank: Field.number({
      label: 'Priority Rank',
      group: 'system',
      readonly: true,
      defaultValue: 0,
    }),

    type: Field.select({
      label: 'Case Type',
      group: 'basic',
      options: [
        { label: 'Question', value: 'question' },
        { label: 'Problem', value: 'problem' },
        { label: 'Feature Request', value: 'feature_request' },
        { label: 'Bug', value: 'bug' },
      ]
    }),
    
    origin: Field.select({
      label: 'Case Origin',
      group: 'origin',
      options: [
        { label: 'Email', value: 'email' },
        { label: 'Phone', value: 'phone' },
        { label: 'Web', value: 'web' },
        { label: 'Chat', value: 'chat' },
        { label: 'Social Media', value: 'social_media' },
      ]
    }),
    
    // Assignment
    
    // SLA and Metrics
    //
    // NO `created_date` here (#1992, the #575 B2 precedent on
    // `crm_opportunity`): the platform already injects `created_at` on every
    // object and stamps it on every insert, while this duplicate had no writer
    // at all — only the seed data set it, so every case created through the
    // UI or REST stored null and fell out of "Cases Opened by Priority × Day"
    // and the service dashboard's date range. Surfaces that need the creation
    // instant read `created_at` (the `case_metrics` dataset, the dashboard
    // range, the `case_timeline` view, `case_sla_defaults`' resolution time);
    // the seeds author it directly, and the seed loader keeps an authored
    // `created_at` on first insert since @objectstack/objectql 17.7.0
    // (objectstack#21646).
    closed_date: Field.datetime({
      label: 'Closed Date',
      group: 'sla',
      readonly: true,
    }),
    
    // ⛔ NOT `readonly`: stamped by `event_activity_bubble`
    // (`src/sales/objects/event.hook.ts`) on the first HELD `crm_event` related to the
    // case, whoever wrote that event. ⚠️ That hook reaches this case through
    // `ctx.api`, a `ScopedContext` over the ACTING USER's execution context —
    // so its write is a CALLER-supplied write from a non-`isSystem` context,
    // which `stripReadonlyFields` deletes. `readonly` here silently disables
    // the stamp. (A hook writing its OWN record's `ctx.input.data` is a
    // different case and SURVIVES `readonly` — hook-written keys are not
    // caller-supplied. Measured in `test/readonly-write-semantics.test.ts`.)
    //
    // Definition: the moment the customer first heard back from us, matching
    // Salesforce `FirstResponseDateTime` / Zendesk first reply time — NOT an
    // internal status change, which would report "responded" while the customer
    // is still waiting.
    //
    // `uiReadonly` (#2820): the hook is its single writer, so no console
    // surface offers it to a person — the New and Edit dialogs lay the case out
    // by its field groups on 19, and the retired internal form had left it
    // out. A console-only lock: the hook's user-context write is untouched.
    first_response_date: Field.datetime({
      label: 'First Response Date',
      group: 'sla',
      uiReadonly: true,
    }),
    
    resolution_time_hours: Field.number({
      label: 'Resolution Time (Hours)',
      group: 'sla',
      readonly: true,
      scale: 2,
    }),
    
    // Stamped on the first write that gives the case a priority, from the
    // priority × account-tier matrix in `./_case-sla.ts` (`case_sla_defaults`),
    // and re-derived — earlier only — by a priority change that tightens the
    // window (#2073). Not `readonly`: a service manager may legitimately
    // renegotiate a deadline, and no other write moves a value already there.
    // Not asked on create (#2820): the hook stamps it from the priority.
    sla_due_date: Field.datetime({
      label: 'SLA Due Date',
      description: 'Set from the case priority and the account’s Customer Tier, in calendar hours: nights, weekends and holidays count.',
      group: 'sla',
      showOnCreate: false,
    }),
    
    // Stamped by two writers, one per side of the clock stop (#2070): the
    // `case_sla_monitor` schedule flow while the case is live work, and
    // `case_sla_defaults` on the write that resolves or closes it late. The
    // rule both apply is `caseSlaBreached` in `./_case-sla.ts`.
    //
    // `uiReadonly`, ruled by the maintainer on 2026-11-28 (hotcrm#2820,
    // comment 7241041044): the console offers it on no editing surface, so it
    // is no checkbox on New or Edit and not edited inline. The two writers
    // above derive it; a person does not type a breach.
    //
    // ⛔ Not `readonly`: the ruling locks the console, which is what
    // `uiReadonly` does, and leaves the API, imports, the seed and both
    // writers as they are. `readonly` would also strip a caller's own write
    // of the field over the API and on import; `case_sla_monitor` runs as
    // `system` and would survive it (measured in
    // `test/readonly-write-semantics.test.ts`, #1429). It is the one
    // escalation-group flag not `readonly`: `is_escalated` and
    // `escalated_date` became `readonly: true` when #1434 moved their
    // user-context writer into a system sub-flow.
    is_sla_violated: Field.boolean({
      label: 'SLA Violated',
      group: 'sla',
      defaultValue: false,
      uiReadonly: true,
    }),
    
    // Escalation
    //
    // `readonly: true` — the honest declaration, because nobody types this.
    // Its three writers are now unanimously elevated (#1434, maintainer-
    // approved decision batch #21 ②):
    //
    //   case_escalation        runAs: 'system'  (record-change)
    //   case_sla_monitor       runAs: 'system'  (schedule)
    //   case_escalation_stamp  runAs: 'system'  (called by the escalate_case
    //                                            screen flow via a subflow node)
    //
    // ⭐ What changed, and why the readonly declaration is now safe: the
    // `escalate_case` screen flow used to write this field itself, and it
    // stays `runAs: 'user'` because a person clicks it. The platform's
    // readonly strip is one branch of the UPDATE path
    // (`if (!opCtx.context?.isSystem)`, over CALLER-supplied keys), so that
    // user-context write WOULD have been silently dropped. Rather than
    // elevating the whole screen flow, the stamp moved into the dedicated
    // `case_escalation_stamp` sub-flow. The agent's own writes
    // (`escalation_reason`, `priority`, `status`) still carry their identity;
    // only these two stamps are elevated.
    //
    // The guest-submission branch of `case.hook.ts` also forces this false, and
    // is unaffected: it is a `beforeInsert` hook, so its key is not
    // caller-supplied AND the INSERT path is exempt from the strip entirely.
    // Seed data (`service.seed.ts`) is exempt for the same reason.
    //
    // ⛔ If you find yourself reverting this to writable so a user-context flow
    // write lands, you are re-opening #1434 — add a `subflow` step instead.
    // Semantics measured in `test/readonly-write-semantics.test.ts`.
    is_escalated: Field.boolean({
      label: 'Escalated',
      group: 'escalation',
      readonly: true,
      defaultValue: false,
    }),
    
    // `readonly: true`, same reasoning as `is_escalated` above and stamped by
    // the same writers — `case_escalation` and the `case_escalation_stamp`
    // sub-flow, both `runAs: 'system'`. Never typed by a person.
    escalated_date: Field.datetime({
      label: 'Escalated Date',
      group: 'escalation',
      readonly: true,
    }),
    
    // ⛔ DELIBERATELY NOT `readonly`, and this is load-bearing (#1434). This is
    // the agent's own screen input — `escalate_case`'s screen collects it and
    // writes it with the USER's context. Declaring it readonly would make the
    // platform silently strip the reason the agent just typed, which is the
    // harm #1434 was filed about, inverted onto user input. It is also
    // required whenever `is_escalated` flips true (the
    // `escalation_reason_required` validation below), so dropping it would
    // reject the escalation outright. Not asked on create (#2820): a new case
    // is not escalated.
    escalation_reason: Field.textarea({
      label: 'Escalation Reason',
      group: 'escalation',
      showOnCreate: false,
    }),

    // The owner the escalation hand-off took this case from — stamped only by
    // `case_escalation_reassign` (`_case-assignment.ts`), in the escalation
    // write itself. `case_escalated_from_sharing` names this column, so the
    // person it holds keeps READ on the case while it is open (#2060 item 3).
    // ⛔ `readonly` is load-bearing: a writable recipient column would let any
    // editor share the case with anyone. Never typed by a person.
    escalated_from: Field.lookup('sys_user', {
      label: 'Escalated From',
      group: 'escalation',
      readonly: true,
    }),

    // No `parent_case`. A case hierarchy was declared here and never
    // traversed: nothing rolled child cases up, nothing closed or notified them
    // with the parent, and no service flow read the link. Related cases that
    // matter in this app are linked through the knowledge article that resolved
    // them (`resolved_by_article`), which the deflection measures do read.
    
    // Resolution
    //
    // Shown once the status says the case is being resolved (#2338 item 2),
    // the rule the retired internal form carried and the field's own since
    // #2820, so the New and Edit dialogs and the Details tab read it: a new
    // case is `new`, and Status "Closed" needs a resolution
    // (`resolution_required_for_closed`). The second clause keeps a written
    // resolution on screen after a reopen. TOTAL (`has()` first).
    resolution: Field.markdown({
      label: 'Resolution',
      group: 'resolution',
      visibleWhen: P`(has(record.status) && (record.status == "resolved" || record.status == "closed")) || (has(record.resolution) && !isBlank(record.resolution))`,
    }),

    /**
     * The knowledge article that RESOLVED this case (#601).
     *
     * The second half of a two-way link, and deliberately not a replacement for
     * the first. `crm_knowledge_article.related_to_case` points the other way —
     * "the case this article was WRITTEN FROM" — and the two answer different
     * questions: provenance (where did this article come from) versus
     * deflection (what did this article save us). Merging them would make both
     * unanswerable, so both stay.
     *
     * This is the column the deflection measures on `case_metrics` read
     * (`kb_resolved_count` / `kb_deflection_rate`), which is why blank is
     * normalised to NULL by `case_resolution_article_normalize` in
     * `case.hook.ts`: the close-case screen sends `''` for a field the agent
     * left empty, an empty string is NOT null, and `count(resolved_by_article)`
     * counts it — a silently inflated numerator on a ratio widget, the exact
     * shape of #614.
     */
    resolved_by_article: Field.lookup('crm_knowledge_article', {
      label: 'Resolved by Article',
      group: 'resolution',
      description: 'Knowledge article that resolved this case — the deflection signal.',
      // Not asked on create (#2820): the close-case screen asks for it.
      showOnCreate: false,
    }),


    // Internal notes
    // Not asked on create (#2820, #1428): staff prose written while working
    // the case, inline on the record.
    internal_notes: Field.markdown({
      label: 'Internal Notes',
      group: 'system',
      description: 'Internal notes; not visible to the customer.',
      showOnCreate: false,
    }),
    
    // Flags
    is_closed: Field.boolean({
      label: 'Is Closed',
      group: 'system',
      defaultValue: false,
      readonly: true,
    }),
  },
  
  // Database indexes for performance
  //
  // `case_number` is an autonumber (`CASE-{00000}`), and the platform's
  // autonumber sequence is PER TENANT — every organization counts from 1. A
  // platform-wide unique index on it therefore rejects the second
  // organization's `CASE-00001` on insert: the exact collision framework #3696
  // exists to prevent. The constraint has to match the sequence that feeds it.
  //
  // No `{ fields: ['organization_id', 'case_number'], unique: true }` here
  // (#1023). Case-number uniqueness is declared on the `case_number` field
  // itself — see the note there for why the hand-written table composite could
  // not express it. Do NOT add it back alongside the field-level declaration
  // either: declaring both makes the verbatim index win and leaves the
  // per-organization one unreachable (framework#3991
  // `unique/double-declaration`), which would silently undo the fix.
  indexes: [
    { fields: ['crm_account'] },
    { fields: ['owner_id'] },
    { fields: ['status'] },
    { fields: ['priority'] },
  ],
  
  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
    // #602 — screenshots and logs are how a support case gets diagnosed.
    // See the canonical capability note in `src/sales/objects/index.ts`.
    files: true,
  },

  // ADR-0052 §5b.2 — declarative milestone activity for the service narrative.
  // The caseSideEffects hook still owns its real side-effects (escalation task,
  // closed-date stamping); these are timeline entries only, emitted by the platform.
  activityMilestones: [
    { field: 'status', value: 'escalated', summary: 'Case escalated — {subject}', type: 'updated' },
    { field: 'status', value: 'resolved', summary: 'Case resolved — {subject}', type: 'completed' },
    { field: 'status', value: 'closed', summary: 'Case closed — {subject}', type: 'completed' },
  ],

  // ADR-0079: render-only `titleFormat` retired in favor of `nameField`,
  // which names a real field. The former template composed two local fields, so
  // the stored `display_title` field (see fields) reproduces it.
  nameField: 'display_title',
  // Explicit search targets (ADR-0061): the real columns the lookup picker
  // and global search match. Until #2230 they were required, because the
  // title was a formula with no column for `$search` to default to. The
  // title is stored now; these stay because they name what is searched.
  searchableFields: ['subject', 'case_number'],
  // The record page's highlight strip, and since #2382 its ONLY source: the
  // case's authored page retired to the synthesized default page, which draws
  // exactly this list (minus the title, at most six). The list is the one the
  // retired page drew, which won over the object's old
  // `case_number, subject, crm_account, status, priority`: `display_title` is
  // `case_number - subject`, so the old list's first two chips restated the H1
  // and left out the SLA due date, the agent's most time-critical fact.
  // `is_sla_violated` stays OFF the strip (#2369 row 6): the console draws a
  // boolean false as a red "× No" whatever the field means, so every case on
  // track would wear a red pill. The breach is SLA Violated in the open SLA &
  // Priority section instead; the case's banner went with its page (#2740).
  highlightFields: ['status', 'priority', 'sla_due_date', 'owner_id', 'crm_account'],
  
  // Removed: list_views and form_views belong in UI configuration, not object definition
  
  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded, so the
  // rule returns a verdict even when the merged record has no such key. See
  // AGENTS.md "Validation predicates must be TOTAL" and
  // test/object-validation-predicates.test.ts, which fails the build otherwise.
  validations: [
    {
      name: 'resolution_required_for_closed',
      type: 'script',
      severity: 'error',
      message: 'Resolution is required when closing a case',
      condition: P`has(record.status) && record.status == "closed" && (!has(record.resolution) || isBlank(record.resolution))`,
    },
    {
      name: 'escalation_reason_required',
      type: 'script',
      severity: 'error',
      message: 'Escalation reason is required when escalating a case',
      condition: P`has(record.is_escalated) && record.is_escalated == true && (!has(record.escalation_reason) || isBlank(record.escalation_reason))`,
    },
    {
      name: 'case_status_progression',
      type: 'state_machine',
      severity: 'warning',
      message: 'The new status was saved, but this move is outside the usual path for a case. Check that the status is right.',
      field: 'status',
      // Escalate + Close actions are available from ANY open status (see
      // escalate_case / close_case visibility). The transition map must permit
      // →escalated and →closed from every open state, else those actions emit a
      // spurious off-path warning (e.g. escalating a brand-new
      // case, which is a legitimate support move).
      // Protocol 19 asks for an entry contract (`state-machine-no-initial-states`). Every state is listed: a
      // record (an import or an integration included) may still be created in any of them, as on 18.6.
      // Narrowing this to the first state is a product decision of its own, not part of the upgrade.
      initialStates: ['new', 'in_progress', 'waiting_customer', 'waiting_support', 'escalated', 'resolved', 'closed'],
      transitions: {
        'new': ['in_progress', 'waiting_customer', 'escalated', 'closed'],
        'in_progress': ['waiting_customer', 'waiting_support', 'escalated', 'resolved', 'closed'],
        'waiting_customer': ['in_progress', 'waiting_support', 'escalated', 'closed'],
        'waiting_support': ['in_progress', 'waiting_customer', 'escalated', 'closed'],
        'escalated': ['in_progress', 'resolved', 'closed'],
        'resolved': ['closed', 'in_progress'],  // Can reopen
        'closed': ['in_progress'],  // Can reopen
      }
    },
  ],
  
  // ⚠️ No `workflows[]` here, and none is possible: object `workflows[]` were
  // removed from the platform. Field updates live in this object's `*.hook.ts`;
  // scheduled status flips and notifications live in `src/*/flows/*.flow.ts`.
});
