// Copyright (c) 2026 ObjectStack. Licensed under the Apache-2.0 license.

import { describe, it, expect, beforeAll } from 'vitest';
import type { VerifyStack } from '@objectstack/verify';
import { packageStacks } from '../objectstack.composition';
import { hotcrmStack, signUpPerson, systemUpdate, type Person } from './helpers/verify-stack';

type Rec = Record<string, any>;

/**
 * ═══ An expense report read against its travel request (hotcrm#2580, F3c) ═══
 *
 * A report may cite one approved travel request, chosen when its expenses are
 * submitted: **Submit for a Trip** (`src/expense/actions/expense.actions.ts`)
 * runs Submit for Reimbursement's body with a required request param, so
 * Submit for Reimbursement keeps its one click for an expense with no trip
 * (on 18.5.0 any param, even an optional one, opens the param dialog). The
 * request shows what its reports add up to against the estimate; each report
 * carries the same two amounts for its approver
 * (`expense_report_request_totals`); the last open report paid closes the
 * request. Nothing blocks a report over the estimate. Driven on the shipped
 * app booted by `@objectstack/verify`.
 */

const EXPENSE_ID = 'app.objectstack.hotcrm.expense';
const expenseStack = (): Rec => (packageStacks as Rec[]).find((s) => s.manifest?.id === EXPENSE_ID)!;
const objectNamed = (name: string): Rec => (expenseStack().objects as Rec[]).find((o) => o.name === name)!;
const actionNamed = (name: string): Rec => (expenseStack().actions as Rec[]).find((a) => a.name === name)!;

describe('the request is chosen at submit, never afterwards (hotcrm#2580)', () => {
  it('Submit for Reimbursement has no param, so an expense with no trip takes no extra step', () => {
    expect(actionNamed('submit_for_reimbursement').params ?? []).toEqual([]);
  });

  it('Submit for a Trip runs the same body, with the report\'s request field as its one required param', () => {
    const plain = actionNamed('submit_for_reimbursement');
    const trip = actionNamed('submit_trip_for_reimbursement');
    expect(trip.body.source, 'one source, so the grouping and the checks cannot drift').toBe(plain.body.source);
    expect(trip.visible).toEqual(plain.visible);
    expect(trip.params).toEqual([expect.objectContaining({ field: 'crm_expense_request', objectOverride: 'crm_expense_report', required: true })]);
    const bar = ((expenseStack().views as Rec[]).flatMap((v) => Object.values((v.listViews ?? {}) as Rec)) as Rec[])
      .find((v) => v.name === 'my_expenses')!;
    expect((bar.bulkActionDefs as Rec[]).map((d) => d.name)).toEqual(expect.arrayContaining(['submit_for_reimbursement', 'submit_trip_for_reimbursement']));
  });

  it('the picker offers the caller\'s own approved requests; the field is read-only on the report', () => {
    const field = objectNamed('crm_expense_report').fields.crm_expense_request;
    expect(field).toMatchObject({ type: 'lookup', reference: 'crm_expense_request', readonly: true });
    expect(field.lookupFilters).toEqual([
      { field: 'owner_id', operator: 'eq', value: '{current_user_id}' },
      { field: 'status', operator: 'eq', value: 'approved' },
    ]);
  });

  it('the amounts are kept by expense_report_request_totals, which refuses nothing', () => {
    const hook = (expenseStack().hooks as Rec[]).find((h) => h.name === 'expense_report_request_totals')!;
    expect(hook).toMatchObject({ object: 'crm_expense_report', events: ['afterInsert', 'afterUpdate'], runAs: 'system' });
    expect(hook.refusals ?? {}, 'a sign, never a block').toEqual({});
  });

  it('no rule refuses a report over the estimate', () => {
    const validations = [...(objectNamed('crm_expense_report').validations ?? []), ...(objectNamed('crm_expense_request').validations ?? [])] as Rec[];
    expect(validations.filter((v) => /estimate/i.test(JSON.stringify(v)))).toEqual([]);
  });
});

/**
 * The budget of each case on the booted stack below (hotcrm#2736). The cases
 * share the one `beforeAll` boot; their time is their own sequence of writes,
 * each through the real engine: the delete case walks six travel requests
 * through draft, submitted, approved, closed, cancelled and rejected — six
 * request inserts, six status updates, five approval decisions, two Submit for
 * a Trip runs, one payment, one cancel and seven DELETEs, with no call above
 * about 0.2 s. Measured on a 4-core box: that case 1.7–2.1 s alone (10 runs),
 * 2.3–2.8 s beside the rest of the suite (10 runs), the other cases at most
 * 1.5 s alone and 2.1 s loaded. A loaded CI runner ran this file about 3x
 * slower than that, and the delete case ran past the 5 s default in a merge
 * group once (run 44987719323). The work is the behaviour pinned, so the
 * budget is raised rather than the sequence cut.
 */
