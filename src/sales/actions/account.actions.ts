// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import type { Action } from '@objectstack/spec/ui';
import { P } from '@objectstack/spec';

/**
 * Resubmit for Approval — the way on from a rejected account (hotcrm#2979).
 *
 * Launches `account_resubmit_approval` (`../flows/account-approval.flow.ts`),
 * which opens a new request in the same review a new account gets: the
 * account reads Pending again, the sales managers are asked again, and the
 * owner is told the verdict as on create. The rejected request stays in the
 * account's approval history.
 *
 * `visible`: only on a REJECTED account, and only to a person who may edit
 * accounts — the person who fixes what the approver rejected. A blank account
 * (older than the review, or created by Convert Lead, #2285), an approved one
 * and a pending one are never offered it. The flow re-reads the status and
 * refuses anything but `rejected`, so a REST trigger past the button, or a
 * page left open after someone else resubmitted, opens nothing. The predicate
 * is total: a page's first render holds no status, which offers nothing.
 *
 * `confirmText`: the click opens a request the sales managers are asked to
 * decide, so it says so first, and reminds the person to fix the account
 * before sending it.
 */
export const ResubmitAccountApprovalAction: Action = {
  name: 'resubmit_account_approval',
  label: 'Resubmit for Approval',
  objectName: 'crm_account',
  icon: 'send',
  type: 'flow',
  target: 'account_resubmit_approval',
  locations: ['record_page'],
  visible: P`has(record.approval_status) && record.approval_status == "rejected" && current_user.can("crm_account", "edit")`,
  confirmText: 'Send this account for approval again? Fix what the approver rejected first; the sales managers will be asked to review it.',
  successMessage: 'Sent for approval again.',
  refreshAfter: true,
};
