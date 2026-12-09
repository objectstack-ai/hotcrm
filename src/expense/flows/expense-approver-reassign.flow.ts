// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
type Flow = Automation.Flow;

/**
 * A reassigned approval moves the Approver with it (hotcrm#2972).
 *
 * Every approval of an expense report or a travel request writes the person
 * its first step waits on into the record's `approver` before the request
 * opens: the submitter's manager (`./expense-report-approval.flow.ts`,
 * `./expense-request-approval.flow.ts`) or the project's Project Manager
 * (Project Delivery's two project flows). All four name that step
 * `approver_review`. `expense_report_approver_edit`,
 * `expense_request_approver_edit` and, through the report's hook,
 * `expense_approver_edit` share the record and its expenses to that field.
 *
 * When that step is handed to someone else (an administrator's reassign from
 * the Inbox, or an approver handing on their own slot), the platform records a
 * `reassign` action on the request (`sys_approval_action`). This flow reads
 * it and writes the person the step was handed to into the record's
 * `approver`, so the report's hook moves each expense's Approver with it and
 * sharing follows the field: the new approver opens what they are asked to
 * decide, with or without a reporting line to the submitter.
 *
 * ## What it leaves alone
 *
 * - **The finance step.** A report's `approver` is the first step's person;
 *   Finance Controllers read every report and expense through their
 *   permission sets, so a reassign on `finance_review` writes nothing.
 * - **A slot that names no person.** The Inbox hands a step to a person by
 *   their user id; a step handed to a position, a team or an address no user
 *   id answers to keeps the record's Approver as it was.
 *
 * `runAs: 'system'`: a request is read and the record written whoever moved
 * the slot, an `approver` is read-only to people, and the record is held by
 * its approval while it waits. Every read is keyed to one id (rule 10).
 */

/** Entry: a reassign of the step that stamped the Approver, on a report or a travel request. */
export const EXPENSE_APPROVER_REASSIGNED = P`has(record.action) && record.action == "reassign"
  && has(record.step_name) && record.step_name == "approver_review"
  && has(record.object_name) && (record.object_name == "crm_expense_report" || record.object_name == "crm_expense_request")
  && has(record.record_id) && record.record_id != null && record.record_id != ""
  && has(record.reassign_to) && record.reassign_to != null && record.reassign_to != ""`;

const A_PERSON = P`has(vars.newApprover) && vars.newApprover != null && has(vars.newApprover.id) && vars.newApprover.id != null`;
const NO_PERSON = P`!has(vars.newApprover) || vars.newApprover == null || !has(vars.newApprover.id) || vars.newApprover.id == null`;
const ON_REPORT = P`has(record.object_name) && record.object_name == "crm_expense_report"`;
const ON_REQUEST = P`has(record.object_name) && record.object_name == "crm_expense_request"`;

export const ExpenseApproverReassignFlow: Flow = {
  name: 'expense_approver_reassign',
  label: 'Approver Follows a Reassign',
  description: 'When the first step of an expense report\'s or a travel request\'s approval is handed to another person, write that person into the record\'s Approver, so they can open the record and its expenses.',
  type: 'record_change',
  status: 'active',
  // Elevated because whoever moved the slot (an administrator, or the approver
  // handing on their own) need not be able to write the record: `approver` is
  // read-only to people, and the approval holds the record locked while it
  // waits, which only a platform write passes. Every read is keyed to one id.
  runAs: 'system',
  variables: [],
  nodes: [
    {
      id: 'start',
      type: 'start',
      label: 'Start (approval step handed over)',
      config: { objectName: 'sys_approval_action', triggerType: 'record-after-create', condition: EXPENSE_APPROVER_REASSIGNED },
    },
    {
      id: 'get_new_approver',
      type: 'get_record',
      label: 'Find the New Approver',
      config: { objectName: 'sys_user', filter: { id: cel`record.reassign_to` }, outputVariable: 'newApprover' },
    },
    // The branches are on the edges, where the engine reads them.
    { id: 'check_person', type: 'decision', label: 'A Person?' },
    { id: 'check_object', type: 'decision', label: 'Report or Travel Request?' },
    {
      id: 'write_report', type: 'update_record', label: 'Write the Report\'s Approver',
      config: { objectName: 'crm_expense_report', filter: { id: cel`record.record_id` }, fields: { approver: cel`vars.newApprover.id` } },
    },
    {
      id: 'write_request', type: 'update_record', label: 'Write the Travel Request\'s Approver',
      config: { objectName: 'crm_expense_request', filter: { id: cel`record.record_id` }, fields: { approver: cel`vars.newApprover.id` } },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],
  edges: [
    { id: 'e_start', source: 'start', target: 'get_new_approver', type: 'default' },
    { id: 'e_found', source: 'get_new_approver', target: 'check_person', type: 'default' },
    { id: 'e_person', source: 'check_person', target: 'check_object', type: 'conditional', label: 'A person', condition: A_PERSON },
    { id: 'e_no_person', source: 'check_person', target: 'end', type: 'conditional', label: 'No person', condition: NO_PERSON },
    { id: 'e_report', source: 'check_object', target: 'write_report', type: 'conditional', label: 'Report', condition: ON_REPORT },
    { id: 'e_request', source: 'check_object', target: 'write_request', type: 'conditional', label: 'Travel request', condition: ON_REQUEST },
    { id: 'e_report_end', source: 'write_report', target: 'end', type: 'default' },
    { id: 'e_request_end', source: 'write_request', target: 'end', type: 'default' },
  ],
};