const TRIP_BUDGET_MS = 30_000;

describe('a trip\'s reports against its estimate (hotcrm#2580)', { timeout: TRIP_BUDGET_MS }, () => {
  let verify: VerifyStack;
  let traveler: Person;
  let manager: Person;
  let finance: Person;
  let other: Person;
  let k = 0;

  const get = async (p: Person, object: string, id: string): Promise<{ status: number; record: Rec }> => {
    const res = await verify.apiAs(p.token, 'GET', `/data/${object}/${id}`);
    const body = ((await res.json().catch(() => ({}))) ?? {}) as Rec;
    return { status: res.status, record: (body.record ?? body) as Rec };
  };
  const row = async (object: string, id: string): Promise<Rec> => (await verify.rows(object, { id }))[0]!;
  const decide = async (recordId: string, action: 'approve' | 'reject' | 'recall', as: Person): Promise<number> => {
    const [request] = await verify.rows('sys_approval_request', { record_id: recordId, status: 'pending' });
    expect(request, `no open approval on ${recordId}`).toBeTruthy();
    return (await verify.apiAs(as.token, 'POST', `/approvals/requests/${request!.id}/${action}`, { comment: action })).status;
  };
  /** A travel request of `as`, filed and approved by the manager unless `approve` is false. */
  const approvedRequest = async (estimate: number, as: Person = traveler, approve = true): Promise<string> => {
    const { id } = await verify.hooks.run('crm_expense_request', 'insert', {
      name: `Customer visit ${++k}`, destination: 'Beijing', start_date: '2026-12-01', end_date: '2026-12-03', estimated_amount: estimate,
    }, { as: as.token });
    if (!approve) return id;
    await verify.hooks.run('crm_expense_request', 'update', { id, status: 'submitted' }, { as: as.token });
    expect(await decide(id, 'approve', manager)).toBe(200);
    expect((await row('crm_expense_request', id)).status).toBe('approved');
    return id;
  };
  const expense = async (amount: number, as: Person = traveler): Promise<string> => (await verify.hooks.run('crm_expense', 'insert', {
    name: `Hotel ${++k}`, expense_date: '2026-12-02', category: 'lodging', amount,
  }, { as: as.token })).id;
  /** Submit for a Trip (or Submit for Reimbursement with no request); the reports it made. */
  const submit = async (ids: string[], request?: string, as: Person = traveler): Promise<string[]> => {
    const action = request ? 'submit_trip_for_reimbursement' : 'submit_for_reimbursement';
    const params: Rec = ids.length === 1 ? {} : { _selectedIds: ids };
    if (request) params.crm_expense_request = request;
    const result = (await verify.actions.run('crm_expense', action, ids.length === 1
      ? { as: as.token, recordId: ids[0], params }
      : { as: as.token, params })) as Rec;
    return result.reports as string[];
  };
  const pay = (reportId: string): Promise<unknown> => verify.actions.run('crm_expense_report', 'mark_expense_report_paid', {
    as: finance.token, recordId: reportId, params: { payment_date: '2026-12-10', payment_reference: `TRF-${++k}` },
  });

  beforeAll(async () => {
    verify = await hotcrmStack();
    manager = await signUpPerson(verify, 'manager@trip-report.test', {
      name: 'Trip Manager', positions: ['crm_sales_manager'], permissionSets: ['sales_manager'],
    });
    traveler = await signUpPerson(verify, 'traveler@trip-report.test', {
      name: 'Trip Traveler', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    finance = await signUpPerson(verify, 'finance@trip-report.test', {
      name: 'Trip Finance', positions: ['crm_finance_controller'], permissionSets: ['finance_controller'],
    });
    other = await signUpPerson(verify, 'other@trip-report.test', {
      name: 'Trip Other', positions: ['crm_sales_rep'], permissionSets: ['sales_rep'],
    });
    await systemUpdate(verify, 'sys_user', { id: traveler.id, manager_id: manager.id });
    await systemUpdate(verify, 'sys_user', { id: other.id, manager_id: manager.id });
  }, 120_000);

  it('the request shows estimated, reported and the difference; a second report adds to it', async () => {
    const requestId = await approvedRequest(1000);
    const [first] = await submit([await expense(300), await expense(200)], requestId);
    expect(await row('crm_expense_report', first!)).toMatchObject({
      status: 'submitted', crm_expense_request: requestId, total_amount: 500,
      request_estimated_amount: 1000, request_reported_amount: 500,
    });
    let seen = (await get(traveler, 'crm_expense_request', requestId)).record;
    expect(seen).toMatchObject({ estimated_amount: 1000, reported_amount: 500, estimate_difference: -500, over_estimate: false });

    const [second] = await submit([await expense(250)], requestId);
    seen = (await get(traveler, 'crm_expense_request', requestId)).record;
    expect(seen).toMatchObject({ reported_amount: 750, estimate_difference: -250, over_estimate: false });
    for (const id of [first!, second!]) {
      expect(await row('crm_expense_report', id), 'every report of the trip reads the same reported amount').toMatchObject({ request_reported_amount: 750 });
    }
    const reports = await verify.rows('crm_expense_report', { crm_expense_request: requestId });
    expect(reports.map((r) => r.id).sort(), 'the request lists its reports').toEqual([first, second].sort());
  });

  it('a report over the estimate shows it to its approver, who can still approve it', async () => {
    const requestId = await approvedRequest(400);
    const [reportId] = await submit([await expense(320), await expense(180)], requestId);
    const asApprover = await get(manager, 'crm_expense_report', reportId!);
    expect(asApprover.status).toBe(200);
    expect(asApprover.record).toMatchObject({ request_estimated_amount: 400, request_reported_amount: 500, request_over_estimate: true });
    expect((await get(traveler, 'crm_expense_request', requestId)).record).toMatchObject({ estimate_difference: 100, over_estimate: true });
    expect(await decide(reportId!, 'approve', manager), 'a sign, never a block').toBe(200);
    expect((await row('crm_expense_report', reportId!)).status).toBe('approved');
  });

  it('a draft or rejected report is not counted until it is sent again', async () => {
    const requestId = await approvedRequest(1000);
    const [reportId] = await submit([await expense(600)], requestId);
    expect(await decide(reportId!, 'reject', manager)).toBe(200);
    expect((await row('crm_expense_request', requestId)).reported_amount ?? 0).toBe(0);
    expect(await row('crm_expense_report', reportId!)).toMatchObject({ request_reported_amount: 0 });
    await verify.actions.run('crm_expense_report', 'reopen_expense_report', { as: traveler.token, recordId: reportId! });
    await verify.actions.run('crm_expense_report', 'submit_expense_report', { as: traveler.token, recordId: reportId! });
    expect((await row('crm_expense_request', requestId)).reported_amount).toBe(600);
  });

  it('marking the last open report paid closes the request, and the picker then leaves it out', async () => {
    const requestId = await approvedRequest(1000);
    const [first] = await submit([await expense(300)], requestId);
    const [second] = await submit([await expense(200)], requestId);
    expect(await decide(first!, 'approve', manager)).toBe(200);
    expect(await decide(second!, 'approve', manager)).toBe(200);
    await pay(first!);
    expect((await row('crm_expense_request', requestId)).status, 'another report is still approved').toBe('approved');
    await pay(second!);
    expect((await row('crm_expense_request', requestId)).status).toBe('closed');
    expect(await row('crm_expense_report', second!)).toMatchObject({ status: 'paid', request_reported_amount: 500 });

    const picker = objectNamed('crm_expense_report').fields.crm_expense_request.lookupFilters as Rec[];
    const offered = await verify.rows('crm_expense_request', {
      owner_id: traveler.id, ...Object.fromEntries(picker.filter((f) => f.field !== 'owner_id').map((f) => [f.field, f.value])),
    });
    expect(offered.map((r) => r.id), 'the picker\'s filter no longer matches a closed request').not.toContain(requestId);
    const loose = await expense(90);
    await expect(submit([loose], requestId), 'and the action refuses one sent anyway').rejects.toThrow(/is closed, so it takes no new expense report/);
    expect((await row('crm_expense', loose)).crm_expense_report ?? null, 'nothing was written').toBeNull();
  });

  it('a cancelled, unapproved or someone else\'s request takes no report', async () => {
    const cancelled = await approvedRequest(500);
    await verify.actions.run('crm_expense_request', 'cancel_expense_request', { as: traveler.token, recordId: cancelled });
    expect((await row('crm_expense_request', cancelled)).status).toBe('cancelled');
    await expect(submit([await expense(50)], cancelled)).rejects.toThrow(/is cancelled, so it takes no new expense report/);
    const draft = await approvedRequest(500, traveler, false);
    await expect(submit([await expense(50)], draft)).rejects.toThrow(/is not approved yet/);
    const theirs = await approvedRequest(500, other);
    // Since spec 19.1 the action door reads a reference param as the caller
    // first (runtime `checkAsCaller`): someone else's request, which the
    // traveler cannot read, is refused there as not found, before the body's
    // own `request_unavailable` check (hotcrm#3035).
    await expect(submit([await expense(50)], theirs)).rejects.toMatchObject({ code: 'RECORD_NOT_FOUND' });
  });

  it('a report with no request behaves as before: one click, no trip amounts, and approval as usual', async () => {
    const [reportId] = await submit([await expense(70)]);
    const stored = await row('crm_expense_report', reportId!);
    expect(stored).toMatchObject({ status: 'submitted', approver: manager.id, total_amount: 70 });
    expect(stored.crm_expense_request ?? null).toBeNull();
    expect(stored.request_estimated_amount ?? null).toBeNull();
    expect(stored.request_reported_amount ?? null).toBeNull();
    expect((await get(traveler, 'crm_expense_report', reportId!)).record.request_over_estimate ?? null,
      'empty, not No, so the detail page folds the trip section away').toBeNull();
    expect(await decide(reportId!, 'approve', manager)).toBe(200);
    await pay(reportId!);
    expect((await row('crm_expense_report', reportId!)).status).toBe('paid');
  });

  it('only a draft travel request is deleted; a sent one stays on record, and the refusal points to Cancel Trip', async () => {
    // Seat order 2026-11-17 (no card). Before it a Closed request with a paid
    // report deleted (200) and left the report holding the deleted id
    // (objectstack#34899), and an Approved request with a report in approval
    // was refused only by accident, naming the report.
    const del = async (id: string): Promise<{ status: number; text: string }> => {
      const res = await verify.apiAs(traveler.token, 'DELETE', `/data/crm_expense_request/${id}`);
      return { status: res.status, text: await res.text() };
    };
    const refused = async (id: string, message: RegExp): Promise<void> => {
      const { status, text } = await del(id);
      expect(status, text).toBe(409);
      expect(text).toMatch(message);
      expect(await row('crm_expense_request', id), 'still on record').toBeTruthy();
    };

    const draft = await approvedRequest(500, traveler, false);
    expect((await del(draft)).status).toBe(200);
    expect(await verify.rows('crm_expense_request', { id: draft })).toHaveLength(0);

    const waiting = await approvedRequest(500, traveler, false);
    await verify.hooks.run('crm_expense_request', 'update', { id: waiting, status: 'submitted' }, { as: traveler.token });
    await refused(waiting, /Only a draft travel request can be deleted\. Travel request .+ is waiting for approval; once it is approved, Cancel Trip calls it off\./);

    const approved = await approvedRequest(500);
    const [inApproval] = await submit([await expense(80)], approved);
    expect((await row('crm_expense_report', inApproval!)).status).toBe('submitted');
    await refused(approved, /Travel request .+ is approved; to call the trip off, use Cancel Trip\./);

    const closed = await approvedRequest(500);
    const [paid] = await submit([await expense(120)], closed);
    expect(await decide(paid!, 'approve', manager)).toBe(200);
    await pay(paid!);
    expect((await row('crm_expense_request', closed)).status).toBe('closed');
    await refused(closed, /Travel request .+ is closed, and stays on record with its reports\./);
    expect((await row('crm_expense_report', paid!)).crm_expense_request, 'the paid report keeps a request that exists').toBe(closed);

    const cancelled = await approvedRequest(500);
    await verify.actions.run('crm_expense_request', 'cancel_expense_request', { as: traveler.token, recordId: cancelled });
    await refused(cancelled, /Travel request .+ is cancelled, and stays on record\./);

    const rejected = await approvedRequest(500, traveler, false);
    await verify.hooks.run('crm_expense_request', 'update', { id: rejected, status: 'submitted' }, { as: traveler.token });
    expect(await decide(rejected, 'reject', manager)).toBe(200);
    await refused(rejected, /Travel request .+ was rejected; move it back to Draft to correct or delete it\./);
    await verify.hooks.run('crm_expense_request', 'update', { id: rejected, status: 'draft' }, { as: traveler.token });
    expect((await del(rejected)).status, 'back in Draft, it can go').toBe(200);
  });

  it('finance reads the request\'s amounts; nobody writes the report\'s copies by hand', async () => {
    const requestId = await approvedRequest(1000);
    const [reportId] = await submit([await expense(100)], requestId);
    expect((await get(finance, 'crm_expense_request', requestId)).record).toMatchObject({ reported_amount: 100 });
    await verify.hooks.run('crm_expense_report', 'update', { id: reportId!, request_reported_amount: 1, request_estimated_amount: 2 }, { as: traveler.token }).catch(() => undefined);
    expect(await row('crm_expense_report', reportId!)).toMatchObject({ request_estimated_amount: 1000, request_reported_amount: 100 });
  });
});
