// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { defineView } from '@objectstack/spec/ui';
import { sellerNotOwningCompanyView } from './_seller-not-owning-company';

/**
 * Contract Views
 *
 *   • grid     — contract register with renewal info
 *   • calendar — start/end dates
 *   • gantt    — contract terms timeline
 *   • timeline — chronological contract stream
 *   • grid     — ended in the last 90 days, to follow up (hotcrm#3259)
 *   • grid     — contracts whose seller is not their owning company
 */
export const ContractViews = defineView({
  list: {
    type: 'grid',
    name: 'all_contracts',
    label: 'All Contracts',
    userActions: { editInline: true },
    data: { provider: 'object', object: 'crm_contract' },
    columns: [
      // The name first, the number beside it (hotcrm#2746).
      { field: 'name', width: 240, link: true, pinned: 'left' },
      { field: 'contract_number', width: 130 },
      { field: 'crm_account', width: 200 },
      { field: 'crm_opportunity', width: 200 },
      { field: 'status', width: 130, sortable: true },
      { field: 'contract_value', width: 140, align: 'right', summary: 'sum' },
      { field: 'contract_term_months', width: 130, align: 'right' },
      { field: 'start_date', width: 130, sortable: true },
      { field: 'end_date', width: 130, sortable: true },
      { field: 'auto_renewal', width: 110, align: 'center' },
      { field: 'owner_id', width: 150 },
    ],
    sort: [{ field: 'end_date', order: 'asc' }],
    pagination: { pageSize: 25 },
    selection: { type: 'multiple' },
    appearance: {
      allowedVisualizations: ['grid', 'calendar', 'gantt', 'timeline'],
    },
    // Binds the 'calendar' entry above: renewal dates, same as the dedicated
    // `renewal_calendar` view and the field this list sorts by. A contract
    // calendar answers "what renews when" — the start -> end term SPAN is
    // already carried by `contract_gantt` and `contract_timeline`, which is
    // why `end_date` is the start of the event here rather than an end.
    calendar: {
      startDateField: 'end_date',
      titleField: 'name',
      colorField: 'status',
    },
  },

  listViews: {
    /** Renewal calendar (highlights upcoming end dates) */
    renewal_calendar: {
      name: 'renewal_calendar',
      type: 'calendar',
      label: 'Renewal Calendar',
      data: { provider: 'object', object: 'crm_contract' },
      columns: ['name', 'contract_number', 'crm_account', 'status'],
      calendar: {
        startDateField: 'end_date',
        titleField: 'name',
        colorField: 'status',
      },
    },

    /** Contract terms gantt */
    contract_gantt: {
      name: 'contract_gantt',
      type: 'gantt',
      label: 'Contract Terms',
      data: { provider: 'object', object: 'crm_contract' },
      columns: ['name', 'contract_number', 'crm_account', 'contract_value'],
      gantt: {
        startDateField: 'start_date',
        endDateField: 'end_date',
        titleField: 'name',
        // Opens at Quarter (#2367 row 4): a contract term runs a year or
        // more, so the Day default showed one week of one bar.
        viewMode: 'quarter',
      },
    },

    /** Chronological timeline */
    contract_timeline: {
      name: 'contract_timeline',
      type: 'timeline',
      label: 'Contract Timeline',
      data: { provider: 'object', object: 'crm_contract' },
      columns: ['name', 'contract_number', 'crm_account'],
      timeline: {
        startDateField: 'start_date',
        endDateField: 'end_date',
        titleField: 'name',
        groupByField: 'crm_account',
        colorField: 'status',
        scale: 'quarter',
      },
    },

    /**
     * Ended, to follow up (hotcrm#3259): contracts that ended in the last 90
     * days, for a renewal or a close-out. Activated AND Expired, not Activated
     * alone: `contract_expiration` turns an Activated contract Expired the
     * night after its End Date wherever scheduled work runs, so "ended and
     * still Activated" would be empty on most installs. Terminated is left
     * out: it was closed on purpose. This is not a "handled" mark — a
     * contract leaves after 90 days or when its End Date changes.
     *
     * `{today}` and `{90_days_ago}` resolve on the read path to day strings
     * (`resolveFilterTokens`), measured against a real engine in
     * `test/contract-ended-follow-up-view.test.ts`.
     */
    ended_to_follow_up: {
      name: 'ended_to_follow_up',
      type: 'grid',
      label: 'Ended, to follow up',
      userActions: { editInline: true },
      data: { provider: 'object', object: 'crm_contract' },
      columns: ['name', 'contract_number', 'crm_account', 'status', 'contract_value', 'end_date', 'auto_renewal', 'owner_id'],
      filter: [
        { field: 'status', operator: 'in', value: ['activated', 'expired'] },
        { field: 'end_date', operator: 'less_than', value: '{today}' },
        { field: 'end_date', operator: 'greater_than_or_equal', value: '{90_days_ago}' },
      ],
      sort: [{ field: 'end_date', order: 'desc' }],
    },

    /** Documents to check in a group of companies (hotcrm#3068) */
    seller_not_owning_company: sellerNotOwningCompanyView('crm_contract', { number: 'contract_number', amount: 'contract_value' }),
  },
});
