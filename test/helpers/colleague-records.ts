// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { VerifyStack } from '@objectstack/verify';
import type { Person } from './verify-stack';
import { INVOICE_KIND } from './invoice-kind';

/**
 * One record of every object the permission sets reach beyond their holder's
 * own, all owned by one person, for the suites that ask what somebody else may
 * do with them (hotcrm#3069, `own-company-*.test.ts`).
 *
 * The records match no sharing rule written for a position: the account is a
 * prospect of no territory, the deal is small, the case is not critical, the
 * campaign has ended. So the answer is the permission set's. Two rules match
 * every record of their object, forecasts for sales managers and projects for
 * finance, and the suites say so where it shows.
 */

type Rec = Record<string, any>;

/** Each object, in an order that deletes a detail before its master. */
export const COLLEAGUE_OBJECTS = [
  'crm_task', 'crm_event', 'crm_case', 'crm_lead', 'crm_campaign', 'crm_forecast',
  'crm_article_feedback', 'crm_expense', 'crm_expense_report', 'crm_expense_request',
  'crm_time_entry', 'crm_timesheet', 'crm_project_budget_line', 'crm_project_budget', 'crm_project_task',
  'crm_project_member', 'crm_project', 'crm_contract_change',
  'crm_invoice_reversal', 'crm_invoice_line', 'crm_invoice_request_line', 'crm_billing_info',
  'crm_opportunity', 'crm_contact', 'crm_account',
] as const;
export type ColleagueObject = (typeof COLLEAGUE_OBJECTS)[number];

/** A harmless change of each record: no status, no amount another rule watches. */
export const EDIT: Record<ColleagueObject, Rec> = {
  crm_task: { subject: 'Edited' }, crm_event: { subject: 'Edited' }, crm_case: { subject: 'Edited' },
  crm_lead: { title: 'Edited' }, crm_campaign: { name: 'Edited' }, crm_forecast: { notes: 'Edited' },
  crm_article_feedback: { comment: 'Edited' }, crm_expense: { notes: 'Edited' }, crm_expense_report: { notes: 'Edited' },
  crm_expense_request: { notes: 'Edited' }, crm_time_entry: { notes: 'Edited' }, crm_timesheet: { notes: 'Edited' },
  crm_project_budget_line: { description: 'Edited' }, crm_project_budget: { reason: 'Edited' }, crm_project_task: { name: 'Edited' },
  crm_project_member: { responsibility: 'consultant' }, crm_project: { description: 'Edited' }, crm_contract_change: { reason: 'Edited' },
  crm_invoice_reversal: { notes: 'Edited' }, crm_invoice_line: { line_title: 'Edited' }, crm_invoice_request_line: { item_name: 'Edited' },
  crm_billing_info: { bank_name: 'Edited' }, crm_opportunity: { next_step: 'Edited' }, crm_contact: { title: 'Edited' },
  crm_account: { description: 'Edited' },
};

