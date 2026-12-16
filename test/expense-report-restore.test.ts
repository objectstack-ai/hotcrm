// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

/**
 * An administrator deletes a Submitted expense report, then restores it from
 * the recycle bin (hotcrm#2797, ruling C). Measured on `@objectstack/*` 19.0.0.
 *
 * A restore writes the snapshotted row back with no hook and no approval
 * (ADR-0148 D2: "never a create"; flow enrollments are not restored), and the
 * spec's `HookEvent` names no restore. So the app acts at delete time:
 *   - The report's `beforeDelete` hook moves the report back to Draft, as the
 *     platform, before it is deleted. The pending-approval lock lets a system
 *     write through, the report's expenses follow it to Draft, and the bin's
 *     snapshot is read after the hook, so the bin holds a Draft.
 *   - The hook does not unlink the expenses: the platform clears the lookup
 *     and records it in the entry, so the restore links back every expense
 *     nobody has put on another report, and re-totals the report.
 *   - The approval the delete cancelled stays cancelled (ADR-0019 amendment);
 *     a Draft needs none, and is sent again from the report.
 *
 * Before the fix the restored report read Submitted, at 0, with no expenses
 * and no live approval: nobody was asked to decide it.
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
  it('comes back as a Draft, with the expenses nobody moved linked back', async () => {
    const taxis: Rec[] = [];
    for (const [i, amount] of [40, 25].entries()) {
      taxis.push((await verify.hooks.run('crm_expense', 'insert', {
        name: `Restore taxi ${i + 1}`, expense_date: '2026-11-02', category: 'travel', amount,
      }, { as: spender.token })) as Rec);
    }
    const ids = taxis.map((t) => String(t.id));
    const [moved, stayed] = ids as [string, string];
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
    const [entry] = await verify.rows('sys_recycle_bin', { id: entryId });
    const snapshot = (typeof entry!.snapshot === 'string' ? JSON.parse(entry!.snapshot) : entry!.snapshot) as Rec;
    expect(snapshot.rows[0].values.status, 'the bin holds a Draft').toBe('draft');

    // Meanwhile the spender sends one of the freed expenses on a new report.
    const resent = (await verify.actions.run('crm_expense', 'submit_for_reimbursement', {
      as: spender.token, params: { _selectedIds: [moved] },
    })) as Rec;
    const newReportId = (resent.reports as string[])[0]!;
    expect(newReportId).not.toBe(reportId);

    // The administrator restores the deleted report from the recycle bin.
    const restored = await verify.apiAs(admin, 'POST', `/data/crm_expense_report/recycle-bin/${entryId}/restore`);
    const body = (await restored.json()) as Rec;
    expect(restored.status, JSON.stringify(body)).toBe(200);
    expect(body.data, 'only the expense nobody moved is linked back').toMatchObject({ recordId: reportId, relinked: 1 });

    expect(await report(reportId), 'a Draft, totalling what it holds').toMatchObject({ status: 'draft', total_amount: 25 });
    expect((await verify.rows('crm_expense', { crm_expense_report: reportId })).map((e) => [e.id, e.status])).toEqual([[stayed, 'draft']]);
    expect(await expense(moved), 'the moved expense stays on its new report').toMatchObject({ crm_expense_report: newReportId, status: 'submitted' });
    expect((await requests(reportId)).map((r) => [r.status, r.cancel_reason]), 'the cancelled approval stays cancelled')
      .toEqual([['cancelled', 'record_deleted']]);
  });
});
