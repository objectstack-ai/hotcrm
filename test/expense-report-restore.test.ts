// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * An administrator deletes a Submitted expense report, then restores it from
 * the recycle bin (hotcrm#2797). Measured on `@objectstack/*` 19.0.0-next.6.
 *
 * ⚠️ THIS PINS TODAY'S BROKEN BEHAVIOUR. The fix flips it; the flip trigger is
 * card hotcrm#2797. The fix itself (refuse the restore, restore as Draft, or
 * something else) is the maintainer's choice, and is not made here.
 *
 * What happens today:
 *   - The delete is allowed for an administrator (hotcrm#2761). The report's
 *     `beforeDelete` hook frees its expenses and sends them back to Draft, and
 *     the approval request is cancelled with `cancel_reason: record_deleted`.
 *   - The report goes to the recycle bin. The bin's snapshot is taken after
 *     the hook ran, so it holds the report with no expenses and a 0 total, and
 *     no cleared reference to re-link.
 *   - The restore (`POST /data/crm_expense_report/recycle-bin/:entryId/restore`)
 *     writes the row back at the driver, "no insert hook run" (the platform's
 *     `ObjectQL.restore` docblock). No hook event exists for a restore: the
 *     spec's `HookEvent` is before/after Find, Insert, Update, Delete only,
 *     and the record-change flow trigger rides those same hooks. So nothing in
 *     this app sees the restore.
 *   - The restored report reads Submitted, holds no expenses, totals 0, and
 *     its only approval request stays cancelled: nobody is asked to decide it.
 *     The approver's sharing-rule grant comes back with it.
 */

type Rec = Record<string, any>;
let verify: VerifyStack;
let manager: Person;
let spender: Person;
let admin: string;

beforeAll(async () => {
  verify = await hotcrmStack();
  manager = await signUpPerson(verify, 'manager@expense-report-restore.test', {
    name: 'Restore Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
  });
  spender = await signUpPerson(verify, 'spender@expense-report-restore.test', {
    name: 'Restore Spender', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
  });
  await systemUpdate(verify, 'sys_user', { id: spender.id, manager_id: manager.id });
  admin = await verify.signIn();
}, 180_000);

const expense = async (id: string): Promise<Rec> => (await verify.rows('crm_expense', { id }))[0]!;
const report = async (id: string): Promise<Rec | undefined> => (await verify.rows('crm_expense_report', { id }))[0];
const requests = (id: string): Promise<Rec[]> => verify.rows('sys_approval_request', { record_id: id });

describe('restoring an administrator-deleted Submitted expense report (hotcrm#2797)', () => {
  it('BROKEN TODAY, flips with hotcrm#2797: the restored report reads Submitted, with no expenses and no live approval', async () => {
    const taxis: Rec[] = [];
    for (const [i, amount] of [40, 25].entries()) {
      taxis.push((await verify.hooks.run('crm_expense', 'insert', {
        name: `Restore taxi ${i + 1}`, expense_date: '2026-11-02', category: 'travel', amount,
      }, { as: spender.token })) as Rec);
    }
    const ids = taxis.map((t) => String(t.id));
    const submitted = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', {
      as: spender.token, params: { _selectedIds: ids },
    })) as Rec;
    const reportId = (submitted.reports as string[])[0]!;
    expect(await report(reportId)).toMatchObject({ status: 'submitted', total_amount: 65 });
    expect((await verify.rows('crm_expense', { crm_expense_report: reportId })).map((e) => e.status)).toEqual(['submitted', 'submitted']);
    expect((await requests(reportId)).map((r) => r.status), 'one approval, waiting for the manager').toEqual(['pending']);

    // The administrator deletes it (allowed since hotcrm#2761).
    const deleted = await verify.apiAs(admin, 'DELETE', `/data/crm_expense_report/${reportId}`);
    const deletedBody = (await deleted.json()) as Rec;
    expect(deleted.status, JSON.stringify(deletedBody)).toBe(200);
    const entryId = String(deletedBody.recycleBinEntryId);
    expect(entryId, 'the delete went to the recycle bin').toBeTruthy();
    expect(await report(reportId)).toBeUndefined();
    for (const id of ids) expect(await expense(id), 'freed and back to Draft').toMatchObject({ crm_expense_report: null, status: 'draft' });
    expect((await requests(reportId)).map((r) => [r.status, r.cancel_reason])).toEqual([['cancelled', 'record_deleted']]);

    // The administrator restores it from the recycle bin.
    const writes = await verify.observeWrites(async () => {
      const restored = await verify.apiAs(admin, 'POST', `/data/crm_expense_report/recycle-bin/${entryId}/restore`);
      const body = (await restored.json()) as Rec;
      expect(restored.status, JSON.stringify(body)).toBe(200);
      expect(body.data).toMatchObject({ recordId: reportId, relinked: 0 });
    });
    expect(writes.some((w) => w.object === 'crm_expense'), 'the restore writes no expense: nothing in the app hears it').toBe(false);

    // BROKEN TODAY (hotcrm#2797): Submitted, with nothing on it, and nobody asked to decide it.
    expect(await report(reportId), 'the restored report still reads Submitted, at 0').toMatchObject({ status: 'submitted', total_amount: 0 });
    expect(await verify.rows('crm_expense', { crm_expense_report: reportId }), 'it holds no expenses').toHaveLength(0);
    for (const id of ids) expect(await expense(id), 'its old expenses stay free Drafts').toMatchObject({ crm_expense_report: null, status: 'draft' });
    expect((await requests(reportId)).map((r) => [r.status, r.cancel_reason]), 'its only approval stays cancelled: no live approval')
      .toEqual([['cancelled', 'record_deleted']]);
  });
});
