// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { ObjectSchema, Field } from '@objectstack/spec/data';
import { F, P } from '@objectstack/spec';

/**
 * Campaign Object
 * Represents marketing campaigns
 */
export const Campaign = ObjectSchema.create({
  name: 'crm_campaign',
  label: 'Campaign',
  pluralLabel: 'Campaigns',
  icon: 'megaphone',
  color: 'pink',
  // The record header draws one button (#2720 item 3): Enroll Members. Every
  // other action of the campaign is in the header's ⋯ menu.
  actionLayout: { record: { pinned: ['enroll_leads'] } },
  description: 'Marketing campaigns and initiatives',

  // ADR-0090 D1/D7: OWD is an authored decision. Campaign catalog is org-visible; only owners edit.
  sharingModel: 'public_read',
  // The record title is the name alone (#2369 row 10, ruling A): `campaign_code`
  // is a list column and leads `highlightFields`, so the lookup picker shows
  // it under the name. Names may repeat, so an import cell that must name one
  // record names it by its record id.
  nameField: 'name',
  // Explicit search targets (ADR-0061): the real columns the lookup picker
  // and global search match, so the number finds the record as well as its name.
  searchableFields: ['name', 'campaign_code'],
  // The record header's strip (#2369 rows 5 and 10): what the title, the name
  // alone, does not say. The Add to Campaign picker shows the same fields under
  // each campaign, the code first. `end_date` and
  // `owner_id` stay in the body: each is the last visible member of its group
  // ("schedule", "assignment"), which would then never render on the detail
  // page (lint `field-group-shadowed`).
  highlightFields: ['campaign_code', 'type', 'status', 'start_date', 'budgeted_cost'],

  // Every other business object with a detail page groups its fields; campaign
  // was one of the two that did not, so its detail page fell back to one flat
  // 30-field grid with the ROI formulas sitting next to the campaign name. The
  // labels mirror the sections the campaign form uses (Campaign Information /
  // Schedule / Budget & ROI / Performance) so the two surfaces agree — the
  // form's old three-section shape buried the two manual-entry cost fields in a
  // combined "Schedule & Budget" row and was split to match this one (#597).
  fieldGroups: [
    { key: 'basic',      label: 'Campaign Information', icon: 'megaphone' },
    { key: 'schedule',   label: 'Schedule',             icon: 'calendar' },
    { key: 'budget',     label: 'Budget & ROI',         icon: 'dollar-sign' },
    { key: 'metrics',    label: 'Performance',          icon: 'bar-chart' },
    { key: 'assignment', label: 'Ownership',            icon: 'user' },
    { key: 'assets',     label: 'Campaign Assets',      icon: 'link', collapse: 'collapsed' },
  ],

  relatedLists: [
    { list: 'crm_campaign_member', columns: ['crm_lead', 'crm_contact', 'added_date', 'status', 'response_date'] },
    '*',
  ],

  fields: {
    // Platform ownership anchor — canonical note in `account.object.ts` (#548).
    owner_id: Field.lookup('sys_user', {
      label: 'Campaign Owner',
      group: 'assignment',
      system: true,
      readonly: false,
      trackHistory: true,
    }),

    // AutoNumber field
    campaign_code: Field.autonumber({
      group: 'basic',
      label: 'Campaign Code',
      format: 'CPG-{0000}',
    }),
    
    // Basic Information
    name: Field.text({
      group: 'basic',
      label: 'Campaign Name',
      required: true,
      storage: { notNull: true },
      searchable: true,
      maxLength: 255,
    }),

    description: Field.markdown({
      group: 'basic',
      label: 'Description',
    }),
    
    // Type & Channel
    type: Field.select({
      group: 'basic',
      label: 'Campaign Type',
      options: [
        { label: 'Email', value: 'email', default: true },
        { label: 'Webinar', value: 'webinar' },
        { label: 'Trade Show', value: 'trade_show' },
        { label: 'Conference', value: 'conference' },
        { label: 'Direct Mail', value: 'direct_mail' },
        { label: 'Social Media', value: 'social_media' },
        { label: 'Content Marketing', value: 'content' },
        { label: 'Partner Marketing', value: 'partner' },
      ]
    }),
    
    channel: Field.select({
      group: 'basic',
      label: 'Primary Channel',
      options: [
        { label: 'Digital', value: 'digital' },
        { label: 'Social', value: 'social' },
        { label: 'Email', value: 'email' },
        { label: 'Events', value: 'events' },
        { label: 'Partner', value: 'partner' },
      ]
    }),
    
    // Status
    status: Field.select({
      group: 'basic',
      label: 'Status',
      // `kind` (#2366 row 10, the same defect on the campaign's own path):
      // Aborted is drawn as the unsuccessful end, not as a step after
      // Completed. `test/status-option-kinds.test.ts`.
      options: [
        { label: 'Planning', value: 'planning', color: '#999999', default: true, kind: 'open' },
        { label: 'In Progress', value: 'in_progress', color: '#FFA500', kind: 'open' },
        { label: 'Completed', value: 'completed', color: '#00AA00', kind: 'won' },
        { label: 'Aborted', value: 'aborted', color: '#FF0000', kind: 'lost' },
      ],
      required: true,
      storage: { notNull: true },
      trackHistory: true,
    }),
    
    // Dates
    start_date: Field.date({
      group: 'schedule',
      label: 'Start Date',
      required: true,
      storage: { notNull: true },
    }),
    
    end_date: Field.date({
      group: 'schedule',
      label: 'End Date',
      required: true,
      storage: { notNull: true },
    }),
    
    // Budget & ROI
    budgeted_cost: Field.currency({ 
      group: 'budget',
      label: 'Budgeted Cost',
      min: 0,
    }),
    
    actual_cost: Field.currency({ 
      group: 'budget',
      label: 'Actual Cost',
      min: 0,
    }),
    
    expected_revenue: Field.currency({ 
      group: 'budget',
      label: 'Expected Revenue',
      min: 0,
    }),
    
    // `readonly` (#2366 row 4), here and on the six `num_*` counts below: the
    // metric block — `CAMPAIGN_METRIC_FIELDS` in `campaign.hook.ts` — is the
    // four refresh hooks' to write, never a person's. On the form they were
    // editable, and a 999 typed into Number Sent stayed until the next member
    // write recomputed it (measured on 18.2.0, #2320 Marketing S3).
    //
    // The hooks still land their writes because all four declare
    // `runAs: 'system'`: a `readonly` field is stripped from a non-system
    // write (`FieldSchema.readonly`), and an elevated hook's `ctx.api` is a
    // system write. Three were elevated by #2014 so a rollup does not depend on
    // who fired it; `campaign_metrics_refresh` joined them with this change,
    // for the same reason and because it would otherwise be stripped. Its note
    // says so. `test/campaign-metric-fields-readonly.test.ts` pins both halves:
    // a user's write of a count is dropped, and every refresh still lands.
    actual_revenue: Field.currency({ 
      group: 'budget',
      label: 'Actual Revenue',
      min: 0,
      readonly: true,
    }),
    
    // Metrics
    target_size: Field.number({
      group: 'metrics',
      label: 'Target Size',
      description: 'Target number of leads/contacts',
      min: 0,
    }),
    
    // `readonly`, written by the same four refresh hooks — see the note on
    // `actual_revenue` above.
    // Definition: total members enrolled.
    num_sent: Field.number({
      group: 'metrics',
      label: 'Number Sent',
      min: 0,
      readonly: true,
    }),
    
    num_responses: Field.number({
      group: 'metrics',
      label: 'Number of Responses',
      min: 0,
      readonly: true,
    }),
    
    num_leads: Field.number({
      group: 'metrics',
      label: 'Number of Leads',
      min: 0,
      readonly: true,
    }),
    
    num_converted_leads: Field.number({
      group: 'metrics',
      label: 'Converted Leads',
      min: 0,
      readonly: true,
    }),
    
    num_opportunities: Field.number({
      group: 'metrics',
      label: 'Opportunities Created',
      min: 0,
      readonly: true,
    }),
    
    num_won_opportunities: Field.number({
      group: 'metrics',
      label: 'Won Opportunities',
      min: 0,
      readonly: true,
    }),
    
    // Calculated Metrics (Formula Fields)
    response_rate: Field.formula({
      group: 'metrics',
      label: 'Response Rate %',
      // A percentage in percentage points (docs/developers/number-formats.md,
      // ruling B on hotcrm#2910): the expression keeps `* 100`, and `max: 100`
      // tells the platform the value is points, so the API still reads 25 and
      // the console `25.00%`. A rate, not progress: no bar.
      returnType: 'percent',
      max: 100,
      percentDisplay: 'plain',
      expression: F`coalesce(record.num_sent, 0) > 0 ? (coalesce(record.num_responses, 0) * 100.0) / record.num_sent : 0.0`,
      scale: 2,
    }),
    
    roi: Field.formula({
      group: 'budget',
      label: 'ROI %',
      // Percentage points, as Response Rate % is. `max` bounds nothing on a
      // formula: ROI reads 250 on a campaign that returned 3.5x its cost, and
      // goes negative on a loss, so it is drawn plain, without a bar.
      returnType: 'percent',
      max: 100,
      percentDisplay: 'plain',
      expression: F`coalesce(record.actual_cost, 0) > 0 ? ((coalesce(record.actual_revenue, 0) - record.actual_cost) * 100.0) / record.actual_cost : 0.0`,
      scale: 2,
    }),
    
    // No `parent_campaign`. Campaign hierarchy was declared and never used: no
    // page, doc or report mentioned it, and the honest consumer for it — a
    // rolled-up ROI — cannot be one declaration. `roi` here is a formula over
    // this campaign's OWN `actual_cost` / `actual_revenue`, so a hierarchy ROI
    // would put a second, differently-scoped ROI on the same record and leave
    // every reader to guess which one they were looking at.
    
    // Campaign Assets
    landing_page_url: Field.url({
      group: 'assets',
      label: 'Landing Page',
    }),
    
    is_active: Field.boolean({
      group: 'assets',
      label: 'Active',
      defaultValue: true,
    }),
  },
  
  // Database indexes
  indexes: [
    { fields: ['name'] },
    { fields: ['type'] },
    { fields: ['status'] },
    { fields: ['start_date'] },
    { fields: ['owner_id'] },
  ],
  
  // Enable advanced features
  // API surface. History → Field.trackHistory (ADR-0052).
  enable: {
    apiEnabled: true,
    apiMethods: ['get', 'list', 'create', 'update', 'delete'],
  },
  
  // Validation Rules
  //
  // Predicates below are TOTAL: every `record.x` read is `has()`-guarded, so the
  // rule returns a verdict even when the merged record has no such key. See
  // AGENTS.md "Validation predicates must be TOTAL" and
  // test/object-validation-predicates.test.ts, which fails the build otherwise.
  validations: [
    {
      name: 'end_not_before_start',
      type: 'script',
      severity: 'error',
      message: 'End Date cannot be earlier than Start Date',
      // `<`, not `<=`: a campaign may start and end on the same day (a
      // webinar, a one-day fair), so only an end date BEFORE the start date
      // is a violation (#2633). This deliberately departs from
      // `crm_contract.end_after_start` and `crm_forecast.period_end_after_start`,
      // which still refuse a zero-length range; `test/object-validation-predicates.test.ts`
      // pins both sides of that split.
      condition: P`has(record.end_date) && record.end_date != null && has(record.start_date) && record.start_date != null && record.end_date < record.start_date`,
    },
    {
      name: 'actual_cost_within_budget',
      type: 'script',
      severity: 'warning',
      message: 'Actual Cost exceeds Budgeted Cost',
      condition: P`has(record.actual_cost) && record.actual_cost != null && has(record.budgeted_cost) && record.budgeted_cost != null && record.actual_cost > record.budgeted_cost`,
    },
  ],
  
  // Workflow Rules
  // ⚠️ No `workflows[]` here, and none is possible: object `workflows[]` were
  // removed from the platform. Field updates live in this object's `*.hook.ts`;
  // scheduled status flips and notifications live in `src/*/flows/*.flow.ts`.
});
