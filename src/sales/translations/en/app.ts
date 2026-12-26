// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import type { TranslationData } from '@objectstack/spec/system';

/**
 * English (en) — every translation namespace EXCEPT `objects`:
 * `apps`, `messages`, `dashboards`, `pages`, `picklists`.
 *
 * SPLIT AXIS (#1311): translation NAMESPACE first, then CRM DOMAIN FAMILY.
 * Everything that is not `objects` lives in `./app.ts`; `objects` — 69-78% of
 * every bundle — is one file per CRM domain family, and a detail object
 * follows its master. A new row goes in the file for ITS family, never in
 * whichever file is already open: that is how one file re-grows past the 70%
 * advisory band `pnpm hygiene` prints. Full rule and rationale:
 * `src/sales/translations/en.ts`.
 *
 * A namespace `TranslationData` gains later lands here too, and the room is
 * measured: this file is the smaller half of the bundle, and the schema bounds
 * how many namespaces can ever arrive.
 */
export const appSurface: Omit<TranslationData, 'objects'> = {
  apps: {
    crm_enterprise: {
      label: 'Sales',
      description: 'Leads, accounts, opportunities and quotes for the sales team',
      navigation: {
        group_activity: { label: 'Activity' },
        group_sales: { label: 'Sales' },
        group_collection_plan: { label: 'Collection Plan' },
        group_help: { label: 'Help' },
      },
    },
  },
  messages: {
    'common.save': 'Save',
    'common.cancel': 'Cancel',
    'common.delete': 'Delete',
    'common.edit': 'Edit',
    'common.create': 'Create',
    'common.search': 'Search',
    'common.filter': 'Filter',
    'common.export': 'Export',
    'common.back': 'Back',
    'common.confirm': 'Confirm',
    'nav.sales': 'Sales',
    'nav.service': 'Service',
    'nav.marketing': 'Marketing',
    'nav.products': 'Products',
    'nav.analytics': 'Analytics',
    'success.saved': 'Record saved successfully',
    'success.converted': 'Lead converted successfully',
    'confirm.delete': 'Are you sure you want to delete this record?',
    'confirm.convert_lead': 'Convert this lead to account, contact, and opportunity?',
    'error.required': 'This field is required',
    'error.load_failed': 'Failed to load data',
  },
  dashboards: {
    sales_activity_dashboard: {
      label: 'Sales Activity',
      description: 'Who is talking to customers, how often, and which accounts have gone quiet',
      widgets: {
        interactions_held: { title: 'Interactions Logged', description: 'Calls and meetings that actually happened' },
        meetings_booked: { title: 'Meetings Booked', description: 'Meetings on the calendar that have not happened yet' },
        customer_minutes: { title: 'Customer Minutes', description: 'Total time spent in front of customers' },
        tasks_completed: { title: 'Tasks Completed', description: 'Follow-ups closed out — the other half of activity' },
        activity_by_rep: { title: 'Activity by Rep', description: 'Logged interactions per owner' },
        activity_by_week: { title: 'Activity Volume by Week', description: 'Interactions per week' },
        activity_mix: { title: 'Activity Mix', description: 'Calls vs meetings vs demos' },
        activity_by_record_type: { title: 'Where the Activity Lands', description: 'Which part of the funnel is getting attention' },
        deal_activity: { title: 'Interactions on Deals', description: 'Logged interactions linked to an opportunity' },
        open_deals_for_activity: { title: 'Open Deals', description: 'Opportunities still in play' },
        quiet_accounts_30: { title: 'Quiet 30+ Days', description: 'Active accounts with no logged interaction in a month' },
        quiet_accounts_60: { title: 'Quiet 60+ Days', description: 'Two months of silence — the at-risk threshold' },
        quiet_accounts_90: { title: 'Quiet 90+ Days', description: 'A quarter with no contact' },
      },
    },
    crm_overview_dashboard: {
      label: 'CRM Overview',
      description: 'Revenue metrics, pipeline analytics, and deal insights',
      widgets: {
        total_revenue: { title: 'Total Revenue (Selected Period)', description: 'Closed-won revenue in the selected period' },
        active_deals: { title: 'Open Deals (Selected Period)', description: 'Open opportunities closing in the selected period' },
        won_deals: { title: 'Deals Won (Selected Period)', description: 'Closed-won deals in the selected period' },
        avg_deal_size: { title: 'Avg Deal Size (Selected Period)', description: 'Average value of closed-won deals in the selected period' },
        lead_source: { title: 'Lead Source', description: 'Pipeline value by acquisition channel' },
        pipeline_by_stage: { title: 'Pipeline by Stage', description: 'Open opportunity value at each sales stage' },
        pipeline_by_owner: { title: 'Pipeline by Owner', description: 'Open pipeline value and deal count per sales rep' },
      },
    },
    executive_dashboard: {
      label: 'Executive Overview',
      description: 'High-level revenue, customer, and pipeline KPIs for leadership',
      widgets: {
        total_revenue_ytd: { title: 'Total Revenue (YTD)', description: 'Closed-won revenue this year' },
        total_accounts: { title: 'Active Accounts', description: 'Customers with at least one active relationship' },
        total_contacts: { title: 'Total Contacts', description: 'People in our address book' },
        open_leads: { title: 'Open Leads', description: 'Unconverted leads in the funnel' },
        revenue_trend: { title: 'Revenue Trend', description: 'Closed-won revenue over the last 12 months' },
        revenue_by_industry: { title: 'Revenue by Industry', description: 'YTD closed-won revenue split by customer industry' },
        pipeline_by_stage: { title: 'Pipeline by Stage', description: 'Open opportunity value at each sales stage' },
        new_accounts_by_month: { title: 'New Accounts', description: 'Account creation cadence — last 6 months' },
        accounts_by_industry: { title: 'Accounts by Industry', description: 'Total annual revenue and account count per industry' },
      },
    },
    sales_dashboard: {
      label: 'Sales Performance',
      description: 'Pipeline analytics, win rate trends, and rep performance',
      widgets: {
        total_pipeline_value: { title: 'Open Pipeline (Selected Period)', description: 'Value of open opportunities closing in the selected period' },
        closed_won_qtd: { title: 'Closed Won (QTD)', description: 'Revenue closed this quarter' },
        open_opportunities: { title: 'Open Deals (Selected Period)', description: 'Open opportunities closing in the selected period' },
        avg_deal_size: { title: 'Avg Deal Size (QTD)', description: 'Average value of closed-won deals this quarter' },
        pipeline_by_stage: { title: 'Pipeline by Stage', description: 'Open opportunity value at each sales stage' },
        pipeline_by_forecast_category: { title: 'Pipeline by Forecast Category', description: 'Open pipeline grouped by sales forecast category' },
        lead_source_breakdown: { title: 'Lead Source', description: 'Where our pipeline is coming from' },
        open_pipeline_by_owner: { title: 'Open Pipeline by Owner', description: 'In-flight pipeline value, deal count and avg win probability per rep' },
        quota_attainment_by_rep: { title: 'Quota Attainment by Rep', description: 'Current-quarter quota, closed revenue and attainment per rep. Fills once the nightly forecast snapshot opens the quarter and a manager sets each quota' },
        pipeline_stage_by_source: { title: 'Pipeline by Stage × Lead Source', description: 'Cross-tab of open opportunity amount by stage and source' },
        win_rate_12m: { title: 'Win Rate (12M)', description: 'Deals won as a share of all deals settled in the last 12 months' },
        won_deals_12m: { title: 'Deals Won (12M)', description: 'The numerator of the win rate' },
        lost_deals_12m: { title: 'Deals Lost (12M)', description: 'The other half of the win-rate denominator' },
        win_rate_by_owner: { title: 'Win / Loss by Rep', description: 'Deals won, deals lost and win rate per rep — last 12 months' },
        win_rate_by_lead_source: { title: 'Win / Loss by Lead Source', description: 'Which sources produce deals that actually close — last 12 months' },
        loss_reason_breakdown: { title: 'Why We Lose', description: 'Lost deals by reason — last 12 months' },
      },
    },
  },
  pages: {
    // The contract's print page (#2317), its one authored page (#2740).
    contract_print_page: {
      label: 'Contract Document',
      description: 'The contract as a printable document: parties, term, value, billing, terms and signatures.',
    },
  },
  // `form` items (ADR-0159), keyed by the form's full name `OBJECT.KEY`. The
  // public Web-to-Lead form's heading (#2284), which `GET /forms/:slug` serves
  // translated. Its section headings are the object's `_sections` (D8: the
  // object-level default, shared with the field groups on purpose).
  forms: {
    'crm_lead.web_to_lead': { title: 'Contact Us' },
  },
  // Shared option lists (`src/<pkg>/picklists/*.picklist.ts`), translated ONCE:
  // every field that references a list (`Field.select({ picklist })`) inherits
  // these option labels, so a field-level `options` entry exists only for a
  // field with inline options of its own.
  picklists: {
    salutation: {
      label: 'Salutation',
      options: { mr: 'Mr.', ms: 'Ms.', mrs: 'Mrs.', dr: 'Dr.', prof: 'Prof.' },
    },
    industry: {
      label: 'Industry',
      options: {
        technology: 'Technology', software: 'Software / SaaS', finance: 'Finance',
        healthcare: 'Healthcare', retail: 'Retail', manufacturing: 'Manufacturing',
        education: 'Education', real_estate: 'Real Estate', media: 'Media & Entertainment',
        logistics: 'Logistics', hospitality: 'Hospitality', energy: 'Energy & Utilities',
        government: 'Government', nonprofit: 'Non-profit', other: 'Other',
      },
    },
    lead_source: {
      label: 'Lead Source',
      options: {
        web: 'Web', referral: 'Referral', event: 'Event / Trade Show',
        webinar: 'Webinar', partner: 'Partner', advertisement: 'Advertisement',
        paid_search: 'Paid Search', social: 'Social Media', content: 'Content / Blog',
        cold_call: 'Cold Call', email_campaign: 'Email Campaign', other: 'Other',
      },
    },
    payment_terms: {
      label: 'Payment Terms',
      options: {
        net_15: 'Net 15', net_30: 'Net 30', net_60: 'Net 60',
        net_90: 'Net 90', due_on_receipt: 'Due on Receipt',
      },
    },
    related_to_type: {
      label: 'Related To Type',
      options: {
        crm_account: 'Account', crm_contact: 'Contact', crm_opportunity: 'Opportunity',
        crm_lead: 'Lead', crm_case: 'Case',
      },
    },
  },
  // Approval flows (#2060 item 13, #2284): the flow's own `label`, and each
  // `approval` node's step label under `approvals.<node>.label` (spec 18.1.0),
  // the step name an approval request shows the submitter and the approvers.
  // The source copy, verbatim from the flow files, so the other three packs
  // translate a key en also carries. Screen-flow copy is not repeated here:
  // en reads it from the flow source.
  flows: {
    // Draft Contract on an order (#2558); its screen copy is read from the flow source.
    sales_order_draft_contract: { label: 'Draft Contract from Order' },
    sales_order_draft_contract_write: { label: 'Draft Contract from Order (write)' },
    sales_order_draft_contract_account: { label: 'Draft Contract from Order (account approval)' },
    account_approval: {
      label: 'Account Approval',
      approvals: { account_review: { label: 'Account Review' } },
    },
    // Resubmit for Approval on a rejected account (#2979): the same review.
    account_resubmit_approval: {
      label: 'Resubmit Account for Approval',
      approvals: { account_review: { label: 'Account Review' } },
    },
    lead_conversion_approval: {
      label: 'Lead Conversion Approval',
      approvals: { conversion_review: { label: 'Lead Conversion Review' } },
    },
    // Order approval (hotcrm#3090).
    sales_order_approval: {
      label: 'Order Approval',
      approvals: {
        manager_review: { label: 'Sales Manager Review' },
        direct_manager_review: { label: 'Direct Manager Review' },
        director_review: { label: 'Sales Director Review' },
      },
    },
    // Contract approval (hotcrm#3086).
    contract_approval: {
      label: 'Contract Approval',
      approvals: {
        manager_review: { label: 'Sales Manager Review' },
        direct_manager_review: { label: 'Direct Manager Review' },
        director_review: { label: 'Sales Director Review' },
      },
    },
    // Change order approval (hotcrm#2809).
    contract_change_approval: {
      label: "Change Order Approval",
      approvals: {
        manager_review: { label: "Sales Manager Review" },
        direct_manager_review: { label: "Direct Manager Review" },
        director_review: { label: "Sales Director Review" },
      },
    },
    opportunity_approval: {
      label: 'Large Deal Approval',
      approvals: {
        manager_review: { label: 'Sales Manager Review' },
        director_signoff: { label: 'Sales Director Sign-off' },
      },
      // The save notice the submitter reads (#2398), verbatim from the flow.
      notices: {
        notice_sent_for_approval: {
          message: 'Sent {{ record.name }} for approval. The deal stays locked until the approval is decided.',
        },
      },
    },
    opportunity_qualification_approval: {
      label: 'Opportunity Qualification Approval',
      approvals: { qualification_review: { label: 'Qualification Review' } },
    },
    opportunity_status_change_approval: {
      label: 'Opportunity Status Change Approval',
      approvals: { status_review: { label: 'Status Change Review' } },
    },
  },
};