/** The records of `owner`, written by the system; `tag` keeps two sets apart. */
export async function recordsOf(verify: VerifyStack, owner: Person, tag: string): Promise<Record<ColleagueObject, string>> {
  const owner_id = owner.id;
  const one = async (object: string, doc: Rec): Promise<string> => String((await verify.seed(object, [doc]))[0]!.id);
  const bare = await one('crm_account', { name: `Bare ${tag}`, type: 'prospect', owner_id });
  const hub = await one('crm_account', { name: `Hub ${tag}`, type: 'prospect', owner_id });
  const contact = { first_name: 'Con', crm_account: hub, owner_id };
  const person = await one('crm_contact', { ...contact, last_name: `Primary ${tag}`, email: `primary-${tag}@colleague.test` });
  const deal = { crm_account: hub, stage: 'proposal', amount: 1_000, close_date: '2030-06-30', owner_id };
  const contract = await one('crm_contract', {
    name: `Contract ${tag}`, crm_account: hub, crm_contact: person, contract_type: 'subscription', contract_value: 12_000,
    start_date: '2026-01-01', end_date: '2030-01-01', contract_term_months: 48, owner_id,
  });
  // Activated on the driver: its approval is another suite's subject.
  const ql = verify.kernel.getService<Rec>('objectql');
  await (ql.getDriverForObject('crm_contract') as Rec).update('crm_contract', contract, { status: 'activated' });
  const project = await one('crm_project', { name: `Project ${tag}`, crm_account: hub, kind: 'delivery', status: 'active', owner_id });
  const card = await one('crm_rate_card', { name: `Card ${tag}`, seniority: 'intermediate', cost_rate: 50, bill_rate: 100, effective_from: '2026-01-01' });
  const member = await one('crm_project_member', { crm_project: project, person: owner_id, responsibility: 'consultant', rate_card: card });
  const budget = await one('crm_project_budget', { crm_project: project });
  const sheet = await one('crm_timesheet', { crm_project: project, period_start: '2026-03-02', period_end: '2026-03-08', status: 'draft', owner_id });
  const invoice = await one('crm_invoice', {
    ...INVOICE_KIND, invoice_number: `CR-${tag}`, crm_account: hub, issue_date: '2026-03-09', amount: 1_130, status: 'issued', owner_id,
  });
  const issued = await one('crm_invoice', {
    ...INVOICE_KIND, invoice_number: `CRI-${tag}`, crm_account: hub, issue_date: '2026-03-09', amount: 1_130, status: 'issued', owner_id,
  });
  const request = await one('crm_invoice_request', { crm_account: hub, crm_contract: contract, requested_by: owner_id, owner_id });
  const article = await one('crm_knowledge_article', { title: `Article ${tag}`, status: 'published', category: 'how_to', body: 'Text', owner_id });
  return {
    crm_account: bare,
    crm_contact: await one('crm_contact', { ...contact, last_name: `Bare ${tag}`, email: `bare-${tag}@colleague.test` }),
    crm_opportunity: await one('crm_opportunity', { ...deal, name: `Deal ${tag}` }),
    crm_lead: await one('crm_lead', { first_name: 'Lea', last_name: `Lead ${tag}`, company: `Lead Co ${tag}`, email: `lead-${tag}@colleague.test`, status: 'new', owner_id }),
    crm_task: await one('crm_task', { subject: `Task ${tag}`, status: 'not_started', priority: 'normal', type: 'other', owner_id }),
    crm_event: await one('crm_event', { subject: `Event ${tag}`, type: 'meeting', status: 'planned', start_datetime: '2030-01-01T10:00:00Z', owner_id }),
    crm_case: await one('crm_case', { subject: `Case ${tag}`, description: 'x', crm_account: hub, origin: 'web', priority: 'medium', status: 'in_progress', owner_id }),
    crm_campaign: await one('crm_campaign', { name: `Campaign ${tag}`, type: 'email', status: 'completed', start_date: '2025-01-01', end_date: '2025-02-01', owner_id }),
    crm_forecast: await one('crm_forecast', {
      period: 'quarter', period_start: '2021-01-01', period_end: '2021-03-31', period_label: `F ${tag}`, source: 'manual', quota: 1_000, commit_amount: 400, owner_id,
    }),
    crm_article_feedback: await one('crm_article_feedback', { crm_knowledge_article: article, verdict: 'helpful', owner_id }),
    crm_expense: await one('crm_expense', { name: `Expense ${tag}`, expense_date: '2026-03-02', category: 'lodging', amount: 100, owner_id }),
    crm_expense_report: await one('crm_expense_report', { name: `Report ${tag}`, status: 'draft', owner_id }),
    crm_expense_request: await one('crm_expense_request', {
      name: `Trip ${tag}`, destination: 'Oslo', start_date: '2030-03-02', end_date: '2030-03-04', estimated_amount: 500, status: 'draft', owner_id,
    }),
    crm_project: project,
    crm_project_member: member,
    crm_project_task: await one('crm_project_task', { crm_project: project, name: `Project task ${tag}`, status: 'not_started' }),
    crm_project_budget: budget,
    crm_project_budget_line: await one('crm_project_budget_line', { crm_project_budget: budget, category: 'other', description: 'Line', quantity: 1, unit_cost: 100 }),
    crm_timesheet: sheet,
    crm_time_entry: await one('crm_time_entry', { crm_timesheet: sheet, entry_date: '2026-03-02', hours: 1, is_billable: true }),
    crm_contract_change: await one('crm_contract_change', { crm_contract: contract, reason: 'More', new_value: 13_000 }),
    crm_billing_info: await one('crm_billing_info', { crm_account: hub, invoice_title: `Title ${tag}`, tax_id: 'TX1' }),
    crm_invoice_line: await one('crm_invoice_line', { crm_invoice: invoice, tax_rate: 13, amount: 100 }),
    crm_invoice_request_line: await one('crm_invoice_request_line', { crm_invoice_request: request, item_name: 'Server', quantity: 1, unit_price: 113, tax_rate: 13 }),
    crm_invoice_reversal: await one('crm_invoice_reversal', { crm_invoice: issued, reason: 'wrong_invoice' }),
  };
}

