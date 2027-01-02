// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { ObjectTranslationData } from '@objectstack/spec/system';

import { activityActions } from './_shared';

/**
 * English (en) — `objects` translations for the PIPELINE family:
 * demand and the deals it becomes, plus the roll-up that forecasts them.
 *
 * Roster: `crm_lead`, `crm_opportunity`, `crm_opportunity_line_item`, `crm_forecast`.
 *
 * SPLIT AXIS (#1311): translation NAMESPACE first, then CRM DOMAIN FAMILY.
 * Everything that is not `objects` lives in `./app.ts`; `objects` — 69-78% of
 * every bundle — is one file per CRM domain family, and a detail object
 * follows its master. A new row goes in the file for ITS family, never in
 * whichever file is already open: that is how one file re-grows past the 70%
 * advisory band `pnpm hygiene` prints. Full rule and rationale:
 * `src/sales/translations/en.ts`.
 */
export const pipeline: Record<string, ObjectTranslationData> = {
  crm_lead: {
    label: 'Lead',
    pluralLabel: 'Leads',
    fields: {
      first_name: { label: 'First Name' },
      last_name: { label: 'Last Name' },
      company: { label: 'Company' },
      title: { label: 'Title' },
      email: { label: 'Email' },
      phone: { label: 'Phone' },
      status: {
        label: 'Status',
        options: {
          new: 'New', contacted: 'Contacted', qualified: 'Qualified',
          unqualified: 'Unqualified', converted: 'Converted',
        },
      },
      lead_source: { label: 'Lead Source' },
      owner_id: { label: 'Lead Owner' },
      is_converted: { label: 'Converted' },
      description: { label: 'Description' },
      salutation: { label: 'Salutation' },
      full_name: { label: 'Full Name' },
      industry: { label: 'Industry' },
      mobile: { label: 'Mobile' },
      phone_normalized: { label: 'Phone (Normalized)', help: 'Match key for the duplicate check: Phone as digits, without an extension and without the country code of mainland China. Maintained by a hook, never edit directly.' },
      mobile_normalized: { label: 'Mobile (Normalized)', help: 'Match key for the duplicate check: Mobile as digits, without an extension and without the country code of mainland China. Maintained by a hook, never edit directly.' },
      website: { label: 'Website' },
      rating: { label: 'Lead Score', help: 'Leave blank and a new lead is scored for you (1-5 stars) from its email domain, phone or mobile, job title, industry and company size. The manual page Leads — Routing & Conversion lists what each one adds.' },
      converted_account: { label: 'Converted Account' },
      converted_contact: { label: 'Converted Contact' },
      converted_opportunity: { label: 'Converted Opportunity' },
      converted_date: { label: 'Converted Date' },
      address: { label: 'Address' },
      annual_revenue: { label: 'Annual Revenue' },
      number_of_employees: { label: 'Number of Employees' },
      notes: { label: 'Notes', help: 'Working notes on this lead — supports formatting.' },
      do_not_call: { label: 'Do Not Call' },
      email_opt_out: { label: 'Email Opt Out' },
      disqualification_reason: {
        label: 'Disqualification Reason',
        help: 'Required when status is Unqualified',
        options: {
          not_a_fit: 'Not a Fit', no_budget: 'No Budget', wrong_persona: 'Wrong Persona',
          unreachable: 'Unreachable', duplicate: 'Duplicate', competitor: 'Competitor',
          other: 'Other',
        },
      },
      duplicate_of_type: {
        label: 'Duplicate Of',
        help: 'Which object holds the surviving record this lead repeats.',
        // `erased` is a tombstone, not a choice: the form does not offer it
        // (see `src/sales/views/lead.view.ts`), but a lead whose survivor was
        // deleted carries it, so it needs a label wherever the record is
        // READ — detail page, list column, export. Untranslated it would
        // render as the raw `erased`.
        options: { crm_lead: 'Lead', crm_contact: 'Contact', erased: 'Erased Record' },
      },
      duplicate_of_lead: { label: 'Duplicate Of Lead' },
      duplicate_of_contact: { label: 'Duplicate Of Contact' },
      duplicate_status: {
        label: 'Duplicate Status',
        help: 'Suspected = flagged automatically at intake. Confirmed = a human verified the match.',
        options: { suspected: 'Suspected', confirmed: 'Confirmed' },
      },
      duplicate_matched_by: {
        label: 'Matched By',
        help: 'What is the same on this lead and on the record it may repeat.',
        options: { email: 'The same email address', phone: 'The same phone number' },
      },
      display_title: { label: 'Display Title' },
      company_normalized: {
        label: 'Company (Normalized)',
        help: 'Match key for lead conversion: Company lower-cased, trimmed, with internal whitespace collapsed. Maintained by the lead_duplicate_check hook — never edit directly.',
      },
      next_followup_date: { label: 'Next Follow-up Date' },
      last_contacted_date: { label: 'Last Contacted' },
      need_type: {
        label: 'Need Type',
        help: 'What this prospect is asking for. Routing, prioritisation and demand reporting read this.',
        options: {
          new_implementation: 'New Implementation', expansion: 'Expansion',
          replacement: 'Replacement', renewal: 'Renewal', consulting: 'Consulting',
          support: 'Support & Maintenance', other: 'Other',
        },
      },
      need_type_label: { label: 'Need Type (Text)' },
      estimated_amount: {
        label: 'Estimated Amount',
        help: 'Estimated value of this demand, before qualification. Prefills the deal amount at conversion.',
      },
      conversion_approval_status: {
        label: 'Conversion Approval',
        help: 'Whether this lead has been signed off for conversion. Not Required means no approval is asked for — the shipped default.',
        options: {
          not_required: 'Not Required', pending: 'Pending',
          approved: 'Approved', rejected: 'Rejected',
        },
      },
    },
    _views: {
      all_leads: {
        label: 'All Leads',
        emptyState: { title: 'No Leads Yet', message: 'Get started by creating your first lead' },
      },
      kanban_by_status: { label: 'Lead Pipeline' },
      calendar_by_created: { label: 'Lead Calendar' },
      gallery_view: { label: 'Lead Cards' },
      my_leads: { label: 'My Leads' },
      high_priority: { label: 'High Priority' },
      hot_leads: { label: '🔥 Hot Leads' },
      overdue_follow_up: {
        label: 'Overdue Follow-up',
        emptyState: {
          title: 'No Overdue Follow-ups',
          message: 'No open lead you can see is past its follow-up date.',
        },
      },
      suspected_duplicates: {
        label: 'Suspected Duplicates',
        emptyState: {
          title: 'No Suspected Duplicates',
          message: 'Nothing to review — every re-captured email and phone number has been checked.',
        },
      },
    },
    _sections: {
      identity: { label: 'Identity' },
      company_info: { label: 'Company Information' },
      contact_info: { label: 'Contact Information' },
      qualification: { label: 'Qualification' },
      assignment: { label: 'Assignment' },
      address: { label: 'Address' },
      additional: { label: 'Additional Info' },
      preferences: { label: 'Communication Preferences' },
      conversion: { label: 'Conversion' },
      duplicates: { label: 'Duplicate Management' },
      // The detail page's sections reference the groups above (#806), so it
      // has no section names of its own.
      // Section names of the public Web-to-Lead form (the `form` item
      // `crm_lead.web_to_lead`, src/sales/forms/lead.form.ts, #1100, #2843).
      // The New and Edit dialogs read the groups above (#2820), so they have
      // no section names of their own.
      tell_us_about_yourself: { label: 'Tell us about yourself' },
      about_your_company: { label: 'About your company' },
      how_can_we_help: { label: 'How can we help?' },
    },
    _actions: {
      ...activityActions,
      convert_lead: {
        label: 'Convert Lead',
        successMessage: 'Lead converted successfully!',
      },
      create_campaign: {
        label: 'Add to Campaign',
        successMessage: '{{ result.output.campaignName }}: {{ result.output.addedCount }} added, {{ result.output.alreadyCount }} already a member.',
        params: {
          campaignId: { label: 'Campaign' },
        },
      },
      qualify_lead: {
        label: 'Qualify Lead',
        successMessage: 'Lead qualified.',
      },
      schedule_followup: {
        label: 'Schedule Follow-up',
        successMessage: 'Follow-up scheduled.',
      },
    },
  },
  crm_opportunity: {
    label: 'Opportunity',
    pluralLabel: 'Opportunities',
    fields: {
      name: { label: 'Opportunity Name' },
      crm_account: { label: 'Account' },
      primary_contact: { label: 'Primary Contact' },
      owner_id: { label: 'Opportunity Owner' },
      amount: { label: 'Amount', help: 'Typed here, or, once this opportunity has product lines of its own, the sum of those lines.' },
      expected_revenue: { label: 'Expected Revenue' },
      stage: {
        label: 'Stage',
        options: {
          prospecting: 'Prospecting', qualification: 'Qualification',
          needs_analysis: 'Needs Analysis', proposal: 'Proposal',
          negotiation: 'Negotiation', closed_won: 'Closed Won', closed_lost: 'Closed Lost',
        },
      },
      probability: { label: 'Probability (%)' },
      close_date: { label: 'Close Date' },
      type: {
        label: 'Type',
        options: {
          new_business: 'New Business',
          existing_upgrade: 'Existing Customer - Upgrade',
          existing_renewal: 'Existing Customer - Renewal',
          existing_expansion: 'Existing Customer - Expansion',
        },
      },
      forecast_category: {
        label: 'Forecast Category',
        options: {
          pipeline: 'Pipeline', best_case: 'Best Case',
          commit: 'Commit', omitted: 'Omitted', closed: 'Closed',
        },
      },
      description: { label: 'Description' },
      next_step: { label: 'Next Step' },
      lead_source: { label: 'Lead Source' },
      crm_campaign: { label: 'Campaign', help: 'Marketing campaign that generated this opportunity' },
      days_in_stage: { label: 'Days in Current Stage' },
      stage_entry_date: {
        label: 'Stage Entry Date',
        help: 'Date this opportunity entered its current stage.',
      },
      is_private: { label: 'Private' },
      approval_status: {
        label: 'Approval Status',
        options: { not_required: 'Not Required', pending: 'Pending', approved: 'Approved', rejected: 'Rejected' },
      },
      approved_date: { label: 'Approved Date' },
      approved_amount: { label: 'Approved Amount' },
      approval_requested: { label: 'Approval Requested' },
      submitted_by: { label: 'Submitted By' },
      approval_amount: { label: 'Approval Amount', help: 'The Amount this deal was submitted for approval at. An approval approves this figure, even if the Amount changes while it is pending.' },
      win_reason: {
        label: 'Win Reason',
        help: 'Why this deal was won. Required to close an opportunity as Won.',
        options: {
          better_product: 'Better Product', better_price: 'Better Price', relationship: 'Existing Relationship',
          better_support: 'Better Support', best_fit: 'Best Fit / Features',
          quote_accepted: 'Quote Accepted', other: 'Other',
        },
      },
      loss_reason: {
        label: 'Loss Reason',
        help: 'Why this deal was lost. Required to close an opportunity as Lost.',
        options: {
          price: 'Price Too High', competitor: 'Lost to Competitor', no_budget: 'No Budget',
          no_decision: 'No Decision', timing: 'Bad Timing', features: 'Missing Features', other: 'Other',
        },
      },
      loss_details: {
        label: 'Loss/Win Details',
        help: 'Free-text context behind the win or loss reason.',
      },
      // REQ-0006 — qualification, the customer's procurement calendar, the
      // deal narrative, the business line and the status-change gate.
      will_bid: {
        label: 'Will Bid',
        help: 'Whether we intend to bid. Unset means the decision is open.',
      },
      controllability: { label: 'Controllability', options: { high: 'High', medium: 'Medium', low: 'Low' } },
      priority: { label: 'Priority', options: { high: 'High', medium: 'Medium', low: 'Low' } },
      deal_level: { label: 'Deal Level', options: { strategic: 'Strategic', key: 'Key', standard: 'Standard' } },
      is_subcontracted: { label: 'Involves Subcontracting' },
      subcontracting_note: { label: 'Subcontracting Note' },
      customer_initiation_date: { label: 'Customer Initiation Date' },
      expected_tender_date: { label: 'Expected Tender Date' },
      expected_signing_date: { label: 'Expected Signing Date' },
      expected_tender_amount: { label: 'Expected Tender Amount' },
      expected_signing_amount: { label: 'Expected Signing Amount' },
      business_line: {
        label: 'Business Line',
        options: {
          product: 'Product', services: 'Professional Services', consulting: 'Consulting',
          support: 'Support & Maintenance', other: 'Other',
        },
      },
      customer_background: { label: 'Customer Background' },
      project_background: { label: 'Project Background' },
      risk_analysis: { label: 'Risk Analysis' },
      payment_terms: { label: 'Payment Terms' },
      requested_status: { label: 'Requested Status', options: { closed_won: 'Won', closed_lost: 'Lost' } },
      status_change_approval_status: {
        label: 'Status Change Approval',
        options: { not_required: 'Not Required', pending: 'Pending', approved: 'Approved', rejected: 'Rejected' },
      },
      // REQ-0006 step 11 — the 立项 (qualification) approval gate.
      qualification_requested: {
        label: 'Request Qualification Approval',
        help: 'Tick to send this deal for qualification approval. A rejection clears it; tick it again to ask again.',
      },
      qualification_approval_status: {
        label: 'Qualification Approval',
        options: { not_required: 'Not Required', pending: 'Pending', approved: 'Approved', rejected: 'Rejected' },
      },
    },
    _views: {
      tender_this_quarter: {
        label: 'Tender This Quarter',
        emptyState: {
          title: 'No Tenders Expected This Quarter',
          message: 'This tab lists open deals whose customer-side tender date falls inside the current quarter. Record Expected Tender Date on a deal to see it here.',
        },
      },
      open_opportunities: { label: 'Open Deals' },
      all_opportunities: { label: 'All Opportunities' },
      pipeline_kanban: { label: 'Sales Pipeline' },
      close_date_calendar: { label: 'Forecast Calendar' },
      deal_timeline: { label: 'Deal Timeline' },
      deal_gallery: { label: 'Deal Cards' },
      my_open_deals: { label: 'My Open Deals' },
      stale_opportunities: { label: '⚠️ Stale Opportunities · Longest in Stage First' },
      closing_this_quarter: {
        label: 'Closing This Quarter',
        emptyState: {
          title: 'No Deals Closing This Quarter',
          message: 'This tab lists open commit and best-case deals with a close date inside the current quarter. Nothing matches right now — deals closing later are on the Open Deals tab.',
        },
      },
    },
    _sections: {
      basic: { label: 'Basic Information' },
      line_items: { label: 'Opportunity Line Items' },
      financials: { label: 'Financials' },
      sales_process: { label: 'Sales Process' },
      classification: { label: 'Classification' },
      campaign: { label: 'Campaigns' },
      notes: { label: 'Notes & Next Steps' },
      qualification: { label: 'Qualification' },
      narrative: { label: 'Deal Narrative' },
      crm_forecast: { label: 'Forecast & Metrics' },
      // The detail page's sections reference the groups above (#1452), so it
      // has no section names of its own.
    },
    _actions: {
      ...activityActions,
      clone_opportunity: {
        label: 'Clone Opportunity',
        successMessage: 'Created "{{ result.name }}". You are now on the copy.',
      },
      mass_update_stage: {
        label: 'Update Stage',
        successMessage: 'Stage updated.',
        params: {
          stage: { label: 'New Stage' },
        },
      },
      submit_opportunity_approval: {
        label: 'Submit for Approval',
        description: 'An opportunity of 100,000 or more needs approval. Submit it for approval before you submit its quote.',
        confirmText: 'Submit for approval at the current amount? You can keep editing the opportunity while it is pending; the approval decides the amount at submission.',
        successMessage: 'Opportunity {{ record.name }} submitted for approval.',
      },
      generate_quote: {
        label: 'Generate Quote',
        successMessage: 'Quote created from opportunity!',
      },
    },
  },
  crm_forecast: {
    label: 'Forecast',
    pluralLabel: 'Forecasts',
    description: 'Periodic pipeline snapshot by owner used for revenue forecasting',
    fields: {
      owner_id: { label: 'Owner' },
      period: { label: 'Period', options: { month: 'Month', quarter: 'Quarter' } },
      period_start: {
        label: 'Period Start',
        help: 'Must be the first day of the period — e.g. 2026-08-01 for Aug 2026. A quarterly forecast must additionally start on a quarter boundary: January 1, April 1, July 1 or October 1.',
      },
      period_end: {
        label: 'Period End',
        help: 'Normally derived automatically from Period and Period Start. If set by hand, it must be the last day of that period — e.g. 2026-09-30 for a quarter starting 2026-07-01, or 2026-08-31 for Aug 2026.',
      },
      period_label: { label: 'Period Label', help: 'Human-friendly label, e.g. "Q3 2026" or "Aug 2026".' },
      snapshot_date: { label: 'Snapshot Date', help: 'The day this snapshot was captured.' },
      source: {
        label: 'Source',
        options: { scheduled: 'Scheduled snapshot', ai: 'AI skill', manual: 'Manual entry' },
      },
      quota: { label: 'Quota' },
      pipeline_amount: {
        label: 'Pipeline',
        help: 'Sum of all open opportunities closing in this period (any stage).',
      },
      best_case_amount: {
        label: 'Best Case',
        help: 'Open opportunities in the Best Case or Commit forecast category.',
      },
      commit_amount: {
        label: 'Commit',
        help: 'Open opportunities in the Commit forecast category (owner-committed).',
      },
      closed_amount: { label: 'Closed Won', help: 'Already-closed-won amount in this period.' },
      expected_amount: {
        label: 'Expected',
        help: 'Closed Won + Commit — what the owner reasonably expects to land.',
      },
      attainment_pct: { label: 'Attainment %', help: 'Closed Won ÷ Quota × 100. Reads 0% until a positive quota is set.' },
      coverage_ratio: {
        label: 'Coverage',
        help: 'Pipeline ÷ (Quota − Closed Won) — whether enough pipeline remains to cover the gap. Reads 0 once the quota is already met.',
      },
      notes: { label: 'Notes' },
      display_title: { label: 'Display Title' },
      owner_name: { label: 'Owner Name', help: "The owner's name, kept in step with the user record. It is part of the forecast's title." },
      seed_key: {
        label: 'Seed Key',
        help: 'Demo-fixture identity. Written only by the seed loader; empty on every real snapshot.',
      },
    },
    _views: {
      all_forecasts: { label: 'All Forecasts' },
      this_quarter_forecasts: {
        label: 'This Quarter',
        emptyState: {
          title: 'This Quarter Has No Snapshots Yet',
          message: 'Quarterly snapshots are written by the nightly forecast sweep. Until it has run once for the current quarter this view is empty — settled quarters are on the All tab.',
        },
      },
      my_forecast: { label: 'My Forecast' },
    },
    _sections: {
      basic: { label: 'Snapshot' },
      amounts: { label: 'Amounts' },
      meta: { label: 'Source' },
    },
  },
};
