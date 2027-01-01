// Copyright (c) 2025 ObjectStack. Licensed under the Apache-2.0 license.

import { P, cel } from '@objectstack/spec';
import type * as Automation from '@objectstack/spec/automation';
import { guarded } from './_guarded-iteration';
type Flow = Automation.Flow;

/**
 * Account Approval Reminder — the sweep that keeps an account approval from
 * waiting forever (#2980, part of the #2978 spec the maintainer approved on
 * 2026-12-11: 「审批无人处理时没有提醒」).
 *
 * Every working-day morning it reads the account approvals still waiting
 * (`account_approval` or its resubmission `account_resubmit_approval`, step
 * `account_review`, status `pending`) and:
 *
 *  - from {@link REMIND_AFTER_WORKING_DAYS} working days on, reminds the
 *    request's pending approvers, once per working day;
 *  - from {@link ESCALATE_AFTER_WORKING_DAYS} working days on, also tells the
 *    organization's administrators (its `owner` and `admin` members), once
 *    per working day.
 *
 * Both notices name the account and how many working days it has waited. An
 * approved, rejected or recalled request is no longer `pending`, so the read
 * below never returns it and nothing is sent for it.
 *
 * ## Why a scheduled flow, and not the approval node's `escalation` block
 *
 * The platform (measured on 19.0.0-next.6) offers two doors, and this is the one
 * that carries the card:
 *
 *  - `escalation` on the approval node (ADR-0042) fires ONCE per request
 *    ("at most once, ever": the sweep's `escalate` audit row is its
 *    idempotency marker), with ONE timeout and one action. It cannot remind
 *    at two working days and then escalate at five, and its `escalateTo` names
 *    a position or a user, so it cannot reach "the organization's
 *    administrators". Its `working_time` clock also needs a working calendar
 *    the organization maintains (ADR-0157), which an install has none of out of
 *    the box: with none, it escalates nothing.
 *  - A schedule flow can read `sys_approval_request` (and the pending-approver
 *    index `sys_approval_approver`) under `runAs: 'system'` and `notify`
 *    whom it finds. That is what this file does, with HotCRM's own notification
 *    texts in the four locale packs.
 *
 * ## Working days
 *
 * A working day here is Monday to Friday, counted in UTC dates: the days after
 * the day the account was submitted, up to and including today. A flow
 * expression is handed no working calendar (`addWorkingDays()` and its
 * siblings throw without one, ADR-0157 D2), so public holidays are not
 * skipped. The count is {@link WAITED_WORKING_DAYS}; the cron runs Monday to
 * Friday only, so no reminder goes out at the weekend.
 *
 * ## What an install can change
 *
 * The two thresholds below, the cron on `start` (01:00 UTC is 09:00 in
 * China), and who counts as an administrator (`get_admins`). Like every sweep
 * here it runs unless the deployment switches scheduled work off (on by default
 * since ObjectStack 19.1.0; `OS_AUTOMATION_SCHEDULED_WORK_ENABLED=false` turns
 * it off, `src/docs/crm_admin_automation.md`).
 */
export const REMIND_AFTER_WORKING_DAYS = 2;
export const ESCALATE_AFTER_WORKING_DAYS = 5;

/**
 * The working days `currentRequest` has waited: Monday to Friday dates after
 * the UTC date it was opened on, up to and including today.
 *
 * Whole weeks count five each; the remaining 0–6 days are walked one by one
 * from the opening day's weekday (`getDayOfWeek()`: 0 is Sunday, 6 Saturday).
 * Written as a plain string because `cel` quotes what it interpolates; the
 * assignment node below wraps it in its envelope.
 */
export const WAITED_WORKING_DAYS = [
  '(daysBetween(isoDate(date(currentRequest.created_at)), today()) / 7) * 5',
  ' + [1, 2, 3, 4, 5, 6].filter(k, k <= daysBetween(isoDate(date(currentRequest.created_at)), today()) % 7',
  ' && (date(isoDate(date(currentRequest.created_at))).getDayOfWeek() + k) % 7 != 0',
  ' && (date(isoDate(date(currentRequest.created_at))).getDayOfWeek() + k) % 7 != 6).size()',
].join('');