export type Verb = 'read' | 'edit' | 'transfer' | 'delete';
const ASK: Record<Verb, [method: string, body: (object: ColleagueObject, to: string) => Rec | undefined]> = {
  read: ['GET', () => undefined],
  edit: ['PATCH', (object) => EDIT[object]],
  transfer: ['PATCH', (_object, to) => ({ owner_id: to })],
  delete: ['DELETE', () => undefined],
};

/** The status `who` is answered for `verb` on one record; a transfer gives it to `to`. */
export async function answer(verify: VerifyStack, who: Person, verb: Verb, object: ColleagueObject, id: string, to: string): Promise<[number, string]> {
  const [method, body] = ASK[verb];
  const res = await verify.apiAs(who.token, method, `/data/${object}/${id}`, body(object, to));
  return [res.status, await res.text()];
}

/** The positions whose sets reach other people's records, in the table's order. */
export const COLLEAGUE_POSITIONS = [
  'crm_sales_manager', 'crm_sales_director', 'crm_finance_controller', 'crm_ar_accountant', 'crm_project_manager',
  'crm_project_member', 'crm_marketing_user', 'crm_service_agent', 'crm_service_director', 'crm_sales_rep',
] as const;

/**
 * What a holder of each position, and of nothing else, may do with a
 * colleague's record: (R)ead, (E)dit, (T)ransfer, (D)elete. Measured over REST
 * on HotCRM 842456925, the commit before hotcrm#3069 part B, while the sets
 * held View All and Modify All. With one company it still holds, but for the
 * two cells `own-company-scope.test.ts` names.
 */
export const BEFORE: Record<ColleagueObject, readonly string[]> = {
  //                         manager  director finance  receiv.  proj mgr member   market.  agent    svc dir  rep
  crm_task:                 ['RETD', 'R---', '----', '----', '----', '----', '----', '----', '----', '----'],
  crm_event:                ['RETD', 'R---', '----', '----', '----', '----', '----', '----', '----', '----'],
  crm_case:                 ['R---', 'R---', '----', '----', '----', '----', '----', '----', '----', '----'],
  crm_lead:                 ['RETD', 'R---', '----', '----', '----', '----', 'R---', 'R---', '----', '----'],
  crm_campaign:             ['R---', 'R---', 'R---', 'R---', 'R---', 'R---', 'RET-', 'R---', 'R---', 'R---'],
  crm_forecast:             ['RET-', 'R---', '----', '----', '----', '----', '----', '----', '----', '----'],
  crm_article_feedback:     ['R---', 'R---', '----', '----', '----', '----', 'R---', 'R---', '----', 'R---'],
  crm_expense:              ['R---', 'R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----'],
  crm_expense_report:       ['R---', 'R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----'],
  crm_expense_request:      ['R---', 'R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----'],
  crm_time_entry:           ['R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----', '----'],
  crm_timesheet:            ['R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----', '----'],
  crm_project_budget_line:  ['R---', 'R---', 'RE--', '----', '----', '----', '----', '----', '----', '----'],
  crm_project_budget:       ['R---', 'R---', 'RE--', '----', '----', '----', '----', '----', '----', '----'],
  crm_project_task:         ['----', '----', 'R---', '----', '----', '----', '----', '----', '----', '----'],
  crm_project_member:       ['----', '----', 'R---', '----', '----', '----', '----', '----', '----', '----'],
  crm_project:              ['R---', 'R---', 'RE--', '----', '----', '----', '----', '----', '----', '----'],
  crm_contract_change:      ['R---', 'R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----'],
  crm_invoice_reversal:     ['R---', 'R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----'],
  crm_invoice_line:         ['R---', 'R---', 'RE-D', 'RETD', 'R---', '----', '----', '----', 'R---', '----'],
  crm_invoice_request_line: ['RE-D', 'R---', 'R---', 'R---', '----', '----', '----', '----', '----', '----'],
  crm_billing_info:         ['RE-D', 'R---', 'RE--', 'RETD', 'R---', '----', '----', '----', 'R---', '----'],
  crm_opportunity:          ['RETD', 'R---', 'R---', '----', 'R---', '----', 'R---', '----', '----', '----'],
  crm_contact:              ['RETD', 'R---', 'R---', 'R---', 'R---', 'R---', 'R---', 'R---', 'R---', '----'],
  crm_account:              ['RETD', 'R---', 'R---', 'R---', 'R---', 'R---', 'R---', 'R---', 'R---', '----'],
};