export const AccountApprovalReminderFlow: Flow = {
  name: 'account_approval_reminder',
  label: 'Account Approval Reminder',
  description:
    'Working-day sweep: remind the approvers of an account approval waiting 2 working days or more, and tell the administrators too from 5.',
  type: 'schedule',
  status: 'active',
  // A schedule run has no trigger user; the approval tables are engine-owned
  // and read by no user's grants. The elevation is the read, stated.
  runAs: 'system',

  variables: [
    { name: 'waitedDays', type: 'number', isInput: false, isOutput: false },
    { name: 'waitingSince', type: 'text', isInput: false, isOutput: false },
    // The two verdicts, decided where the count is (`count_waited`), so the
    // edges compare a boolean and nothing else.
    { name: 'remindDue', type: 'boolean', isInput: false, isOutput: false },
    { name: 'escalationDue', type: 'boolean', isInput: false, isOutput: false },
  ],

  nodes: [
    {
      id: 'start', type: 'start', label: 'Start (weekdays 01:00)',
      config: { schedule: { type: 'cron', expression: '0 1 * * 1-5', timezone: 'UTC' } },
    },
    {
      id: 'query_pending', type: 'get_record', label: 'Find Waiting Account Approvals',
      config: {
        objectName: 'sys_approval_request',
        // `pending` only: a decided, recalled or cancelled request is never
        // read, so it is never reminded.
        //
        // The date bound is a coarse cut on what the loop has to count:
        // N working days need at least N calendar days, i.e. an opening day
        // no later than N days ago. The exact count is `count_waited`.
        filter: {
          // The approval service stores a flow's request under `flow:` plus the
          // flow's name. Both flows that run the `account_review` step count:
          // the first submission (`account_approval`) and a resubmission after a
          // rejection (`account_resubmit_approval`, #2979).
          process_name: { $in: ['flow:account_approval', 'flow:account_resubmit_approval'] },
          flow_node_id: 'account_review',
          status: 'pending',
          created_at: { $lt: cel`isoDatetime(daysAgo(${REMIND_AFTER_WORKING_DAYS - 1}))` },
        },
        limit: 500,
        outputVariable: 'pendingRequests',
      },
    },
    {
      id: 'loop_requests', type: 'loop', label: 'For Each Waiting Approval',
      config: {
        collection: cel`pendingRequests`,
        iteratorVariable: 'currentRequest',
        body: guarded('request', {
          nodes: [
            {
              id: 'get_account', type: 'get_record', label: 'Get Account',
              config: {
                objectName: 'crm_account',
                filter: { id: cel`currentRequest.record_id` },
                outputVariable: 'currentAccount',
              },
            },
            {
              id: 'count_waited', type: 'assignment', label: 'Count Working Days Waited',
              config: {
                assignments: {
                  waitedDays: { dialect: 'cel', source: WAITED_WORKING_DAYS },
                  waitingSince: cel`isoDate(date(currentRequest.created_at))`,
                  remindDue: { dialect: 'cel', source: `(${WAITED_WORKING_DAYS}) >= ${REMIND_AFTER_WORKING_DAYS}` },
                  escalationDue: { dialect: 'cel', source: `(${WAITED_WORKING_DAYS}) >= ${ESCALATE_AFTER_WORKING_DAYS}` },
                },
              },
            },
            // Gateway only — the predicates live on the out-edges.
            { id: 'check_remind', type: 'decision', label: 'Waited Long Enough?' },
            {
              id: 'get_approvers', type: 'get_record', label: 'Get Pending Approvers',
              config: {
                objectName: 'sys_approval_approver',
                filter: { request_id: cel`currentRequest.id` },
                limit: 200,
                outputVariable: 'requestApprovers',
              },
            },
            // Gateway only. A `notify` with no recipient FAILS its step, and in
            // this guarded body that would also skip the administrators below:
            // a request whose slate is empty goes straight to the escalation check.
            { id: 'check_approvers', type: 'decision', label: 'Anyone to Remind?' },
            {
              id: 'notify_approvers', type: 'notify', label: 'Remind Approvers',
              config: {
                recipients: [cel`has(vars.requestApprovers) && vars.requestApprovers != null ? vars.requestApprovers.map(a, a.approver) : []`],
                channels: ['inbox'],
                topic: 'account_approval_reminder',
                template: 'crm.account_approval_reminder',
                templateData: { name: cel`currentAccount.name`, days: cel`waitedDays`, since: cel`waitingSince` },
                actionUrl: '/crm_account/{{currentAccount.id}}',
                // A schedule run has no organization: the notification takes
                // its owner from this record (objectstack#23284).
                sourceObject: 'crm_account',
                sourceId: cel`currentAccount.id`,
              },
            },
            // Gateway only — the predicates live on the out-edges.
            { id: 'check_escalate', type: 'decision', label: 'Tell an Administrator?' },
            {
              // The organization's administrators: its `owner` and `admin`
              // members. ORG PARTITION (AGENTS.md rule 10): the request's own
              // organization is the predicate, so a sweep across a
              // multi-organization install tells each one only its own admins.
              id: 'get_admins', type: 'get_record', label: 'Get Administrators',
              config: {
                objectName: 'sys_member',
                filter: {
                  organization_id: cel`currentRequest.organization_id`,
                  role: { $in: ['owner', 'admin'] },
                },
                limit: 200,
                outputVariable: 'orgAdmins',
              },
            },
            {
              id: 'notify_admins', type: 'notify', label: 'Tell Administrators',
              config: {
                recipients: [cel`has(vars.orgAdmins) && vars.orgAdmins != null ? vars.orgAdmins.map(m, m.user_id) : []`],
                channels: ['inbox'],
                severity: 'warning',
                topic: 'account_approval_overdue',
                template: 'crm.account_approval_overdue',
                templateData: { name: cel`currentAccount.name`, days: cel`waitedDays`, since: cel`waitingSince` },
                actionUrl: '/crm_account/{{currentAccount.id}}',
                sourceObject: 'crm_account',
                sourceId: cel`currentAccount.id`,
              },
            },
            // The join of the two outcomes: a loop body region has one exit,
            // and an `assignment` with no `config` sets nothing.
            { id: 'request_done', type: 'assignment', label: 'Request Done' },
          ],
          edges: [
            { id: 'b1', source: 'get_account', target: 'count_waited', type: 'default' },
            { id: 'b2', source: 'count_waited', target: 'check_remind', type: 'default' },
            // An account deleted while its request waited has nothing to name.
            // Every read is `vars.`-scoped and null-guarded, and each pair partitions
            // (`test/flow-variable-conditions.test.ts`, the house totality rule).
            { id: 'b3', source: 'check_remind', target: 'get_approvers', type: 'conditional', label: 'Remind',
              condition: P`has(vars.currentAccount) && vars.currentAccount != null && has(vars.remindDue) && vars.remindDue == true` },
            { id: 'b4', source: 'check_remind', target: 'request_done', type: 'conditional', label: 'Not yet',
              condition: P`!(has(vars.currentAccount) && vars.currentAccount != null && has(vars.remindDue) && vars.remindDue == true)` },
            { id: 'b5', source: 'get_approvers', target: 'check_approvers', type: 'default' },
            { id: 'b5a', source: 'check_approvers', target: 'notify_approvers', type: 'conditional', label: 'Approvers waiting',
              condition: P`has(vars.requestApprovers) && vars.requestApprovers != null && size(vars.requestApprovers) > 0` },
            { id: 'b5b', source: 'check_approvers', target: 'check_escalate', type: 'conditional', label: 'No one on the slate',
              condition: P`!(has(vars.requestApprovers) && vars.requestApprovers != null && size(vars.requestApprovers) > 0)` },
            { id: 'b6', source: 'notify_approvers', target: 'check_escalate', type: 'default' },
            { id: 'b7', source: 'check_escalate', target: 'get_admins', type: 'conditional', label: 'Escalate',
              condition: P`has(vars.escalationDue) && vars.escalationDue == true` },
            { id: 'b8', source: 'check_escalate', target: 'request_done', type: 'conditional', label: 'Approvers only',
              condition: P`!(has(vars.escalationDue) && vars.escalationDue == true)` },
            { id: 'b9', source: 'get_admins', target: 'notify_admins', type: 'default' },
            { id: 'b10', source: 'notify_admins', target: 'request_done', type: 'default' },
          ],
        }),
      },
    },
    { id: 'end', type: 'end', label: 'End' },
  ],

  edges: [
    { id: 'e1', source: 'start', target: 'query_pending', type: 'default' },
    { id: 'e2', source: 'query_pending', target: 'loop_requests', type: 'default' },
    { id: 'e3', source: 'loop_requests', target: 'end', type: 'default' },
  ],
};
